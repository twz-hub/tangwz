import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import sharp from 'sharp'

async function waitForPageReady(page: Page, path: string) {
  await expect(page.locator('[data-route-path]')).toHaveAttribute('data-route-path', path, { timeout: 30000 })
  await page.waitForFunction((expected) => {
    const current = document.querySelector<HTMLElement>('[data-route-path]')
    return current?.dataset.routePath === expected && current.dataset.pageLoading !== 'true'
      && !current.matches('.page-enter-active, .page-leave-active')
      && !current.querySelector('.profile-next-enter-active, .profile-next-leave-active, .profile-previous-enter-active, .profile-previous-leave-active')
  }, path, { polling: 100 })
}

async function waitForNestReady(page: Page) {
  await page.waitForFunction(() => Boolean((window as any).__nest)
    && document.querySelector('.nest-canvas.is-ready')?.getAttribute('aria-hidden') === 'false'
    && document.querySelector('.nest-stage')?.getAttribute('aria-busy') === 'false', undefined, { timeout: 40000, polling: 100 })
}

for (const route of ['/', '/tangwz', '/lixq', '/blog', '/love', '/guestbook', '/about', '/todos', '/trips', '/memories', '/admin', '/admin/love', '/unknown-check']) {
  test(`accessible and usable ${route}`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(route)
    await waitForPageReady(page, route)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `https://www.tangwz.cn${route}`)
    if (route === '/') {
      const cards = page.locator('.hub-page .profile-card')
      await expect(cards).toHaveCount(2)
      for (const profile of ['tangwz', 'lixq']) {
        await expect(cards.and(page.locator(`[href="/${profile}"]`))).toBeInViewport({ ratio: 1 })
      }
      await expect(page.locator('.hub-page [href^="/admin"]')).toHaveCount(0)
    }
    const violations = (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations
    expect(violations.map(({ id, impact, nodes }) => ({ id, impact, selectors: nodes.map((node) => node.target) }))).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    expect(errors).toEqual([])
    await page.screenshot({ path: `output/site-${test.info().project.name}-${route.replace(/\W/g, '_') || 'home'}.png`, fullPage: true })
  })
}

test('article metadata and not-found state survive SPA navigation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/api/site/settings', (route) => route.fulfill({ json: { settings: {
    tangwz_avatar: '/avatar-240.webp', lixq_avatar: '/avatar-240.webp',
    tangwz_city: '', lixq_city: '', notice: '', now_text: '',
  } } }))
  await page.route('**/api/couple/profile', (route) => route.fulfill({ json: { profile: null } }))
  await page.route('**/api/posts/qa-article', (route) => route.fulfill({ json: { post: { slug: 'qa-article', title: 'QA article', summary: 'Unique article summary', content_md: '## Section\nContent', status: 'published', author: 'tangwz', tags: '', created_at: 1, updated_at: 1 }, previous: null, next: null } }))
  await page.route('**/api/posts/qa-missing', (route) => route.fulfill({ status: 404, json: { error: 'not found' } }))
  await page.goto('/blog/qa-article')
  await waitForPageReady(page, '/blog/qa-article')
  await expect(page).toHaveTitle('QA article · Blog')
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', 'Unique article summary')
  const articleViolations = (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations
  expect(articleViolations.map(({ id, impact, nodes }) => ({ id, impact, selectors: nodes.map((node) => node.target) }))).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  await page.getByRole('link', { name: '共同主页', exact: true }).click()
  await waitForPageReady(page, '/')
  await expect(page).toHaveTitle('Tangwz & Lixq')
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'website')
  await page.goto('/blog/qa-missing')
  await waitForPageReady(page, '/blog/qa-missing')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')
  await page.getByRole('link', { name: '共同主页', exact: true }).click()
  await waitForPageReady(page, '/')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'index, follow, max-image-preview:large')
})

test('nest renders a nonblank canvas with accessible controls', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  // Static acceptance needs its own startup budget and a naturally settled
  // frame. Reduced motion also pauses the backdrop's media and CSS motion.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/nest')
  await waitForNestReady(page)
  const canvas = page.locator('canvas')
  await expect(canvas).toBeVisible()
  await page.waitForFunction(() => (window as any).__nest.getRenderer().info.render.frame > 0, undefined, { polling: 100 })
  const violations = (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations
  expect(violations.map(({ id, nodes }) => ({ id, selectors: nodes.map((n) => n.target) }))).toEqual([])
  const shot = await canvas.screenshot({ animations: 'disabled' })
  const { data } = await sharp(shot).resize(64, 64).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const colors = new Set<string>()
  for (let i = 0; i < data.length; i += 3) colors.add(`${data[i] >> 4},${data[i + 1] >> 4},${data[i + 2] >> 4}`)
  expect(colors.size).toBeGreaterThan(20)
  await page.screenshot({ path: `output/nest-${test.info().project.name}.png`, animations: 'disabled' })
  await page.setViewportSize({ width: 320, height: 568 })
  const headerFits = await page.evaluate(() => {
    const heading = document.querySelector('.nest-heading')!
    const title = heading.querySelector('h1')!
    const tools = document.querySelector('.nest-top-tools')!
    const stage = document.querySelector('.nest-stage')!
    return title.getBoundingClientRect().height <= parseFloat(getComputedStyle(title).lineHeight) + 1
      && heading.getBoundingClientRect().bottom <= stage.getBoundingClientRect().top
      && heading.getBoundingClientRect().right <= tools.getBoundingClientRect().left
  })
  expect(headerFits).toBe(true)
  expect(errors).toEqual([])
})

test('birdbath control exposes the same accessible name as its tooltip', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/nest')
  await waitForNestReady(page)
  const birdbath = page.getByRole('button', { name: '小鸟饮水', exact: true })
  await expect(birdbath.locator('.nest-tooltip')).toHaveText('小鸟饮水')
})
