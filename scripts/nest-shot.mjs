/**
 * 用 CDP 驱动 headless Edge 对 /nest 做视觉确认与运行时内省。
 *
 * 用法：
 *   node scripts/nest-shot.mjs <url> <out.png> [waitMs] [actionFile]
 *
 * actionFile 是一个 JS 表达式，在页面里求值，结果经 JSON 打印。
 * 需要先启动 dev server 和带 --remote-debugging-port=9222 的 Edge。
 */
import fs from 'node:fs'
import WebSocket from 'ws'

const [, , url, outPath, waitMsArg, actionFile] = process.argv
const waitMs = Number(waitMsArg ?? 8000)
const CDP = 'http://localhost:9222'

async function httpJson(path, method = 'GET') {
  const res = await fetch(`${CDP}${path}`, { method })
  return res.json()
}

let nextId = 1

function makeClient(ws) {
  const pending = new Map()
  const events = []
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString())
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) reject(new Error(JSON.stringify(msg.error)))
      else resolve(msg.result)
    } else if (msg.method) {
      events.push(msg)
    }
  })
  return {
    events,
    send(method, params = {}) {
      const id = nextId++
      ws.send(JSON.stringify({ id, method, params }))
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject })
        setTimeout(() => {
          if (pending.has(id)) {
            pending.delete(id)
            reject(new Error(`timeout: ${method}`))
          }
        }, 60000)
      })
    },
  }
}

const target = await httpJson(`/json/new?${encodeURIComponent(url)}`, 'PUT')
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
  ws.once('open', resolve)
  ws.once('error', reject)
})
const client = makeClient(ws)

await client.send('Page.enable')
await client.send('Runtime.enable')
await client.send('Log.enable')
await client.send('Page.navigate', { url })
await new Promise((r) => setTimeout(r, waitMs))

let actionResult = null
if (actionFile) {
  const expression = fs.readFileSync(actionFile, 'utf8')
  try {
    const res = await client.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })
    actionResult = res.exceptionDetails
      ? { error: res.exceptionDetails.text, detail: res.exceptionDetails.exception?.description }
      : res.result?.value
  } catch (error) {
    actionResult = { error: String(error) }
  }
}

const consoleErrors = []
for (const event of client.events) {
  if (event.method === 'Runtime.consoleAPICalled' && event.params.type === 'error') {
    consoleErrors.push((event.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' '))
  }
  if (event.method === 'Runtime.exceptionThrown') {
    const d = event.params.exceptionDetails
    consoleErrors.push(d.exception?.description ?? d.text)
  }
  if (event.method === 'Log.entryAdded' && event.params.entry.level === 'error') {
    consoleErrors.push(event.params.entry.text)
  }
}

// 场景按需渲染（rAF + requestRender），headless 后台标签页里 rAF 被节流，
// Page.captureScreenshot 会截到上一帧残留的旧画面。
// 截图前主动请求一次渲染并等它落地，否则视觉验证全部失真。
if (outPath && outPath !== '-') {
  const forced = await client.send('Runtime.evaluate', {
    expression: `(() => {
      const s = window.__nest
      if (!s) return 'no hook'
      const nest = s.nest ?? s
      const r = nest.renderer
      if (!r) return 'no renderer'
      r.render(nest.getScene(), nest.getCamera())
      return 'rendered'
    })()`,
    returnByValue: true,
  }).catch(() => null)
  if (forced?.result?.value && forced.result.value !== 'rendered') {
    consoleErrors.push(`force-render: ${forced.result.value}`)
  }
  // 给 WebGL 一帧时间提交
  await new Promise((r) => setTimeout(r, 300))
}

let bytes = 0
if (outPath && outPath !== '-') {
  const shot = await client.send('Page.captureScreenshot', { format: 'png' })
  fs.mkdirSync(outPath.replace(/[^/\\]+$/, ''), { recursive: true })
  fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'))
  bytes = Buffer.from(shot.data, 'base64').length
}

console.log(JSON.stringify({ consoleErrors, actionResult, screenshotBytes: bytes }, null, 2))
await client.send('Page.close').catch(() => {})
ws.close()
process.exit(0)
