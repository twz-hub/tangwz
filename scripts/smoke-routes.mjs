// 全路由冒烟测试：headless Chromium CDP 单标签逐路由导航，收集控制台错误并断言关键渲染。
// 前置：dev(5173) 与 dev:api(8787) 运行中 + headless Chromium --remote-debugging-port=9222
//（浏览器统一用 Playwright 自带的 Chromium，系统 Edge 会自动更新导致渲染漂移，不再使用）
// 运行：node scripts/smoke-routes.mjs
import WebSocket from 'ws'

const BASE = process.env.SMOKE_BASE ?? 'http://localhost:5173'
const CDP = process.env.CDP_PORT ? `http://localhost:${process.env.CDP_PORT}` : 'http://localhost:9222'

const ROUTES = [
  { path: '/', expect: '欢迎来到我们的小小角落', title: 'Tangwz & Lixq' },
  { path: '/tangwz', expect: 'Tangwz', title: 'Tangwz の主页' },
  { path: '/lixq', expect: 'Lixq', title: 'Lixq の主页' },
  { path: '/blog', expect: '全部文章', title: 'Blog' },
  { path: '/love', expect: '已经一起度过', title: '情侣空间' },
  { path: '/todos', expect: '想做的事', title: '想做的事' },
  { path: '/guestbook', expect: '留言板', title: '留言板' },
  { path: '/about', expect: '关于本站', title: '关于' },
  { path: '/nest', expect: '小窝', title: '我们的小窝' },
  { path: '/no-such-page-xyz', expect: '404', title: '404' },
]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const target = await (
  await fetch(`${CDP}/json/new?${encodeURIComponent('about:blank')}`, { method: 'PUT' })
).json()
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.once('open', r); ws.once('error', j) })

let id = 0
const pending = new Map()
const consoleErrors = []
let collectingErrors = true

ws.on('message', (raw) => {
  const msg = JSON.parse(raw.toString())
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id)
    pending.delete(msg.id)
    if (msg.error) reject(new Error(JSON.stringify(msg.error)))
    else resolve(msg.result)
  } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error' && collectingErrors) {
    consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200))
  } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error' && collectingErrors) {
    consoleErrors.push(msg.params.entry.text.slice(0, 200))
  }
})
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const messageId = ++id
  ws.send(JSON.stringify({ id: messageId, method, params }))
  const timer = setTimeout(() => { pending.delete(messageId); reject(new Error(`timeout: ${method}`)) }, 30000)
  pending.set(messageId, { resolve, reject, timer })
})

await send('Page.enable')
await send('Runtime.enable')
await send('Log.enable')

const results = []
for (const route of ROUTES) {
  consoleErrors.length = 0
  await send('Page.navigate', { url: BASE + route.path })
  await sleep(4000)
  let state = { title: '', text: '' }
  try {
    const result = await send('Runtime.evaluate', {
      expression: 'JSON.stringify({ title: document.title, text: document.body.innerText })',
      returnByValue: true,
    })
    state = JSON.parse(result.result.value)
  } catch (error) {
    state.text = `evaluate failed: ${error.message}`
  }
  const okTitle = state.title === route.title
  const okText = state.text.includes(route.expect)
  results.push({
    route: route.path,
    title: okTitle ? 'OK' : `MISMATCH(${state.title})`,
    text: okText ? 'OK' : `MISS(${route.expect})`,
    consoleErrors: consoleErrors.length ? consoleErrors : 'none',
    pass: okTitle && okText && consoleErrors.length === 0,
  })
}

ws.close()
await fetch(`${CDP}/json/close/${target.id}`).catch(() => {})
console.log(JSON.stringify(results, null, 1))
const failed = results.filter((r) => !r.pass)
console.log(failed.length ? `FAIL: ${failed.length} 条路由未通过` : 'ALL ROUTES PASS')
process.exit(failed.length ? 1 : 0)
