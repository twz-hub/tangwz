import { readFile } from 'node:fs/promises'
import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import type { JournalEntry } from '../../src/lib/nest-journal'

const TOKEN = 'yearbook-ui-synthetic-token'
const inlinePhoto = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO2BTYsAAAAASUVORK5CYII='
const remotePhoto = 'https://yearbook-remote.invalid/photo.jpg'
const sampleEntry = (overrides: Partial<JournalEntry> = {}): JournalEntry => ({
  id: 11, book: 'diary', title: '河边散步', entry_date: '2026-10-08', mood: 'happy',
  content: '私密正文：风吹过水面。<script>untrusted text</script>', author: 'tangwz',
  photos: [{ id: 'qa-river', dataUrl: inlinePhoto, caption: '河边的合照' }],
  created_at: Date.UTC(2026, 9, 8), updated_at: Date.UTC(2026, 9, 8), version: 1,
  ...overrides,
})

async function fixtures(page: Page) {
  const requests: Array<{ method: string; path: string }> = []
  const unexpected: string[] = []
  const remoteRequests: string[] = []
  const entries = [
    sampleEntry(),
    sampleEntry({ id: 12, book: 'daily', title: '去年的日常', entry_date: '2025-12-03', content: '别把其他年份写进今年。', photos: [] }),
    sampleEntry({ id: 22, book: 'album', title: '没有选中的照片', entry_date: '2026-09-02', content: '未选中的正文不应被请求。' }),
  ]
  await page.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const method = request.method()
    if (url.pathname.startsWith('/api/')) {
      const path = url.pathname + url.search
      requests.push({ method, path })
      if (method === 'GET' && url.pathname === '/api/site/settings') {
        await route.fulfill({ json: { settings: null } })
      } else if (method === 'GET' && url.pathname === '/api/couple/profile') {
        await route.fulfill({ json: { profile: { name1: 'QA Tang', name2: 'QA Lix', avatar1: '', avatar2: '', anniversary: '2020-01-01', quotes: '' } } })
      } else if (method === 'GET' && url.pathname === '/api/couple/check') {
        const valid = request.headers().authorization === `Bearer ${TOKEN}`
        await route.fulfill({ status: valid ? 200 : 401, json: valid ? { author: 'tangwz' } : { error: '口令无效' } })
      } else if (method === 'GET' && url.pathname === '/api/nest/journal') {
        if (request.headers().authorization !== `Bearer ${TOKEN}`) {
          await route.fulfill({ status: 401, json: { error: '口令无效' } })
          return
        }
        const matching = entries.filter((entry) => entry.book === url.searchParams.get('book'))
        const offset = Number(url.searchParams.get('offset') ?? 0)
        const summaries = matching.slice(offset, offset + 20)
          .map(({ photos, content, ...entry }) => ({ ...entry, photo_count: photos.length, excerpt: content.slice(0, 160) }))
        await route.fulfill({ json: { entries: summaries, hasMore: false, author: 'tangwz' } })
      } else if (method === 'GET' && /^\/api\/nest\/journal\/\d+$/.test(url.pathname)) {
        const entry = entries.find((item) => item.id === Number(url.pathname.split('/').at(-1)))
        await route.fulfill({ status: entry ? 200 : 404, json: entry ? { entry } : { error: '不存在' } })
      } else if (method === 'GET' && url.pathname === '/api/couple/moments') {
        await route.fulfill({ json: { moments: [
          { id: 31, author: 'lixq', content: '一起吃过的晚饭', images: [inlinePhoto, remotePhoto], created_at: Date.UTC(2026, 10, 11, 4) },
          { id: 30, author: 'tangwz', content: '去年的动态不应加入', images: [], created_at: Date.UTC(2025, 10, 11, 4) },
        ] } })
      } else {
        unexpected.push(`${method} ${path}`)
        await route.fulfill({ status: 503, json: { error: 'Unconfigured synthetic request' } })
      }
      return
    }
    if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') {
      await route.continue()
      return
    }
    remoteRequests.push(request.url())
    await route.abort('blockedbyclient')
  })
  return { requests, unexpected, remoteRequests }
}

async function expectAccessible(page: Page) {
  const violations = (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations
  expect(violations.map(({ id, impact, nodes }) => ({ id, impact, selectors: nodes.map((node) => node.target) }))).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
}

test('builds a private yearbook only from explicitly loaded and selected memories', async ({ page }) => {
  const api = await fixtures(page)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/memories')
  await expect(page.getByLabel('情侣口令', { exact: true })).toBeVisible()
  await expectAccessible(page)
  const originalViewport = page.viewportSize()!
  await page.setViewportSize({ width: 320, height: 568 })
  await expectAccessible(page)
  await page.setViewportSize(originalViewport)
  const sourceRequests = () => api.requests.filter(({ path }) => path.startsWith('/api/nest/journal') || path.startsWith('/api/couple/moments'))
  const detailRequests = () => api.requests.filter(({ path }) => /^\/api\/nest\/journal\/\d+$/.test(path))
  expect(sourceRequests()).toEqual([])

  await page.getByLabel('情侣口令', { exact: true }).fill(TOKEN)
  await page.getByLabel('情侣口令', { exact: true }).press('Tab')
  await expect(page.getByRole('button', { name: '解锁', exact: true })).toBeFocused()
  await page.getByRole('button', { name: '解锁', exact: true }).press('Enter')
  await expect(page.getByLabel('年份', { exact: true })).toBeVisible()
  await expectAccessible(page)
  await page.getByLabel('年份', { exact: true }).fill('2026')
  expect(sourceRequests()).toEqual([])

  await page.getByRole('button', { name: '读取三册目录', exact: true }).click()
  await expect(page.locator('.yearbook-candidate')).toHaveCount(2)
  await expectAccessible(page)
  expect(sourceRequests().map(({ path }) => path).sort()).toEqual([
    '/api/nest/journal?book=album&offset=0',
    '/api/nest/journal?book=daily&offset=0',
    '/api/nest/journal?book=diary&offset=0',
  ])
  expect(detailRequests()).toEqual([])
  await expect(page.locator('.yearbook-boundary')).toContainText('已读取范围内的 2026 年记录')

  await page.getByRole('button', { name: '读取动态', exact: true }).click()
  await expect(page.locator('.yearbook-candidate')).toHaveCount(3)
  expect(api.requests.filter(({ path }) => path.startsWith('/api/couple/moments'))).toEqual([
    { method: 'GET', path: '/api/couple/moments?limit=20' },
  ])
  const diary = page.locator('[data-memory-key="diary:11"] input[type="checkbox"]')
  const moment = page.locator('[data-memory-key="moment:31"] input[type="checkbox"]')
  await diary.check()
  await moment.check()
  expect(detailRequests()).toEqual([])
  await expect(page.getByRole('button', { name: '生成预览', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: '生成预览', exact: true }).click()

  const preview = page.getByRole('region', { name: '回忆册预览', exact: true })
  await expect(preview).toBeVisible()
  await expect(preview.locator('.yearbook-memory')).toHaveCount(2)
  await expect(preview.locator('.yearbook-memory h3')).toHaveText(['河边散步', '一起吃过的晚饭'])
  await expect(preview).toContainText('私密正文：风吹过水面。<script>untrusted text</script>')
  await expect(preview).not.toContainText('未选中的正文不应被请求。')
  expect(detailRequests()).toEqual([{ method: 'GET', path: '/api/nest/journal/11' }])
  await expect(preview.locator('img')).toHaveCount(2)
  expect(await preview.locator('img').evaluateAll((images) => images.every((image) => image.getAttribute('src')?.startsWith('data:image/png;base64,')))).toBe(true)
  await expect(preview.locator('.yearbook-omitted')).toHaveText('1 张远程或不可嵌入的照片未纳入离线册。')
  await expectAccessible(page)
  expect(api.remoteRequests).toEqual([])

  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载回忆册', exact: true }).click()
  const download = await downloaded
  expect(download.suggestedFilename()).toBe('memories-2026.html')
  const path = await download.path()
  expect(path).not.toBeNull()
  const html = await readFile(path!, 'utf8')
  expect(html).toContain('<!doctype html>')
  expect(html).toContain('<h2>河边散步</h2>')
  expect(html).toContain('<h2>一起吃过的晚饭</h2>')
  expect(html).toContain('&lt;script&gt;untrusted text&lt;/script&gt;')
  expect(html).toContain(inlinePhoto)
  expect(html).toContain("default-src 'none'; img-src data:")
  expect(html).toContain('@media print')
  expect(html).not.toContain('<script>')
  expect(html).not.toContain(remotePhoto)
  expect(html).not.toContain('未选中的正文不应被请求。')
  expect(html).not.toMatch(/<img[^>]+src="https?:/)

  await page.getByRole('button', { name: '锁上回忆册', exact: true }).click()
  await expect(page.getByLabel('情侣口令', { exact: true })).toBeVisible()
  await expect(page.locator('.yearbook-preview')).toHaveCount(0)
  await expect(page.locator('.yearbook-candidate')).toHaveCount(0)
  await expect(page.locator('.yearbook-print-frame')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('tangwz:couple-token'))).toBeNull()
  expect(api.unexpected).toEqual([])
  expect(api.remoteRequests).toEqual([])
  expect(errors).toEqual([])
})

test('locking discards late private details and allows a fresh unlock', async ({ page }) => {
  const api = await fixtures(page)
  let releaseDetail!: () => void
  let markDetailRequested!: () => void
  const detailRequested = new Promise<void>((resolve) => { markDetailRequested = resolve })
  const detailReleased = new Promise<void>((resolve) => { releaseDetail = resolve })
  await page.route('**/api/nest/journal/11', async (route) => {
    markDetailRequested()
    await detailReleased
    await route.fulfill({ json: { entry: sampleEntry() } }).catch(() => {})
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/memories')
  await page.getByLabel('情侣口令', { exact: true }).fill(TOKEN)
  await page.getByRole('button', { name: '解锁', exact: true }).click()
  await page.getByLabel('年份', { exact: true }).fill('2026')
  await page.getByRole('button', { name: '读取三册目录', exact: true }).click()
  const diary = page.locator('[data-memory-key="diary:11"] input[type="checkbox"]')
  await diary.check()
  await page.getByRole('button', { name: '生成预览', exact: true }).click()
  await detailRequested
  await expect(page.getByRole('button', { name: '正在整理…', exact: true })).toBeDisabled()

  await page.getByRole('button', { name: '锁上回忆册', exact: true }).click()
  releaseDetail()
  await expect(page.getByLabel('情侣口令', { exact: true })).toBeVisible()
  await expect(page.locator('.yearbook-candidate, .yearbook-preview, .yearbook-print-frame')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('tangwz:couple-token'))).toBeNull()

  await page.getByLabel('情侣口令', { exact: true }).fill(TOKEN)
  await page.getByRole('button', { name: '解锁', exact: true }).click()
  await expect(page.getByLabel('年份', { exact: true })).toBeVisible()
  await expect(page.locator('.yearbook-candidate, .yearbook-preview')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '读取三册目录', exact: true })).toBeEnabled()
  expect(api.unexpected).toEqual([])
  expect(api.remoteRequests).toEqual([])
})
