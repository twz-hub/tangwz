/**
 * 小窝视觉回归——浏览器捕获阶段（ego-browser SDK 驱动）。
 *
 * 由 visual-ego.mjs 以
 *   ego-browser nodejs < scripts/visual-ego.mjs
 * 方式运行（stdin 形态，见 ego-browser skill），仅做浏览器侧工作：
 * 固定视口/时钟 → 六机位截图 → 写 tests/visual/current/ 与 capture-meta.json。
 * 像素比对与压缩在 scripts/visual-compare.mjs（普通 Node + sharp）完成——
 * ego 的 Node 运行时加载原生模块（sharp/libvips）会直接崩溃，切勿在这里引入。
 *
 * 为什么用 ego：系统 Edge 会自动更新，一次小版本更新就让全部基线漂移
 * 20%+（2026-11-15 Edge .46→.60 实测 courtyard 三机位 19%~32% 假差异）。
 * ego 的 Chromium 跟随 ego lite 应用版本；应用更新后若全部机位出现均匀
 * 小差异，重录基线即可（npm run test:visual:update）。
 *
 * 与 scripts/nest-visual.mjs（裸 CDP 参考实现）逐条对应：
 * 冻结 Date 构造器 → 固定视口 750×485 → 等 __nest → 等光照收敛 →
 * 冻结粒子 → 执行 act 脚本 → 强制渲染一帧 → 截图。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const CURRENT = path.join(ROOT, 'tests', 'visual', 'current')
/** ego 脚本不继承 shell 环境变量，dev server 端口直接写死（本地约定 5173）。 */
const BASE = 'http://127.0.0.1:5173'
const WIDTH = 750
const HEIGHT = 485

const WALK_TOLERANCE = 0.035
const TOLERANCE = 0.02
/** 忽略边缘：抗锯齿和窗口尺寸抖动会在边上产生最多 2px 的偏移。 */
const EDGE_MARGIN = 2

const SHOTS = [
  { name: 'courtyard-wide', act: 'act-wide.mjs', wait: 9000 },
  { name: 'courtyard-house', act: 'act-house.mjs', wait: 9000 },
  { name: 'courtyard-roof', act: 'act-roof.mjs', wait: 9000 },
  { name: 'room-overview', act: 'act-inside.mjs', wait: 8000 },
  { name: 'room-close', act: 'act-room-close.mjs', wait: 8000 },
  { name: 'room-walk', act: 'act-walk.mjs', wait: 8000, tolerance: WALK_TOLERANCE },
]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function captureAll({ task: suppliedTask, baseURL = BASE, finish = !suppliedTask } = {}) {
  fs.mkdirSync(CURRENT, { recursive: true })

  const task = suppliedTask ?? await taskSpace('nest-visual-regression')
  const page = task.page('p1')

  // ego 的截图在窗口最小化时会拒绝；先恢复成常规窗口。
  try {
    const win = await page.cdp('Browser.getWindowForTarget')
    await task.cdp('Browser.setWindowBounds', { windowId: win.windowId, bounds: { windowState: 'normal' } })
    await sleep(800)
  } catch (error) {
    console.log(`[窗口] 恢复失败（继续尝试）：${error.message}`)
  }

  // 冻结页面时钟：视觉基线不能烤进真实时段的光照（与 nest-visual.mjs 同款注入）。
  await page.cdp('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => {
      const NativeDate = Date
      const fixedTime = NativeDate.parse('2026-11-03T19:19:00+08:00')
      globalThis.Date = class VisualTestDate extends NativeDate {
        constructor(...args) { super(...(args.length ? args : [fixedTime])) }
        static now() { return NativeDate.now() }
      }
    })()`,
  })
  await page.cdp('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Shanghai' })
  await page.cdp('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false })

  for (const shot of SHOTS) {
    shot.expression = fs.readFileSync(path.join(HERE, shot.act), 'utf8')
  }

  for (const shot of SHOTS) {
    await page.goto(`${baseURL}/nest`)
    await page.waitForFunction(() => Boolean(window.__nest), undefined, { timeout: 60000 })
    // 光照收敛（approach）比 ready 钩子和相机过渡更慢，按机位给足等待。
    await sleep(shot.wait)

    // 冻结按时间变化的粒子（炊烟/萤火虫/串灯），像素比对只验证静态构图与配色。
    const freeze = await page.cdp('Runtime.evaluate', {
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
        })
        return 'frozen ' + n
      })()`,
      returnByValue: true,
    }).catch(() => null)
    if (freeze?.result?.value && String(freeze.result.value).startsWith('no')) {
      throw new Error(`冻结动画失败：${freeze.result.value}`)
    }

    const action = await page.cdp('Runtime.evaluate', { expression: shot.expression, returnByValue: true, awaitPromise: true })
    if (action.exceptionDetails) {
      throw new Error(`动作脚本出错 ${action.exceptionDetails.text}: ${action.exceptionDetails.exception?.description ?? ''}`)
    }
    const rendered = await page.cdp('Runtime.evaluate', {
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

    const data = await page.cdp('Page.captureScreenshot', { format: 'png' })
    fs.writeFileSync(path.join(CURRENT, `${shot.name}.png`), Buffer.from(data.data, 'base64'))
    console.log(`[截图] ${shot.name}`)
  }

  fs.writeFileSync(
    path.join(CURRENT, 'capture-meta.json'),
    JSON.stringify({
      capturedAt: new Date().toISOString(),
      size: { width: WIDTH, height: HEIGHT },
      edgeMargin: EDGE_MARGIN,
      shots: SHOTS.map(({ name, tolerance }) => ({ name, tolerance: tolerance ?? TOLERANCE })),
    }, null, 2),
  )
  console.log('CAPTURE OK')
  if (finish) await task.finish({ keep: [] })
}
