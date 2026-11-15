import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import sharp from 'sharp'

for (const route of ['/', '/tangwz', '/lixq', '/blog', '/love', '/guestbook', '/about', '/todos', '/admin', '/admin/love', '/unknown-check']) {
  test(`accessible and usable ${route}`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(route)
    await expect(page.locator('[data-route-path]')).toHaveAttribute('data-route-path', route, { timeout: 30000 })
    await page.waitForFunction(() => !document.querySelector('[data-page-loading="true"]'))
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `https://www.tangwz.cn${route}`)
    const violations = (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations
    expect(violations.map(({ id, impact, nodes }) => ({ id, impact, selectors: nodes.map((node) => node.target) }))).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    expect(errors).toEqual([])
    await page.screenshot({ path: `output/site-${test.info().project.name}-${route.replace(/\W/g, '_') || 'home'}.png`, fullPage: true })
  })
}

test('article metadata and not-found state survive SPA navigation', async ({ page }) => {
  await page.route('**/api/posts/qa-article', (route) => route.fulfill({ json: { post: { slug: 'qa-article', title: 'QA article', summary: 'Unique article summary', content_md: '## Section\nContent', status: 'published', author: 'tangwz', tags: '', created_at: 1, updated_at: 1 }, previous: null, next: null } }))
  await page.route('**/api/posts/qa-missing', (route) => route.fulfill({ status: 404, json: { error: 'not found' } }))
  await page.goto('/blog/qa-article')
  await expect(page).toHaveTitle('QA article · Blog')
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', 'Unique article summary')
  await page.getByRole('link', { name: '共同主页', exact: true }).click()
  await expect(page).toHaveTitle('Tangwz & Lixq')
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'website')
  await page.goto('/blog/qa-missing')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')
  await page.getByRole('link', { name: '共同主页', exact: true }).click()
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'index, follow')
})

test('nest renders, moves and retains usable controls', async ({ page }) => {
  await page.goto('/nest')
  await page.waitForFunction(() => Boolean((window as any).__nest), undefined, { timeout: 40000 })
  const canvas = page.locator('canvas')
  await expect(canvas).toBeVisible()
  const before = await page.evaluate(() => { const s = (window as any).__nest; return (s.nest ?? s).getCamera().position.toArray() })
  await page.getByRole('button', { name: '放大', exact: true }).click()
  await page.waitForFunction((start) => { const s = (window as any).__nest; return (s.nest ?? s).getCamera().position.toArray().some((v: number, i: number) => Math.abs(v - start[i]) > 0.01) }, before)
  await page.getByRole('button', { name: '还原视角', exact: true }).click()
  const violations = (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations
  expect(violations.map(({ id, nodes }) => ({ id, selectors: nodes.map((n) => n.target) }))).toEqual([])
  const shot = await canvas.screenshot()
  const { data } = await sharp(shot).resize(64, 64).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const colors = new Set<string>()
  for (let i = 0; i < data.length; i += 3) colors.add(`${data[i] >> 4},${data[i + 1] >> 4},${data[i + 2] >> 4}`)
  expect(colors.size).toBeGreaterThan(20)
  await page.screenshot({ path: `output/nest-${test.info().project.name}.png` })
})

test('birdbath control exposes the same accessible name as its tooltip', async ({ page }) => {
  await page.goto('/nest')
  await page.waitForFunction(() => Boolean((window as any).__nest), undefined, { timeout: 40000 })
  const birdbath = page.getByRole('button', { name: '小鸟饮水', exact: true })
  await expect(birdbath.locator('.nest-tooltip')).toHaveText('小鸟饮水')
})
