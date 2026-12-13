import { expect, test, type Locator, type Page } from '@playwright/test'
import sharp from 'sharp'
import type { JournalAuthor, JournalEntry, JournalInput } from '../../src/lib/nest-journal'

// Explicit failure screenshots remain enabled; avoid continuous WebGL encoding.
test.use({ trace: { mode: 'retain-on-failure', screenshots: false } })

const tokens: Record<JournalAuthor, string> = { tangwz: 'fixture-answer-one', lixq: 'fixture-answer-two' }
const prompt = '今年最想一起去哪里？'
const firstDraft = '合成草稿甲：一起去西湖。'
const secondDraft = '合成草稿乙：一起去青海湖。'

async function mockApi(page: Page) {
  const entries: JournalEntry[] = []
  const calls: { method: string; path: string; author?: JournalAuthor; body?: JournalInput }[] = []
  const api = { entries, calls, failNext: 0 }
  await page.route('**/api/**', async route => {
    const request = route.request(), url = new URL(request.url())
    const author = (Object.keys(tokens) as JournalAuthor[]).find(key => request.headers().authorization === `Bearer ${tokens[key]}`)
    const path = url.pathname, method = request.method()
    const body = request.postData() ? request.postDataJSON() : undefined
    calls.push({ path, method, author, body })
    if (path === '/api/couple/check') return route.fulfill({ status: author ? 200 : 401, json: author ? { author } : { error: '口令错误' } })
    if (path === '/api/couple/profile') return route.fulfill({ json: { profile: { name1: '甲', name2: '乙' } } })
    if (!path.startsWith('/api/nest/journal')) return route.fulfill({ status: 404, json: { error: 'unknown fixture API' } })
    if (!author) return route.fulfill({ status: 401, json: { error: '请先解锁' } })
    if (method === 'POST' && path === '/api/nest/journal') {
      if (api.failNext) {
        const status = api.failNext
        api.failNext = 0
        return route.fulfill({ status, json: { error: status === 401 ? '口令已失效' : '暂时无法写入' } })
      }
      const entry: JournalEntry = { ...body, id: entries.length + 1, created_at: 1, updated_at: 1, version: 1, author }
      entries.push(entry)
      return route.fulfill({ status: 201, json: { entry } })
    }
    if (method === 'GET' && path === '/api/nest/journal') {
      const summaries = entries.filter(entry => entry.book === url.searchParams.get('book'))
        .map(({ content, photos, ...entry }) => ({ ...entry, excerpt: content.slice(0, 100), photo_count: photos.length }))
      return route.fulfill({ json: { author, entries: summaries, hasMore: false } })
    }
    if (method === 'GET') {
      const entry = entries.find(item => path === `/api/nest/journal/${item.id}`)
      if (entry) return route.fulfill({ json: { entry } })
    }
    return route.fulfill({ status: 404, json: { error: 'unknown fixture request' } })
  })
  return api
}

async function openShelf(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/nest')
  const open = page.getByRole('button', { name: '打开书架', exact: true })
  await expect(open).toBeEnabled({ timeout: 40_000 })
  await open.click()
  return page.getByRole('dialog', { name: '我们的书架', exact: true })
}

async function unlock(dialog: Locator, author: JournalAuthor) {
  await dialog.getByLabel('情侣口令').fill(tokens[author])
  await dialog.getByRole('button', { name: '解锁书架', exact: true }).click()
  const cover = dialog.getByRole('button', { name: '翻开书本', exact: true })
  // After the other author unlocks an expired session the book may already be open.
  await expect(cover.or(dialog.locator('[data-diary-questions]'))).toBeVisible()
  if (await cover.isVisible()) await cover.click()
}

async function expectFits(control: Locator) {
  await control.scrollIntoViewIfNeeded()
  await expect(control).toBeInViewport()
  const box = await control.evaluate(el => {
    const r = el.getBoundingClientRect()
    return { fits: r.left >= -1 && r.right <= document.documentElement.clientWidth + 1,
      hit: el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) }
  })
  expect(box).toEqual({ fits: true, hit: true })
}

const card = (dialog: Locator, id = 'next-trip') => dialog.locator(`[data-diary-question="${id}"]`)
const draftKey = (who: JournalAuthor, id = 'next-trip') => `tangwz:nest-answer:${who}:${id}`
const draftText = (page: Page, key: string) => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null')?.input.content ?? null, key)

test.describe('私密日记问答卡', () => {
  test.setTimeout(100_000)

  test('仅在解锁后显示；本机草稿需明确确认才分享，取消或写入失败可继续', async ({ page }) => {
    const api = await mockApi(page), dialog = await openShelf(page)
    const questions = dialog.locator('[data-diary-questions]'), confirm = dialog.locator('[data-answer-confirm]')
    const content = dialog.getByLabel('正文', { exact: true })
    const posts = () => api.calls.filter(c => c.method === 'POST' && c.path === '/api/nest/journal')
    await expect(questions).toHaveCount(0)
    await dialog.getByLabel('情侣口令').fill('fixture-invalid')
    await dialog.getByRole('button', { name: '解锁书架', exact: true }).click()
    await expect(dialog.getByRole('alert')).toContainText('口令不对')
    expect(api.calls.filter(c => c.path.startsWith('/api/nest/'))).toEqual([])
    await unlock(dialog, 'tangwz')
    await questions.click()
    await expectFits(card(dialog, 'next-year'))
    await card(dialog).click()
    await expect(content).toBeFocused()
    await expectFits(content)
    await expect(dialog.getByRole('heading', { name: prompt, exact: true })).toBeVisible()
    await content.fill(firstDraft)
    await expect.poll(() => draftText(page, draftKey('tangwz'))).toBe(firstDraft)
    const save = dialog.locator('[data-answer-save]')
    await expectFits(save)
    await save.click()
    await expect(dialog.getByRole('status').filter({ hasText: '两个人都能读到' })).toBeVisible()
    await expectFits(confirm)
    await page.keyboard.press('Escape')
    await expect(save).toBeFocused()
    await page.keyboard.press('ControlOrMeta+s')
    await expect(confirm).toBeVisible()
    await dialog.locator('[data-answer-cancel]').click()
    await expect(content).toHaveValue(firstDraft)
    expect(posts()).toEqual([])
    api.failNext = 503
    await save.click(); await confirm.click()
    await expect(dialog.getByRole('alert')).toContainText('暂时无法写入')
    await expect(content).toHaveValue(firstDraft)
    expect(await draftText(page, draftKey('tangwz'))).toBe(firstDraft)
    expect(api.entries).toHaveLength(0)
    await dialog.getByRole('button', { name: '收回问答卡' }).click()
    await expect(card(dialog)).toContainText('继续草稿')
    await card(dialog).click()
    await expect(content).toHaveValue(firstDraft)
    await save.click(); await confirm.click()
    await expect(dialog.getByRole('button', { name: '编辑这一页', exact: true })).toBeVisible()
    expect(posts()).toHaveLength(2)
    expect(api.entries).toMatchObject([{ author: 'tangwz', book: 'diary', title: prompt, content: firstDraft }])
    expect(await draftText(page, draftKey('tangwz'))).toBeNull()
    expect(api.calls.filter(c => c.method !== 'GET' && c.path !== '/api/nest/journal' && c.path !== '/api/couple/check')).toEqual([])
  })

  test('口令过期后隔离两人的未提交草稿，两人可以共读已确认的回答', async ({ page }) => {
    const api = await mockApi(page), dialog = await openShelf(page)
    const questions = dialog.locator('[data-diary-questions]'), content = dialog.getByLabel('正文', { exact: true })
    const save = dialog.locator('[data-answer-save]'), confirm = dialog.locator('[data-answer-confirm]')
    await unlock(dialog, 'tangwz')
    await questions.click(); await card(dialog).click(); await content.fill(firstDraft)
    api.failNext = 401
    await save.click(); await confirm.click()
    await expect(dialog.getByLabel('情侣口令')).toBeVisible()
    await expect(content).toHaveCount(0)
    await expect(questions).toHaveCount(0)
    expect(await draftText(page, draftKey('tangwz'))).toBe(firstDraft)
    await unlock(dialog, 'lixq')
    await questions.click()
    await expect(card(dialog)).not.toContainText('继续草稿')
    await card(dialog).click()
    await expect(content).toHaveValue('')
    await content.fill(secondDraft)
    await dialog.getByRole('button', { name: '锁上书架' }).click()
    await expect(dialog.getByLabel('情侣口令')).toBeVisible()
    expect(await draftText(page, draftKey('lixq'))).toBe(secondDraft)
    expect(api.entries).toHaveLength(0)
    await unlock(dialog, 'tangwz')
    await questions.click()
    await expect(card(dialog)).toContainText('继续草稿')
    await card(dialog).click()
    await expect(content).toHaveValue(firstDraft)
    await save.click(); await confirm.click()
    await expect(dialog.getByRole('button', { name: '编辑这一页', exact: true })).toBeVisible()
    await dialog.getByRole('button', { name: '锁上书架' }).click()
    await unlock(dialog, 'lixq')
    await dialog.getByRole('button', { name: new RegExp(prompt) }).click()
    await expect(dialog.locator('.reading-content:visible').filter({ hasText: firstDraft })).toBeVisible()
    await expect(dialog.getByRole('button', { name: '编辑这一页', exact: true })).toHaveCount(0)
    await dialog.getByRole('button', { name: '目录', exact: true }).click()
    await questions.click(); await card(dialog).click()
    await expect(content).toHaveValue(secondDraft)
    expect(api.calls.filter(c => c.body?.content === secondDraft)).toEqual([])
    expect(api.entries.map(entry => entry.author)).toEqual(['tangwz'])
  })

  test('删光一题的回答会撤销草稿，仍保留主动选过的日期、心情、照片或普通日记', async ({ page }) => {
    const api = await mockApi(page), dialog = await openShelf(page)
    const questions = dialog.locator('[data-diary-questions]'), content = dialog.getByLabel('正文', { exact: true })
    const back = dialog.getByRole('button', { name: '收回问答卡' })
    await unlock(dialog, 'tangwz')
    await dialog.getByRole('button', { name: '写一页', exact: true }).click()
    await content.fill('普通日记的草稿')
    await questions.click()

    await card(dialog, 'supper').click()
    await dialog.getByLabel('心情').selectOption('calm')
    await back.click()
    await expect(card(dialog, 'supper')).toContainText('继续草稿')

    await card(dialog, 'small-joy').click()
    const day = dialog.getByLabel('日期', { exact: true })
    await day.fill('2026-06-17')
    await back.click(); await card(dialog, 'small-joy').click()
    await expect(day).toHaveValue('2026-06-17')
    await content.fill(firstDraft)
    await content.fill('')
    await back.click()
    await expect(card(dialog, 'small-joy')).toContainText('继续草稿')

    await card(dialog).click()
    const photo = await sharp({ create: { width: 12, height: 12, channels: 3, background: '#67809b' } }).png().toBuffer()
    await dialog.getByLabel('夹入照片', { exact: true }).setInputFiles({ name: 'fixture.png', mimeType: 'image/png', buffer: photo })
    await expect(dialog.getByLabel('移除照片 1')).toBeVisible()
    await back.click(); await expect(card(dialog)).toContainText('继续草稿')
    await card(dialog).click()
    await content.fill(firstDraft)
    await dialog.getByLabel('移除照片 1').click()
    await expect.poll(() => draftText(page, draftKey('tangwz'))).toBe(firstDraft)
    await content.fill('   ')
    await back.click()
    await expect(card(dialog)).not.toContainText('继续草稿')
    expect(await draftText(page, draftKey('tangwz'))).toBeNull()
    await expect(card(dialog, 'supper')).toContainText('继续草稿')
    await expect(card(dialog, 'small-joy')).toContainText('继续草稿')
    await dialog.getByRole('button', { name: '写一页', exact: true }).click()
    await expect(content).toHaveValue('普通日记的草稿')
    expect(api.entries).toEqual([])
  })
})
