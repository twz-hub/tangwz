import { test, expect } from '@playwright/test'

// Keep action/DOM/network evidence without continuously encoding WebGL frames
// in SwiftShader. Pixel acceptance remains in site.spec.ts and the visual suite.
test.use({ trace: { mode: 'on', screenshots: false } })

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
  const before = await page.evaluate(() => (window as any).__nest.getCamera().position.toArray())
  await page.getByRole('button', { name: '放大', exact: true }).click()
  await page.waitForFunction((start) => (window as any).__nest.getCamera().position.toArray()
    .some((value: number, index: number) => Math.abs(value - start[index]) > 0.01), before, { polling: 100 })
  await page.getByRole('button', { name: '还原视角', exact: true }).click()
  await page.waitForFunction((start) => {
    const scene = (window as any).__nest.getNestScene()
    return scene.transition === null && scene.getCamera().position.toArray()
      .every((value: number, index: number) => Math.abs(value - start[index]) < 0.001)
  }, before, { polling: 100 })
  const capturedFrame = await page.evaluate(() => (window as any).__nest.getRenderer().info.render.frame)
  expect(capturedFrame).toBeGreaterThan(0)
  await page.waitForFunction((frame) => {
    const scene = (window as any).__nest.getNestScene()
    return scene.isRunning() && scene.getRenderer().info.render.frame >= frame + 2
  }, capturedFrame, { polling: 100 })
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
