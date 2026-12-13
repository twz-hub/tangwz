import { test, expect, type Page } from '@playwright/test'

// Keep action/DOM/network evidence without continuously encoding WebGL frames
// in SwiftShader. Pixel acceptance remains in site.spec.ts and the visual suite.
test.use({ trace: { mode: 'on', screenshots: false } })

async function stableNestCamera(page: Page) {
  // Poll camera/layout values independently of expensive SwiftShader renders.
  // Frame advancement is asserted separately below; stability is not an FPS test.
  const stability = await page.evaluateHandle(() => ({ anchor: null as number[] | null, stableSince: 0, samples: 0 }))
  try {
    const sample = await page.waitForFunction((state) => {
      const root = document.querySelector<HTMLElement>('[data-route-path]')
      const stage = document.querySelector<HTMLElement>('.nest-stage')
      const canvas = document.querySelector<HTMLCanvasElement>('.nest-canvas.is-ready')
      const scene = (window as any).__nest?.getNestScene()
      if (document.fonts.status === 'loaded'
        && root?.dataset.routePath === '/nest' && root.dataset.pageLoading !== 'true'
        && !root.matches('.page-enter-active, .page-leave-active')
        && stage?.getAttribute('aria-busy') === 'false' && stage.clientWidth > 0 && stage.clientHeight > 0
        && canvas?.getAttribute('aria-hidden') === 'false' && getComputedStyle(canvas).opacity === '1'
        && scene?.transition === null && scene.phase === 'far' && scene.getMode() === 'overview') {
        const camera = scene.getCamera()
        const size = [stage.clientWidth, stage.clientHeight]
        const position = camera.position.toArray() as number[]
        const target = scene.controls.target.toArray() as number[]
        const values = [...size, ...position, ...target, camera.fov]
        const now = performance.now()
        if (state.anchor && values.every((value, index) => Math.abs(value - state.anchor![index]!) < 0.000001)) state.samples++
        else { state.anchor = values; state.stableSince = now; state.samples = 1 }
        if (state.samples >= 4 && now - state.stableSince >= 200) {
          return { size, position, target, fov: camera.fov as number, radius: camera.position.distanceTo(scene.controls.target) as number }
        }
      } else { state.anchor = null; state.samples = 0 }
      return false
    }, stability, { timeout: 5000, polling: 100 })
    try {
      const value = await sample.jsonValue()
      if (!value) throw new Error('Nest camera wait returned no stable sample')
      return value
    } finally { await sample.dispose() }
  } finally { await stability.dispose() }
}

test('nest moves and resets in normal motion', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/nest')
  await page.waitForFunction(() => Boolean((window as any).__nest)
    && document.querySelector('.nest-canvas.is-ready')?.getAttribute('aria-hidden') === 'false'
    && document.querySelector('.nest-stage')?.getAttribute('aria-busy') === 'false', undefined, { timeout: 40000, polling: 100 })
  const canvas = page.locator('canvas')
  await expect(canvas).toBeVisible()
  const before = await stableNestCamera(page)
  await page.getByRole('button', { name: '放大', exact: true }).click()
  const zoomed = await stableNestCamera(page)
  expect(zoomed.size).toEqual(before.size)
  expect(zoomed.target).toEqual(before.target)
  expect(zoomed.fov).toBe(before.fov)
  expect(zoomed.position.some((value, index) => Math.abs(value - before.position[index]!) > 0.01)).toBe(true)
  expect(zoomed.radius / before.radius).toBeCloseTo(0.9, 6)
  await page.getByRole('button', { name: '还原视角', exact: true }).click()
  const reset = await stableNestCamera(page)
  expect(reset.size).toEqual(before.size)
  expect(reset.position.every((value, index) => Math.abs(value - before.position[index]!) < 0.001)).toBe(true)
  expect(reset.target).toEqual(before.target)
  expect(reset.fov).toBe(before.fov)
  const capturedFrame = await page.evaluate(() => (window as any).__nest.getRenderer().info.render.frame)
  expect(capturedFrame).toBeGreaterThan(0)
  await page.waitForFunction((frame) => {
    const scene = (window as any).__nest.getNestScene()
    return scene.isRunning() && scene.getRenderer().info.render.frame >= frame + 2
  }, capturedFrame, { timeout: 10000, polling: 100 })
  const scene = await page.evaluateHandle(() => (window as any).__nest.getNestScene())
  // Leave through the UI so the scene is disposed before context/trace teardown.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('link', { name: '返回主页', exact: true }).click()
  await expect(page.locator('[data-route-path]')).toHaveAttribute('data-route-path', '/', { timeout: 30000 })
  await page.waitForFunction(() => {
    const current = document.querySelector<HTMLElement>('[data-route-path]')
    return current?.dataset.routePath === '/' && current.dataset.pageLoading !== 'true'
      && !current.matches('.page-enter-active, .page-leave-active')
  }, undefined, { polling: 100 })
  await expect(canvas).toHaveCount(0)
  expect(await scene.evaluate((current) => current.isRunning())).toBe(false)
  await scene.dispose()
  expect(errors).toEqual([])
})
