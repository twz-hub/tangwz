import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const TOKEN = 'travel-accessibility-synthetic-token'

const trip = {
  id: 71,
  title: '湖边周末',
  destination: '杭州西湖',
  start_date: '2026-12-12',
  end_date: '2026-12-13',
  status: 'planning',
  itinerary: [{ id: 'day-1', date: '2026-12-12', content: '沿湖散步，傍晚看日落。' }],
  checklist: [{ id: 'bag-1', content: '带上相机', done: false }],
  author: 'tangwz',
  journal_id: null,
  version: 1,
  created_at: Date.UTC(2026, 11, 1),
  updated_at: Date.UTC(2026, 11, 1),
}

const place = {
  id: 81,
  name: '西湖边',
  city: '杭州',
  visited_on: '2026-11-08',
  note: '秋天散步。',
  photo_count: 0,
  author: 'tangwz',
  version: 1,
  created_at: Date.UTC(2026, 10, 8),
  updated_at: Date.UTC(2026, 10, 8),
}

async function fixtures(page: Page, options: { failFirstPlaces?: boolean; failFirstDetail?: boolean } = {}) {
  const writes: string[] = []
  let placeListAttempts = 0
  let placeDetailAttempts = 0
  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const method = request.method()
    if (method !== 'GET') {
      writes.push(`${method} ${url.pathname}`)
      await route.fulfill({ status: 409, json: { error: 'synthetic fixture is read only' } })
      return
    }

    if (url.pathname === '/api/site/settings') {
      await route.fulfill({ json: { settings: null } })
    } else if (url.pathname === '/api/couple/profile') {
      await route.fulfill({ json: { profile: null } })
    } else if (url.pathname === '/api/status') {
      await route.fulfill({ json: { devices: [] } })
    } else if (url.pathname === '/api/geo') {
      await route.fulfill({ json: { city: '', latitude: null, longitude: null } })
    } else if (url.pathname === '/api/couple/check') {
      const valid = request.headers().authorization === `Bearer ${TOKEN}`
      await route.fulfill({ status: valid ? 200 : 401, json: valid ? { author: 'tangwz' } : { error: 'invalid' } })
    } else if (url.pathname === '/api/couple/trips') {
      await route.fulfill({ json: { trips: [trip], hasMore: false, author: 'tangwz' } })
    } else if (url.pathname === '/api/couple/places') {
      placeListAttempts++
      if (options.failFirstPlaces && placeListAttempts === 1) {
        await route.fulfill({ status: 503, json: { error: 'synthetic unavailable' } })
      } else {
        await route.fulfill({ json: { places: [place], hasMore: false, author: 'tangwz' } })
      }
    } else if (url.pathname === '/api/couple/places/81') {
      placeDetailAttempts++
      if (options.failFirstDetail && placeDetailAttempts === 1) {
        await route.fulfill({ status: 503, json: { error: 'synthetic detail unavailable' } })
      } else {
        await route.fulfill({ json: { place: { ...place, photos: [] } } })
      }
    } else {
      await route.fulfill({ status: 404, json: { error: 'unconfigured synthetic request' } })
    }
  })
  return { writes }
}

async function expectAccessible(page: Page) {
  const violations = (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations
  expect(violations.map(({ id, impact, nodes }) => ({ id, impact, selectors: nodes.map((node) => node.target) }))).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
}

test('travel locked and unlocked states stay accessible and keyboard-operable without writes', async ({ page }) => {
  const api = await fixtures(page)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/trips')
  await expect(page.getByLabel('情侣口令', { exact: true })).toBeVisible()
  await expectAccessible(page)
  const originalViewport = page.viewportSize()!
  await page.setViewportSize({ width: 320, height: 568 })
  await expectAccessible(page)
  await page.setViewportSize(originalViewport)

  await page.getByLabel('情侣口令', { exact: true }).fill(TOKEN)
  await page.getByLabel('情侣口令', { exact: true }).press('Tab')
  const unlock = page.getByRole('button', { name: '解锁', exact: true })
  await expect(unlock).toBeFocused()
  await unlock.press('Enter')
  await expect(page.getByRole('article').filter({ hasText: '湖边周末' })).toBeVisible()
  await expectAccessible(page)

  const plans = page.getByRole('tab', { name: '行程计划', exact: true })
  const places = page.getByRole('tab', { name: '去过的地方', exact: true })
  await plans.focus()
  await plans.press('ArrowRight')
  await expect(places).toHaveAttribute('aria-selected', 'true')
  await expect(places).toBeFocused()
  await expectAccessible(page)
  await places.press('ArrowLeft')
  await expect(plans).toHaveAttribute('aria-selected', 'true')
  await expect(plans).toBeFocused()

  await page.getByRole('tab', { name: '去过的地方', exact: true }).click()
  await page.getByRole('link', { name: /西湖边/ }).click()
  await expect(page.getByRole('article').filter({ hasText: '西湖边' })).toBeVisible()
  await expectAccessible(page)
  expect(api.writes).toEqual([])
  expect(errors).toEqual([])
})

test('travel list and detail retries retain prior data and return keyboard focus to durable status', async ({ page }) => {
  const api = await fixtures(page, { failFirstPlaces: true, failFirstDetail: true })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/trips')
  await page.getByLabel('情侣口令', { exact: true }).fill(TOKEN)
  await page.getByRole('button', { name: '解锁', exact: true }).click()
  await page.getByRole('tab', { name: '去过的地方', exact: true }).click()

  const retryList = page.getByRole('button', { name: '重试读取足迹', exact: true })
  await expect(retryList).toBeVisible()
  await retryList.focus()
  await expect(retryList).toBeFocused()
  await retryList.press('Enter')
  await expect(page.getByRole('link', { name: /西湖边/ })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: '已读取 1 条足迹' })).toBeFocused()
  await expect(page.getByRole('status').filter({ hasText: '已读取 1 条足迹' })).toBeVisible()

  await page.getByRole('link', { name: /西湖边/ }).click()
  const retryDetail = page.getByRole('button', { name: '重试读取「西湖边」详情', exact: true })
  await expect(retryDetail).toBeVisible()
  await retryDetail.focus()
  await expect(retryDetail).toBeFocused()
  await retryDetail.press('Enter')
  await expect(page.getByRole('article').filter({ hasText: '西湖边' })).toBeVisible()
  await expect(retryDetail).toHaveCount(0)
  await expect(page.getByRole('status').filter({ hasText: '当前详情：「西湖边」。' })).toBeFocused()
  await expectAccessible(page)
  expect(api.writes).toEqual([])
  expect(errors).toEqual([])
})
