/**
 * 小窝视觉回归：按固定机位截图，与基线图做像素比对。
 *
 * 用法：
 *   node scripts/nest-visual.mjs            比对（失败则退出码 1）
 *   node scripts/nest-visual.mjs --update   重新生成基线
 *
 * 常规入口是 ego 管线（npm run test:visual → scripts/visual-ego-core.mjs）。
 * 本脚本是裸 CDP 参考实现：需自备 headless Chromium --remote-debugging-port=9222
 * （CDP_PORT 指定端口）——不要用系统 Edge，它会自动更新导致基线漂移。
 * 基线放在 tests/visual/baseline/，比对容差见 TOLERANCE。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { prepareImageForModel } from './prepare-image-for-model.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const BASELINE = path.join(ROOT, 'tests', 'visual', 'baseline')
const CURRENT = path.join(ROOT, 'tests', 'visual', 'current')
const UPDATE = process.argv.includes('--update')

/** 允许的像素差比例：软件渲染有轻微抖动，留一点余量。 */
const TOLERANCE = 0.02
/**
 * 第一人称漫游机位的容差单独放宽。
 * 相机在 walk 模式下由 walk.update 驱动，带时间相关的插值与阻尼，
 * 每次渲染都会有亚像素级的位置抖动，静态机位不会。
 */
const WALK_TOLERANCE = 0.035
/** 忽略边缘：抗锯齿和 resize 会在边上产生最多 2px 的偏移。 */
const EDGE_MARGIN = 2

/** 每个机位的定义。 */
const SHOTS = [
  { name: 'courtyard-wide', act: 'act-wide.mjs', wait: 9000 },
  { name: 'courtyard-house', act: 'act-house.mjs', wait: 9000 },
  { name: 'courtyard-roof', act: 'act-roof.mjs', wait: 9000 },
  { name: 'room-overview', act: 'act-inside.mjs', wait: 8000 },
  { name: 'room-close', act: 'act-room-close.mjs', wait: 8000 },
  { name: 'room-walk', act: 'act-walk.mjs', wait: 8000, tolerance: WALK_TOLERANCE },
]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 找到 dev server 的端口。 */
async function findPort() {
  if (process.env.VISUAL_BASE) return new URL(process.env.VISUAL_BASE).port
  for (const port of [5173, 5174, 5175, 5176, 5177, 5178]) {
    try {
      const res = await fetch(`http://localhost:${port}/nest`, { method: 'HEAD' })
      if (res.status < 500) return port
    } catch { /* 继续试下一个端口 */ }
  }
  throw new Error('找不到运行中的 dev server')
}

/** 调 CDP 截图，返回 PNG buffer。 */
async function capture(url, actionFile, waitMs) {
  const { default: WebSocket } = await import('ws')
  const cdp = `http://127.0.0.1:${process.env.CDP_PORT || '9222'}`
  const target = await (await fetch(`${cdp}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json()
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    ws.once('open', resolve)
    ws.once('error', reject)
  })
  let id = 0
  const pending = new Map()
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString())
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject, timeout } = pending.get(msg.id)
      clearTimeout(timeout)
      pending.delete(msg.id)
      if (msg.error) reject(new Error(JSON.stringify(msg.error)))
      else resolve(msg.result)
    }
  })
  const send = (method, params = {}) => {
    const messageId = ++id
    ws.send(JSON.stringify({ id: messageId, method, params }))
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        pending.delete(messageId)
        reject(new Error(`timeout: ${method}`))
      }, 60000)
      pending.set(messageId, { resolve, reject, timeout })
    })
  }

  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Shanghai' })
  await send('Emulation.setDeviceMetricsOverride', {
    width: 750,
    height: 485,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => {
      const NativeDate = Date
      const fixedTime = NativeDate.parse('2026-11-03T19:19:00+08:00')
      globalThis.Date = class VisualTestDate extends NativeDate {
        constructor(...args) { super(...(args.length ? args : [fixedTime])) }
        static now() { return NativeDate.now() }
      }
    })()`,
  })
  await send('Page.navigate', { url })
  const deadline = Date.now() + 60000
  let ready = false
  while (Date.now() < deadline) {
    const state = await send('Runtime.evaluate', { expression: 'Boolean(window.__nest)', returnByValue: true }).catch(() => null)
    if (state?.result?.value) { ready = true; break }
    await sleep(300)
  }
  if (!ready) throw new Error('Nest scene did not become ready within 60 seconds')
  // Lighting converges more slowly than the ready hook and camera transition.
  await sleep(waitMs)

  // 冻结算法的动画元素。炊烟、萤火虫、串灯闪烁都是按时间变化的，
  // 像素级比对必然对不上；视觉回归要验证的是静态构图与配色，
  // 所以把这些粒子先固定下来。
  const freeze = await send('Runtime.evaluate', {
    expression: `(() => {
      const s = window.__nest
      if (!s) return 'no hook'
      const nest = s.nest ?? s
      let n = 0
      nest.getScene().traverse((o) => {
        if (o.isSprite && o.material) {
          o.material.opacity = o.userData.frozenOpacity ?? o.material.opacity
          o.userData.frozenOpacity = o.material.opacity
          o.visible = false
          n++
        }
        if (o.isPoints) o.visible = false
      })
      return 'frozen ' + n
    })()`,
    returnByValue: true,
  }).catch(() => null)
  if (freeze?.result?.value && String(freeze.result.value).startsWith('no')) {
    throw new Error(`冻结动画失败：${freeze.result.value}`)
  }

  const expression = fs.readFileSync(path.join(HERE, actionFile), 'utf8')
  const action = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (action.exceptionDetails) {
    throw new Error(`动作脚本出错 ${action.exceptionDetails.text}: ${action.exceptionDetails.exception?.description ?? ''}`)
  }
  const rendered = await send('Runtime.evaluate', {
    expression: `(() => {
      const s = window.__nest
      if (!s) return 'no hook'
      const nest = s.nest ?? s
      nest.getRenderer().render(nest.getScene(), nest.getCamera())
      return 'rendered'
    })()`,
    returnByValue: true,
  })
  if (rendered.result.value !== 'rendered') throw new Error(`截图前渲染失败：${rendered.result.value}`)
  await sleep(300)
  const shot = await send('Page.captureScreenshot', { format: 'png' })
  ws.close()
  await fetch(`${cdp}/json/close/${target.id}`).catch(() => {})
  return Buffer.from(shot.data, 'base64')
}

/**
 * 像素级差异。
 *
 * 不能直接比 PNG 字节流：同一画面两次渲染的 PNG 压缩结果也可能不同
 * （时间戳、块顺序），实测差异会到 100%。必须解码成像素再比。
 * 项目里有 sharp，用它把 PNG 解成原始像素。
 */
async function diffRatio(aPath, bPath) {
  const sharp = (await import('sharp')).default
  const [a, b] = await Promise.all([
    sharp(aPath).raw().toBuffer({ resolveWithObject: true }),
    sharp(bPath).raw().toBuffer({ resolveWithObject: true }),
  ])
  if (a.info.width !== b.info.width || a.info.height !== b.info.height) return 1
  const { width, height, channels } = a.info
  // 忽略边缘若干像素：抗锯齿和窗口尺寸抖动会在边上产生偏移
  const margin = EDGE_MARGIN
  let differing = 0
  let total = 0
  for (let y = margin; y < height - margin; y++) {
    for (let x = margin; x < width - margin; x++) {
      const i = (y * width + x) * channels
      total++
      // 允许每个通道 ±3 的量化误差（色调映射/阴影抖动）
      const dr = Math.abs(a.data[i] - b.data[i])
      const dg = Math.abs(a.data[i + 1] - b.data[i + 1])
      const db = Math.abs(a.data[i + 2] - b.data[i + 2])
      if (dr > 3 || dg > 3 || db > 3) differing++
    }
  }
  return total ? differing / total : 1
}

async function main() {
  const port = await findPort()
  const url = `${process.env.VISUAL_BASE || `http://127.0.0.1:${port}`}/nest`
  fs.mkdirSync(BASELINE, { recursive: true })
  fs.mkdirSync(CURRENT, { recursive: true })

  const failures = []
  // 机位必须串行跑。
  // 试过并行（6 个 target 同时截图），快是快了 3 倍，但 WebGL 上下文和
  // rAF 会互相抢占，渲染出来的画面是错乱的（甚至出现文字重叠）。
  // 视觉验证的前提是画面可信，宁可慢。
  for (const shot of SHOTS) {
    const png = await capture(url, shot.act, shot.wait)
    const currentPath = path.join(CURRENT, `${shot.name}.png`)
    fs.writeFileSync(currentPath, png)
    const reviewImage = await prepareImageForModel(currentPath)
    console.log(`[图片] ${shot.name} 模型查看版 ${reviewImage.bytes} bytes: ${reviewImage.path}`)

    const baselinePath = path.join(BASELINE, `${shot.name}.png`)
    if (!UPDATE && !fs.existsSync(baselinePath)) throw new Error(`Missing baseline: ${baselinePath}; inspect before --update`)
    if (UPDATE) {
      fs.copyFileSync(currentPath, baselinePath)
      console.log(`[基线] ${shot.name} 已${UPDATE ? '更新' : '创建'}`)
      continue
    }
    const ratio = await diffRatio(baselinePath, currentPath)
    const limit = shot.tolerance ?? TOLERANCE
    if (ratio > limit) {
      failures.push({ name: shot.name, ratio })
      console.error(`[差异] ${shot.name} 差异 ${(ratio * 100).toFixed(2)}% (容差 ${(limit * 100).toFixed(1)}%)`)
    } else {
      console.log(`[一致] ${shot.name} 差异 ${(ratio * 100).toFixed(2)}%`)
    }
  }

  if (failures.length) {
    console.error(`\n${failures.length} 个机位与基线不一致。当前图在 tests/visual/current/`)
    console.error('若是有意改动，确认无误后运行：node scripts/nest-visual.mjs --update')
    process.exit(1)
  }
  console.log('\n全部机位与基线一致')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
