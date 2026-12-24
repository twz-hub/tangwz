import { test, expect, type Locator, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import sharp from 'sharp'
import type { JournalEntry, JournalInput } from '../../src/lib/nest-journal'

// Preserve DOM/action/network traces and explicit screenshots without encoding
// a software-rendered WebGL screencast throughout every bookshelf interaction.
test.use({ trace: { mode: 'retain-on-failure', screenshots: false } })

const TOKEN = 'journal-ui-test-token'
const timestamp = Date.UTC(2026, 10, 19, 4)
const sampleEntry = (overrides: Partial<JournalEntry> = {}): JournalEntry => ({
  id: 1, book: 'diary', title: '一页旧日记', entry_date: '2026-11-18', mood: 'calm',
  content: '昨天一起散步，路过一棵很好看的树。', photos: [], author: 'tangwz',
  created_at: timestamp, updated_at: timestamp, version: 1, ...overrides,
})

async function journalApi(page: Page, initial: JournalEntry[] = []) {
  const entries = new Map(initial.map((entry) => [entry.id, structuredClone(entry)]))
  const requests: Array<{ method: string; path: string; body: Record<string, unknown> | null }> = []
  const state = { conflict: false, offline: false, unauthorizedSaves: false, rejectedLogins: 0 }
  await page.route('**/api/couple/check', async (route) => {
    const valid = route.request().headers().authorization === `Bearer ${TOKEN}`
    if (!valid) state.rejectedLogins++
    await route.fulfill({ status: valid ? 200 : 401, json: valid ? { author: 'tangwz' } : { error: '口令或令牌无效' } })
  })
  await page.route('**/api/nest/journal**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const method = request.method()
    const body = request.postData() ? request.postDataJSON() as Record<string, unknown> : null
    requests.push({ method, path: url.pathname + url.search, body })
    if (request.headers().authorization !== `Bearer ${TOKEN}`) {
      await route.fulfill({ status: 401, json: { error: '口令或令牌无效' } })
      return
    }
    if (state.unauthorizedSaves && ['POST', 'PUT'].includes(method)) {
      await route.fulfill({ status: 401, json: { error: '口令或令牌无效' } })
      return
    }
    if (state.offline) {
      await route.fulfill({ status: 503, json: { error: '书架暂时连接不上' } })
      return
    }
    const id = Number(url.pathname.split('/').at(-1))
    if (method === 'GET' && !id) {
      const offset = Number(url.searchParams.get('offset') ?? 0)
      const matching = [...entries.values()]
        .filter((entry) => entry.book === url.searchParams.get('book'))
        .sort((a, b) => b.entry_date.localeCompare(a.entry_date) || b.id - a.id)
      const summaries = matching.slice(offset, offset + 20)
        .map(({ content, photos, ...entry }) => ({ ...entry, excerpt: content.slice(0, 100), photo_count: photos.length }))
      await route.fulfill({ json: { entries: summaries, hasMore: offset + summaries.length < matching.length, author: 'tangwz' } })
    } else if (method === 'GET') {
      const entry = entries.get(id)
      await route.fulfill({ status: entry ? 200 : 404, json: entry ? { entry } : { error: '这一页不存在' } })
    } else if (method === 'POST') {
      const nextId = Math.max(0, ...entries.keys()) + 1
      const entry = sampleEntry({ ...(body as unknown as JournalInput), id: nextId, version: 1 })
      entries.set(nextId, entry)
      await route.fulfill({ status: 201, json: { entry } })
    } else if (method === 'PUT' || method === 'DELETE') {
      const current = entries.get(id)
      if (!current) await route.fulfill({ status: 404, json: { error: '这一页不存在' } })
      else if (state.conflict || body?.version !== current.version) {
        await route.fulfill({ status: 409, json: { error: '这一页已在别处更新，请保留草稿后重新打开' } })
      } else if (current.author !== 'tangwz') {
        await route.fulfill({ status: 403, json: { error: '只能修改自己的记录' } })
      } else if (method === 'DELETE') {
        entries.delete(id)
        await route.fulfill({ json: { ok: true } })
      } else {
        const entry = { ...current, ...(body as unknown as JournalInput), version: current.version + 1 }
        entries.set(id, entry)
        await route.fulfill({ json: { entry } })
      }
    } else await route.fulfill({ status: 405, json: { error: 'method not allowed' } })
  })
  return { entries, requests, state }
}

async function openBookshelf(page: Page, fromProfile = false) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(fromProfile ? '/tangwz' : '/nest')
  if (fromProfile) {
    await expect(page.locator('[data-route-path]')).toHaveAttribute('data-route-path', '/tangwz')
    await page.locator('a[href="/nest"]').first().click()
    await page.waitForURL('**/nest')
  }
  await expect(page.getByRole('button', { name: '打开书架', exact: true })).toBeEnabled({ timeout: 40_000 })
  await page.getByRole('button', { name: '打开书架', exact: true }).click()
  return page.getByRole('dialog', { name: '我们的书架', exact: true })
}

async function unlock(page: Page, fromProfile = false) {
  const dialog = await openBookshelf(page, fromProfile)
  await dialog.getByLabel('情侣口令', { exact: true }).fill(TOKEN)
  await dialog.getByRole('button', { name: '解锁书架', exact: true }).click()
  await openBook(dialog)
  await expect(dialog.getByRole('button', { name: '写一页', exact: true }).first()).toBeVisible()
  return dialog
}

async function openBook(dialog: Locator) {
  await dialog.getByRole('button', { name: '翻开书本', exact: true }).click()
  await expect(dialog.getByRole('button', { name: '目录', exact: true })).toBeVisible()
}

async function switchBook(dialog: Locator, id: 'diary' | 'daily' | 'album') {
  await dialog.getByRole('button', { name: '换一本', exact: true }).click()
  await dialog.locator(`[data-shelf-book="${id}"]`).click()
  await openBook(dialog)
}

async function showDirectory(dialog: Locator) {
  const back = dialog.getByRole('button', { name: '目录', exact: true })
  if (await back.isVisible()) await back.click()
}

async function readingContent(dialog: Locator) {
  return (await dialog.locator('.reading-content:visible').allTextContents()).join('')
}

async function expectReadingContent(dialog: Locator, text: string) {
  await expect.poll(() => readingContent(dialog)).toContain(text)
}

async function revealPhoto(dialog: Locator, index = 1) {
  const photo = dialog.getByRole('button', { name: `查看照片 ${index}`, exact: true })
  const position = dialog.locator('.reader-position')
  await expect(position).toHaveText(/共 [1-9]\d* 页/)
  for (let turn = 0; turn < 80; turn++) {
    if (await photo.isVisible()) return photo
    const previous = await position.textContent()
    await dialog.getByRole('button', { name: '下一页', exact: true }).click()
    await expect(position).not.toHaveText(previous!)
  }
  throw new Error(`Photo ${index} was not reachable within 80 page turns`)
}

test.describe('Nest private bookshelf', () => {
  test.setTimeout(100_000)

  test('writes, edits and keeps a captioned photo in the selected book', async ({ page }) => {
    const api = await journalApi(page)
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    const dialog = await unlock(page)
    await dialog.getByRole('button', { name: '写一页', exact: true }).first().click()
    await dialog.getByLabel('标题', { exact: true }).fill('下雨天的晚饭')
    await dialog.getByLabel('日期', { exact: true }).fill('2026-11-19')
    await dialog.getByLabel('心情', { exact: true }).selectOption('happy')
    await dialog.getByLabel('正文', { exact: true }).fill('一起煮了面，窗外一直在下雨。')
    const photo = await sharp({ create: { width: 80, height: 60, channels: 3, background: '#849b93' } }).png().toBuffer()
    await dialog.getByLabel('夹入照片', { exact: true }).setInputFiles({ name: 'dinner.png', mimeType: 'image/png', buffer: photo })
    await dialog.getByLabel('照片 1 注释', { exact: true }).fill('热腾腾的晚饭')
    await dialog.getByRole('button', { name: '保存这一页', exact: true }).click()
    await expect(dialog.getByRole('button', { name: '编辑这一页', exact: true })).toBeVisible()
    const created = api.requests.find(({ method }) => method === 'POST')?.body
    expect(created).toMatchObject({ book: 'diary', title: '下雨天的晚饭', entry_date: '2026-11-19', mood: 'happy' })
    expect(created?.photos).toEqual([expect.objectContaining({ caption: '热腾腾的晚饭', dataUrl: expect.stringMatching(/^data:image\/jpeg;base64,/) })])
    await dialog.getByRole('button', { name: '编辑这一页', exact: true }).click()
    await expect(dialog.getByLabel('标题', { exact: true })).toBeFocused()
    await dialog.getByLabel('正文', { exact: true }).fill('一起煮了面，窗外一直在下雨。后来雨停了。')
    await dialog.getByRole('button', { name: '保存这一页', exact: true }).click()
    await expect(dialog.getByRole('button', { name: '编辑这一页', exact: true })).toBeVisible()
    expect(api.entries.get(1)?.version).toBe(2)
    expect(api.entries.get(1)?.content).toContain('后来雨停了。')
    await switchBook(dialog, 'album')
    await dialog.getByRole('button', { name: '写一页', exact: true }).first().click()
    await dialog.getByLabel('标题', { exact: true }).fill('周末的照片')
    await dialog.getByLabel('正文', { exact: true }).fill('留在照片夹的一小段回忆。')
    await dialog.getByRole('button', { name: '保存这一页', exact: true }).click()
    await expect(dialog.getByRole('button', { name: '编辑这一页', exact: true })).toBeVisible()
    expect([...api.entries.values()].map(({ book }) => book)).toEqual(['diary', 'album'])
    await dialog.getByRole('button', { name: '删除这一页', exact: true }).click()
    await dialog.getByRole('button', { name: '确认删除', exact: true }).click()
    await expect.poll(() => api.entries.size).toBe(1)
    await switchBook(dialog, 'diary')
    await dialog.getByRole('button', { name: /下雨天的晚饭/ }).click()
    await expectReadingContent(dialog, '后来雨停了。')
    await expect(await revealPhoto(dialog)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    expect(errors).toEqual([])
  })

  test('leaves composing keys to the input method and keeps normal save and close shortcuts', async ({ page }) => {
    const api = await journalApi(page, [sampleEntry()])
    const dialog = await unlock(page)
    await dialog.getByRole('button', { name: /一页旧日记/ }).click()
    await dialog.getByRole('button', { name: '编辑这一页', exact: true }).click()
    const content = dialog.getByLabel('正文', { exact: true })
    const draft = '中文组词期间不要合书或保存。'
    await content.fill(draft)
    const composingKeys: Pick<KeyboardEventInit, 'key' | 'isComposing' | 'keyCode' | 'ctrlKey' | 'metaKey' | 'shiftKey'>[] = [
      { key: 'Escape', isComposing: true },
      { key: 'Escape', keyCode: 229 },
      { key: 's', ctrlKey: true, isComposing: true },
      { key: 's', ctrlKey: true, keyCode: 229 },
      { key: 's', metaKey: true, isComposing: true },
      { key: 'Tab', shiftKey: true, isComposing: true },
    ]
    for (const init of composingKeys) {
      const defaultPrevented = await content.evaluate(async (element, init) => {
        const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true })
        element.dispatchEvent(event)
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
        return event.defaultPrevented
      }, init)
      expect(defaultPrevented).toBe(false)
      await expect(content).toBeFocused()
      await expect(content).toHaveValue(draft)
      expect(api.requests.filter(({ method }) => method === 'POST' || method === 'PUT')).toHaveLength(0)
    }
    await page.keyboard.press('ControlOrMeta+s')
    await expect(dialog.getByRole('button', { name: '编辑这一页', exact: true })).toBeVisible()
    expect(api.entries.get(1)).toMatchObject({ content: draft, version: 2 })
    await expect(dialog.getByRole('button', { name: '合上书架', exact: true })).toBeEnabled()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(page.getByRole('button', { name: '打开书架', exact: true })).toBeFocused()
  })

  test('keeps a recoverable draft when a concurrent edit is rejected', async ({ page }) => {
    const api = await journalApi(page, [sampleEntry()])
    const dialog = await unlock(page)
    await dialog.getByRole('button', { name: /一页旧日记/ }).click()
    await dialog.getByRole('button', { name: '编辑这一页', exact: true }).click()
    await dialog.getByLabel('正文', { exact: true }).fill('这段内容还没同步，不可以消失。')
    api.state.conflict = true
    await dialog.getByRole('button', { name: '保存这一页', exact: true }).click()
    await expect(dialog.getByText(/这一页已在另一处修改，未覆盖云端/)).toBeVisible()
    await expect(dialog.getByLabel('正文', { exact: true })).toHaveValue('这段内容还没同步，不可以消失。')
    expect(api.entries.get(1)?.version).toBe(1)
    await dialog.getByRole('button', { name: '合上书架', exact: true }).click()
    await expect(dialog).toBeHidden()
    const raw = await page.evaluate(() => localStorage.getItem('tangwz:nest-journal-draft:tangwz:diary:1'))
    expect(raw).toContain('这段内容还没同步，不可以消失。')
    await page.getByRole('button', { name: '打开书架', exact: true }).click()
    await openBook(dialog)
    await dialog.getByRole('button', { name: /一页旧日记/ }).click()
    await dialog.getByRole('button', { name: '继续草稿', exact: true }).click()
    await expect(dialog.getByLabel('正文', { exact: true })).toHaveValue('这段内容还没同步，不可以消失。')
  })

  test('protects the book, recovers from an unavailable list, and traps modal focus', async ({ page }) => {
    const api = await journalApi(page, [sampleEntry({ author: 'lixq' })])
    const dialog = await openBookshelf(page)
    await dialog.getByLabel('情侣口令', { exact: true }).fill('wrong-ui-test-token')
    await dialog.getByRole('button', { name: '解锁书架', exact: true }).click()
    await expect(dialog.getByRole('button', { name: '解锁书架', exact: true })).toBeEnabled()
    expect(api.state.rejectedLogins).toBe(1)
    expect(api.requests).toHaveLength(0)
    api.state.offline = true
    await dialog.getByLabel('情侣口令', { exact: true }).fill(TOKEN)
    await dialog.getByRole('button', { name: '解锁书架', exact: true }).click()
    await openBook(dialog)
    await expect(dialog.getByText('书架暂时连接不上', { exact: true })).toBeVisible()
    api.state.offline = false
    await dialog.getByRole('button', { name: '重新取回目录', exact: true }).click()
    await dialog.getByRole('button', { name: /一页旧日记/ }).click()
    await expectReadingContent(dialog, '昨天一起散步，路过一棵很好看的树。')
    await expect(dialog.getByRole('button', { name: '编辑这一页', exact: true })).toHaveCount(0)
    await dialog.getByRole('button', { name: '换一本', exact: true }).click()
    for (const tab of await dialog.locator('.shelf-picker button').all()) {
      await expect(tab).toBeEnabled()
      await expect(tab).toHaveCSS('opacity', '1')
    }
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    const violations = (await new AxeBuilder({ page }).include('[role="dialog"]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations
    const tabStyles = await dialog.locator('nav > button').evaluateAll((buttons) => buttons.map((button) => {
      const style = getComputedStyle(button)
      return { text: button.textContent, disabled: (button as HTMLButtonElement).disabled, color: style.color, background: style.backgroundColor, opacity: style.opacity }
    }))
    expect(violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(({ target, any, all, none, failureSummary }) => ({ target, any, all, none, failureSummary })) })), JSON.stringify(tabStyles)).toEqual([])
    await dialog.getByRole('button', { name: '换一本', exact: true }).click()
    await dialog.getByRole('button', { name: '锁上书架', exact: true }).focus()
    await page.keyboard.press('Shift+Tab')
    expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true)
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(page.getByRole('button', { name: '打开书架', exact: true })).toBeFocused()
  })

  test('keeps unsaved text across expired authentication when draft storage is full', async ({ page }) => {
    const api = await journalApi(page, [sampleEntry()])
    const dialog = await unlock(page, true)
    await dialog.getByRole('button', { name: /一页旧日记/ }).click()
    await dialog.getByRole('button', { name: '编辑这一页', exact: true }).click()
    await page.evaluate(() => {
      localStorage.setItem('journal-test-keep-existing', 'untouched')
      Storage.prototype.setItem = function () { throw new DOMException('Test quota full', 'QuotaExceededError') }
    })
    await dialog.getByLabel('正文', { exact: true }).fill('即使本机空间满了，重新解锁后也要保留这一段。')
    api.state.unauthorizedSaves = true
    await dialog.getByRole('button', { name: '保存这一页', exact: true }).click()
    await expect(dialog.getByLabel('情侣口令', { exact: true })).toBeVisible()
    api.state.unauthorizedSaves = false
    await dialog.getByLabel('情侣口令', { exact: true }).fill(TOKEN)
    await dialog.getByRole('button', { name: '解锁书架', exact: true }).click()
    await expect(dialog.getByLabel('正文', { exact: true })).toHaveValue('即使本机空间满了，重新解锁后也要保留这一段。')
    expect(await page.evaluate(() => localStorage.getItem('journal-test-keep-existing'))).toBe('untouched')
    expect(api.entries.get(1)?.content).toBe('昨天一起散步，路过一棵很好看的树。')
    await page.goBack()
    await expect(dialog.getByText('本机草稿未能保存。直接合上会丢失这次修改。', { exact: true })).toBeVisible()
    await expect(page).toHaveURL(/\/nest$/)
    await expect(dialog.getByLabel('正文', { exact: true })).toHaveValue('即使本机空间满了，重新解锁后也要保留这一段。')
    await dialog.getByRole('button', { name: '继续写', exact: true }).click()
    await dialog.getByRole('button', { name: '保存这一页', exact: true }).click()
    await expectReadingContent(dialog, '即使本机空间满了，重新解锁后也要保留这一段。')
    await expect(dialog.getByRole('button', { name: '编辑这一页', exact: true })).toBeEnabled()
    expect(api.entries.get(1)?.version).toBe(2)
    await page.goBack()
    await page.waitForURL('**/tangwz')
    await expect(dialog).toBeHidden()
  })

  test('can lock during reauthentication and unlock again without losing the draft', async ({ page }) => {
    const api = await journalApi(page, [sampleEntry()])
    const dialog = await unlock(page)
    await dialog.getByRole('button', { name: /一页旧日记/ }).click()
    await dialog.getByRole('button', { name: '编辑这一页', exact: true }).click()
    await dialog.getByLabel('正文', { exact: true }).fill('重新解锁时锁上书架，也要保留这一份草稿。')
    api.state.unauthorizedSaves = true
    await dialog.getByRole('button', { name: '保存这一页', exact: true }).click()
    await expect(dialog.getByLabel('情侣口令', { exact: true })).toBeVisible()

    let releaseLogin!: () => void
    const heldLogin = new Promise<void>((resolve) => { releaseLogin = resolve })
    await page.route('**/api/couple/check', async (route) => {
      await heldLogin
      await route.fulfill({ json: { author: 'tangwz' } })
    }, { times: 1 })
    try {
      const requested = page.waitForRequest('**/api/couple/check')
      await dialog.getByLabel('情侣口令', { exact: true }).fill(TOKEN)
      await dialog.getByRole('button', { name: '解锁书架', exact: true }).click()
      await requested
      await expect(dialog.getByRole('button', { name: '正在解锁…', exact: true })).toBeDisabled()
      await dialog.getByRole('button', { name: '锁上书架', exact: true }).click()
      await expect(dialog.getByRole('button', { name: '解锁书架', exact: true })).toBeEnabled()

      const staleResponse = page.waitForResponse('**/api/couple/check')
      releaseLogin()
      await (await staleResponse).finished()
      await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      await expect(dialog.getByLabel('情侣口令', { exact: true })).toBeVisible()
      expect(await page.evaluate(() => localStorage.getItem('tangwz:couple-token'))).toBeNull()

      await dialog.getByLabel('情侣口令', { exact: true }).fill(TOKEN)
      await dialog.getByRole('button', { name: '解锁书架', exact: true }).click()
      await openBook(dialog)
      await dialog.getByRole('button', { name: /一页旧日记/ }).click()
      await dialog.getByRole('button', { name: '继续草稿', exact: true }).click()
      await expect(dialog.getByLabel('正文', { exact: true })).toHaveValue('重新解锁时锁上书架，也要保留这一份草稿。')
      expect(api.entries.get(1)?.content).toBe('昨天一起散步，路过一棵很好看的树。')
    } finally { releaseLogin() }
  })

  test('releases nested photo modal locks when navigating back within the SPA', async ({ page }) => {
    const photo = await sharp({ create: { width: 80, height: 60, channels: 3, background: '#849b93' } }).jpeg().toBuffer()
    await journalApi(page, [sampleEntry({ photos: [{ id: 'qa-photo', dataUrl: `data:image/jpeg;base64,${photo.toString('base64')}`, caption: '一张一起拍的照片' }] })])
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/tangwz')
    await expect(page.locator('[data-route-path]')).toHaveAttribute('data-route-path', '/tangwz')
    await page.evaluate(() => { (window as any).__journalSameDocument = 'journal-spa-navigation' })
    await page.locator('a[href="/nest"]').first().click()
    await page.waitForURL('**/nest')
    await expect(page.getByRole('button', { name: '打开书架', exact: true })).toBeEnabled({ timeout: 40_000 })
    await page.getByRole('button', { name: '打开书架', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '我们的书架', exact: true })
    await dialog.getByLabel('情侣口令', { exact: true }).fill(TOKEN)
    await dialog.getByRole('button', { name: '解锁书架', exact: true }).click()
    await openBook(dialog)
    await dialog.getByRole('button', { name: /一页旧日记/ }).click()
    await (await revealPhoto(dialog)).click()
    await expect(page.getByRole('dialog', { name: '图片查看器', exact: true })).toBeVisible()
    expect(await page.locator('#app').evaluate((element) => (element as HTMLElement).inert)).toBe(true)
    await page.goBack()
    await page.waitForURL('**/tangwz')
    await expect(page.locator('[data-route-path]')).toHaveAttribute('data-route-path', '/tangwz')
    await expect(page.getByRole('dialog', { name: '图片查看器', exact: true })).toBeHidden()
    await expect(dialog).toBeHidden()
    expect(await page.evaluate(() => (window as any).__journalSameDocument)).toBe('journal-spa-navigation')
    expect(await page.locator('#app').evaluate((element) => (element as HTMLElement).inert)).toBe(false)
    expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden')
    await page.getByRole('link', { name: '回到共同主页', exact: true }).click()
    await page.waitForURL(/\/$/)
  })

  test('preserves the new-page draft when writing again or reopening the book', async ({ page }) => {
    await journalApi(page, [sampleEntry()])
    const dialog = await unlock(page)
    await dialog.getByRole('button', { name: '写一页', exact: true }).first().click()
    await dialog.getByLabel('标题', { exact: true }).fill('还没写完的新一页')
    await dialog.getByLabel('正文', { exact: true }).fill('这是新稿 A，不可以被另一页覆盖。')
    await showDirectory(dialog)
    await dialog.getByRole('button', { name: '写一页', exact: true }).first().click()
    await expect(dialog.getByLabel('正文', { exact: true })).toHaveValue('这是新稿 A，不可以被另一页覆盖。')
    await expect(dialog.getByLabel('标题', { exact: true })).toBeFocused()
    await dialog.getByRole('button', { name: '合上书架', exact: true }).click()
    await page.getByRole('button', { name: '打开书架', exact: true }).click()
    await openBook(dialog)
    await dialog.getByRole('button', { name: '写一页', exact: true }).first().click()
    await expect(dialog.getByLabel('正文', { exact: true })).toHaveValue('这是新稿 A，不可以被另一页覆盖。')
  })

  test('preserves the occupied new-page draft when restoring a conflict', async ({ page }) => {
    const api = await journalApi(page, [sampleEntry()])
    const dialog = await unlock(page)
    await dialog.getByRole('button', { name: '写一页', exact: true }).first().click()
    await dialog.getByLabel('标题', { exact: true }).fill('还没写完的新一页')
    await dialog.getByLabel('正文', { exact: true }).fill('这是新稿 A，不可以被另一页覆盖。')
    await showDirectory(dialog)
    await dialog.getByRole('button', { name: /一页旧日记/ }).click()
    await dialog.getByRole('button', { name: '编辑这一页', exact: true }).click()
    await dialog.getByLabel('正文', { exact: true }).fill('这是旧页的冲突稿 B，也要保留。')
    api.state.conflict = true
    await dialog.getByRole('button', { name: '保存这一页', exact: true }).click()
    await expect(dialog.getByText(/这一页已在另一处修改，未覆盖云端/)).toBeVisible()
    api.entries.set(1, sampleEntry({ version: 2, content: '另一处已经更新的云端内容。' }))
    await dialog.getByRole('button', { name: '合上书架', exact: true }).click()
    await page.getByRole('button', { name: '打开书架', exact: true }).click()
    await openBook(dialog)
    await dialog.getByRole('button', { name: /一页旧日记/ }).click()
    await dialog.getByRole('button', { name: '继续草稿', exact: true }).click()
    await expect(dialog.getByText('还有一份未保存的新页，请先点“写一页”继续并保存，再恢复这份草稿。', { exact: true })).toBeVisible()
    expect(await page.evaluate(() => localStorage.getItem('tangwz:nest-journal-draft:tangwz:diary:new'))).toContain('这是新稿 A，不可以被另一页覆盖。')
    expect(await page.evaluate(() => localStorage.getItem('tangwz:nest-journal-draft:tangwz:diary:1'))).toContain('这是旧页的冲突稿 B，也要保留。')
    await showDirectory(dialog)
    await dialog.getByRole('button', { name: '写一页', exact: true }).first().click()
    await expect(dialog.getByLabel('正文', { exact: true })).toHaveValue('这是新稿 A，不可以被另一页覆盖。')
    await dialog.getByRole('button', { name: '保存这一页', exact: true }).click()
    await expect(dialog.getByRole('button', { name: '编辑这一页', exact: true })).toBeEnabled()
    await showDirectory(dialog)
    await dialog.getByRole('button', { name: /一页旧日记/ }).click()
    await dialog.getByRole('button', { name: '继续草稿', exact: true }).click()
    await expect(dialog.getByLabel('正文', { exact: true })).toHaveValue('这是旧页的冲突稿 B，也要保留。')
    expect(api.entries.get(1)?.content).toBe('另一处已经更新的云端内容。')
    expect(await page.evaluate(() => localStorage.getItem('tangwz:nest-journal-draft:tangwz:diary:1'))).toBeNull()
  })

  test('rebuilds the paginated directory after saving a backdated page', async ({ page }) => {
    const initial = Array.from({ length: 45 }, (_, index) => sampleEntry({
      id: index + 1, title: `目录第${index + 1}页`,
      entry_date: new Date(Date.UTC(2026, 9, index + 1)).toISOString().slice(0, 10),
    }))
    const api = await journalApi(page, initial)
    const dialog = await unlock(page)
    await dialog.getByRole('button', { name: '写一页', exact: true }).first().click()
    await dialog.getByLabel('标题', { exact: true }).fill('旧日补记')
    await dialog.getByLabel('日期', { exact: true }).fill('2020-01-01')
    await dialog.getByLabel('正文', { exact: true }).fill('今天补记很久以前的一天。')
    await dialog.getByRole('button', { name: '保存这一页', exact: true }).click()
    await expect(dialog.getByRole('button', { name: '编辑这一页', exact: true })).toBeEnabled()
    await expectReadingContent(dialog, '今天补记很久以前的一天。')
    const directoryRequests = api.requests.filter(({ method, path }) => method === 'GET' && path.startsWith('/api/nest/journal?'))
    expect(directoryRequests).toHaveLength(2)
    expect(directoryRequests[1]?.path).toContain('offset=0')
    await showDirectory(dialog)
    const titles: string[] = []
    const directoryPosition = dialog.locator('.contents-footer .leaf-number')
    const next = dialog.getByRole('button', { name: /^(下一页目录|更早的书页)$/ })
    for (let turn = 0; turn < 50; turn++) {
      titles.push(...await dialog.locator('.entry-list strong').allTextContents())
      if (await next.isDisabled()) break
      const previous = await directoryPosition.textContent()
      await next.click()
      await expect(directoryPosition).not.toHaveText(previous!)
    }
    await expect(next).toBeDisabled()
    expect(titles).toEqual([...initial].reverse().map(({ title }) => title).concat('旧日补记'))
    expect(new Set(titles).size).toBe(46)
    expect(api.requests.filter(({ method, path }) => method === 'GET' && path.startsWith('/api/nest/journal?'))
      .map(({ path }) => new URL(path, 'http://journal.test').searchParams.get('offset'))).toEqual(['0', '0', '20', '40'])
    await expect(dialog.getByRole('button', { name: '更早的书页', exact: true })).toHaveCount(0)
    await dialog.getByRole('button', { name: '写一页', exact: true }).click()
    await dialog.getByLabel('标题', { exact: true }).fill('在目录末尾写下的新页')
    await dialog.getByLabel('日期', { exact: true }).fill('2026-11-19')
    await dialog.getByLabel('正文', { exact: true }).fill('保存之后，目录应当回到可阅读的第一页。')
    await dialog.getByRole('button', { name: '保存这一页', exact: true }).click()
    await expect(dialog.getByRole('button', { name: '编辑这一页', exact: true })).toBeEnabled()
    await showDirectory(dialog)
    await expect(directoryPosition).toHaveText('目录 · 1')
    await expect(dialog.getByRole('button', { name: /在目录末尾写下的新页/ })).toBeVisible()
    await expect(dialog.getByRole('button', { name: '上一页目录', exact: true })).toBeDisabled()
  })

  test('opens a real cover and switches books through their own contents', async ({ page }) => {
    await journalApi(page, [sampleEntry(), sampleEntry({
      id: 2, book: 'daily', title: '今天一起买了花', content: '把花放在窗边，是平常的一天。',
    })])
    const dialog = await openBookshelf(page)
    await dialog.getByLabel('情侣口令', { exact: true }).fill(TOKEN)
    await dialog.getByRole('button', { name: '解锁书架', exact: true }).click()
    await expect(dialog.getByRole('button', { name: '翻开书本', exact: true })).toBeEnabled()
    await expect(dialog.locator('.book-cover')).toBeVisible()
    await expect(dialog.getByRole('button', { name: '目录', exact: true })).toHaveCount(0)
    await expect(dialog.getByRole('button', { name: '写一页', exact: true })).toHaveCount(0)
    await expect(dialog.locator('.entry-list')).toHaveCount(0)
    await expect(dialog.locator('.shelf-picker')).toHaveCount(0)
    await openBook(dialog)
    await expect(dialog.getByRole('region', { name: '书页目录', exact: true })).toBeVisible()
    await expect(dialog.getByRole('button', { name: /一页旧日记/ })).toBeVisible()
    await dialog.getByRole('button', { name: '换一本', exact: true }).click()
    await expect(dialog.getByRole('navigation', { name: '书本', exact: true }).locator('[data-shelf-book]')).toHaveCount(16)
    await dialog.locator('[data-shelf-book="daily"]').click()
    await expect(dialog.locator('.book-cover h3')).toHaveText('日常碎片')
    await expect(dialog.getByRole('button', { name: '目录', exact: true })).toHaveCount(0)
    await expect(dialog.locator('.entry-list')).toHaveCount(0)
    await openBook(dialog)
    await expect(dialog.getByRole('button', { name: /一页旧日记/ })).toHaveCount(0)
    await dialog.getByRole('button', { name: /今天一起买了花/ }).click()
    await expectReadingContent(dialog, '把花放在窗边，是平常的一天。')
    await showDirectory(dialog)
    await expect(dialog.getByRole('region', { name: '书页目录', exact: true })).toBeVisible()
    await expect(dialog.locator('.book-reader')).toHaveCount(0)
    await dialog.getByRole('button', { name: '回到封面', exact: true }).click()
    await expect(dialog.locator('.book-cover h3')).toHaveText('日常碎片')
    await expect(dialog.getByRole('button', { name: '翻开书本', exact: true })).toBeVisible()
  })

  test('reads distinct original books without authentication and resumes the saved chapter', async ({ page }) => {
    const api = await journalApi(page)
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    const privateBook = await openBookshelf(page)
    await expect(privateBook.getByLabel('情侣口令', { exact: true })).toBeVisible()
    await privateBook.getByRole('button', { name: '换一本', exact: true }).click()
    await expect(privateBook.locator('[data-shelf-book]')).toHaveCount(16)
    await privateBook.locator('[data-shelf-book="spring-notes"]').click()

    const spring = page.getByRole('dialog', { name: '阅读《春日来信》', exact: true })
    await expect(spring.locator('.book-cover h3')).toHaveText('春日来信')
    await expect(spring.getByLabel('情侣口令', { exact: true })).toHaveCount(0)
    expect(api.requests).toHaveLength(0)
    await openBook(spring)
    await expect(spring.getByRole('region', { name: '书页目录', exact: true })).toBeVisible()
    await spring.locator('[data-reading-chapter="spring-door"]').click()
    await expectReadingContent(spring, '昨夜合上窗时，枝条还是灰的。')
    await expect(spring.locator('.reader-position')).toHaveText(/共 [1-9]\d* 页/)
    await expect(spring.getByRole('button', { name: '编辑这一页', exact: true })).toHaveCount(0)

    const readingPosition = async () => `${await spring.locator('.toolbar-author').textContent()}|${await spring.locator('.reader-position').textContent()}`
    for (let turn = 0; turn < 30; turn++) {
      if ((await spring.locator('.toolbar-author').textContent())?.includes('2 / 3')) break
      const before = await readingPosition()
      await spring.getByRole('button', { name: '下一页', exact: true }).click()
      await expect.poll(readingPosition).not.toBe(before)
    }
    await expect(spring.locator('.toolbar-author')).toContainText('2 / 3')
    await expectReadingContent(spring, '午后的公园里，长椅一半被太阳晒暖')
    const savedPosition = await spring.locator('.reader-position').textContent()
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('tangwz:nest-reading:spring-notes') ?? 'null'))).toMatchObject({
      chapter: 'spring-bench', page: expect.any(Number),
    })
    await spring.getByRole('button', { name: '合上书架', exact: true }).click()
    await expect(spring).toBeHidden()
    expect(await page.evaluate(() => ({ inert: document.getElementById('app')!.inert, overflow: document.body.style.overflow }))).toEqual({ inert: false, overflow: '' })
    await expect(page.getByRole('button', { name: '打开书架', exact: true })).toBeFocused()

    await page.getByRole('button', { name: '打开书架', exact: true }).click()
    await expect(spring.locator('.book-cover h3')).toHaveText('春日来信')
    await spring.getByRole('button', { name: '接着读', exact: true }).click()
    await expect(spring.locator('.toolbar-author')).toContainText('2 / 3')
    await expect(spring.locator('.reader-position')).toHaveText(savedPosition!)
    await expectReadingContent(spring, '午后的公园里，长椅一半被太阳晒暖')
    await spring.getByRole('button', { name: '换一本', exact: true }).click()
    await spring.locator('[data-shelf-book="summer-tide"]').click()

    const summer = page.getByRole('dialog', { name: '阅读《夏夜潮汐》', exact: true })
    await expect(summer.locator('.book-cover h3')).toHaveText('夏夜潮汐')
    await openBook(summer)
    await summer.locator('[data-reading-chapter="summer-seawall"]').click()
    await expectReadingContent(summer, '傍晚的海堤上，有人铺开报纸')
    expect(await readingContent(summer)).not.toContain('午后的公园')
    await summer.getByRole('button', { name: '换一本', exact: true }).click()
    await summer.locator('[data-shelf-book="diary"]').click()
    await expect(privateBook.getByLabel('情侣口令', { exact: true })).toBeVisible()
    await expect(privateBook.locator('.book-reader')).toHaveCount(0)
    expect(api.requests).toHaveLength(0)
    expect(api.state.rejectedLogins).toBe(0)
    await privateBook.getByRole('button', { name: '合上书架', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await page.evaluate(() => ({ inert: document.getElementById('app')!.inert, overflow: document.body.style.overflow }))).toEqual({ inert: false, overflow: '' })
    await expect(page.getByRole('button', { name: '打开书架', exact: true })).toBeFocused()
    expect(errors).toEqual([])
  })

  test('indexes recent entries by month across all books and loads older pages per book', async ({ page }) => {
    const diary = Array.from({ length: 21 }, (_, index) => sampleEntry({
      id: index + 1,
      entry_date: new Date(Date.UTC(2026, 10, 20 - index)).toISOString().slice(0, 10),
      title: `日记 ${String(index + 1).padStart(2, '0')}`,
      content: `索引测试日记 ${index + 1}`,
    }))
    const daily = [
      sampleEntry({ id: 30, book: 'daily', entry_date: '2026-10-18', title: '窗边的花', content: '给花换了一个新花瓶。' }),
      sampleEntry({ id: 31, book: 'daily', entry_date: '2026-10-04', title: '散步回家', content: '雨停后一起走回家。' }),
    ]
    const album = [sampleEntry({ id: 40, book: 'album', entry_date: '2025-11-02', title: '雨后的照片', content: '路边水洼映着路灯。' })]
    const api = await journalApi(page, [...diary, ...daily, ...album])
    const dialog = await unlock(page)
    expect(api.requests.filter(({ method, path }) => method === 'GET' && path.startsWith('/api/nest/journal?'))
      .map(({ path }) => path)).toEqual(['/api/nest/journal?book=diary&offset=0'])

    await dialog.getByRole('button', { name: '回忆索引', exact: true }).click()
    await expect(dialog.locator('.memory-entry')).toHaveCount(23)
    await expect(dialog.locator('.memory-month h4')).toHaveText(['2026年11月', '2026年10月', '2025年11月'])
    await expect(dialog.getByRole('button', { name: /日记 21/ })).toHaveCount(0)
    await expect(dialog.getByRole('button', { name: '更早', exact: true })).toHaveCount(1)

    await dialog.getByRole('button', { name: '更早', exact: true }).click()
    await expect(dialog.getByRole('button', { name: /日记 21/ })).toBeVisible()
    expect(api.requests.filter(({ method, path }) => method === 'GET' && path.startsWith('/api/nest/journal?'))
      .map(({ path }) => path)).toEqual([
      '/api/nest/journal?book=diary&offset=0',
      '/api/nest/journal?book=diary&offset=0',
      '/api/nest/journal?book=daily&offset=0',
      '/api/nest/journal?book=album&offset=0',
      '/api/nest/journal?book=diary&offset=20',
    ])

    await dialog.locator('.memory-entry').filter({ hasText: '雨后的照片' }).click()
    await expect(dialog).toHaveClass(/book-album/)
    await expectReadingContent(dialog, '路边水洼映着路灯。')
    await showDirectory(dialog)
    await expect(dialog.getByRole('region', { name: '书页目录', exact: true })).toBeVisible()
    await expect(dialog.getByRole('button', { name: /雨后的照片/ })).toBeVisible()
    await expect(dialog.getByRole('button', { name: /日记 01/ })).toHaveCount(0)
    await dialog.getByRole('button', { name: '锁上书架', exact: true }).click()
    await expect(dialog.locator('[data-memory-index]')).toHaveCount(0)
    await expect(dialog.locator('.entry-list')).toHaveCount(0)
    await expect(dialog.getByLabel('情侣口令', { exact: true })).toBeVisible()
  })

  test('paginates every character into fitted paper pages with reduced-motion turns', async ({ page }) => {
    const content = Array.from({ length: 52 }, (_, index) => (
      `第 ${String(index + 1).padStart(2, '0')} 段：${'那天我们沿着河边散步，记下风的声音和水面的光。'.repeat(4)}\n  这一段保留缩进与空白。`
    )).join('\n\n') + '\n\n最后一段：所有回忆都要留到这一页。'
    expect(content.length).toBeLessThan(12_000)
    const caption = '夹在日记里的照片，也要完整留住下面的说明。'.repeat(6)
    const photo = await sharp({ create: { width: 120, height: 90, channels: 3, background: '#849b93' } }).jpeg().toBuffer()
    await journalApi(page, [sampleEntry({ title: '一篇很长的日记', content, photos: [{ id: 'qa-long-caption', dataUrl: `data:image/jpeg;base64,${photo.toString('base64')}`, caption }] })])
    const dialog = await unlock(page)
    await dialog.getByRole('button', { name: /一篇很长的日记/ }).click()
    const reader = dialog.locator('.book-reader')
    const position = reader.locator('.reader-position')
    await expect(position).toHaveText(/共 [1-9]\d* 页/)
    await page.evaluate(async () => {
      await document.fonts.ready
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    })
    const viewport = page.viewportSize()!
    const spread = viewport.width >= 760 && viewport.height >= 540
    await expect(reader).toHaveAttribute('data-layout', spread ? 'spread' : 'single')
    await expect(reader.locator('.reader-sheet[data-page]')).toHaveCount(spread ? 2 : 1)
    const previous = reader.getByRole('button', { name: '上一页', exact: true })
    const next = reader.getByRole('button', { name: '下一页', exact: true })
    await expect(previous).toBeDisabled()
    await expect(next).toBeEnabled()
    const firstPosition = await position.textContent()
    const firstText = await readingContent(dialog)
    await next.click()
    await expect(position).not.toHaveText(firstPosition!)
    await expect(reader.locator('.reader-sheet').first()).toHaveCSS('animation-name', 'none')
    await expect(reader.locator('.reader-sheet').first()).toHaveCSS('transform', 'none')
    await previous.click()
    await expect(position).toHaveText(firstPosition!)
    expect(await readingContent(dialog)).toBe(firstText)
    const fragments: string[] = []
    const captions: string[] = []
    const pageNumbers: number[] = []
    for (let turn = 0; turn < 100; turn++) {
      fragments.push(await readingContent(dialog))
      captions.push(...await reader.locator('.reader-copy:not(.reader-measure) .reader-caption').allTextContents())
      pageNumbers.push(...await reader.locator('.reader-sheet[data-page]').evaluateAll((sheets) => sheets.map((sheet) => Number((sheet as HTMLElement).dataset.page))))
      const overflowing = await reader.locator('.reader-copy:not(.reader-measure)').evaluateAll((copies) => copies
        .filter((copy) => copy.scrollHeight > copy.clientHeight + 2 || copy.scrollWidth > copy.clientWidth + 2)
        .map((copy) => ({ height: copy.clientHeight, scrollHeight: copy.scrollHeight, width: copy.clientWidth, scrollWidth: copy.scrollWidth })))
      expect(overflowing).toEqual([])
      if (await next.isDisabled()) break
      const current = await position.textContent()
      await next.click()
      await expect(position).not.toHaveText(current!)
    }
    await expect(next).toBeDisabled()
    await expect(previous).toBeEnabled()
    expect(fragments.join('')).toBe(content)
    expect(captions.join('')).toBe(caption)
    expect(pageNumbers).toEqual(Array.from({ length: pageNumbers.length }, (_, index) => index + 1))
    expect(pageNumbers.length).toBeGreaterThan(4)
    await expect(reader.locator('.reader-measure')).toHaveAttribute('aria-hidden', 'true')
    expect(await reader.locator('.reader-measure').evaluate((element) => ({ inert: (element as HTMLElement).inert, children: element.children.length })))
      .toEqual({ inert: true, children: 0 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    await page.setViewportSize({ width: 812, height: 245 })
    await expect.poll(() => reader.locator('.reader-copy:not(.reader-measure)').first().evaluate((copy) => copy.clientHeight)).toBeGreaterThanOrEqual(42)
    await expect.poll(() => reader.locator('.reader-copy:not(.reader-measure)').first().evaluate((copy) => copy.clientHeight)).toBeLessThanOrEqual(73)
    await expect(reader).not.toHaveAttribute('data-layout-error', 'true')
    await expect(await revealPhoto(dialog)).toBeVisible()
    const shortCaptions: string[] = []
    for (let turn = 0; turn < 30; turn++) {
      shortCaptions.push(...await reader.locator('.reader-copy:not(.reader-measure) .reader-caption').allTextContents())
      const overflowing = await reader.locator('.reader-copy:not(.reader-measure)').evaluateAll((copies) => copies
        .filter((copy) => copy.scrollHeight > copy.clientHeight + 2 || copy.scrollWidth > copy.clientWidth + 2)
        .map((copy) => ({ height: copy.clientHeight, scrollHeight: copy.scrollHeight, width: copy.clientWidth, scrollWidth: copy.scrollWidth })))
      expect(overflowing).toEqual([])
      if (await next.isDisabled()) break
      const current = await position.textContent()
      await next.click()
      await expect(position).not.toHaveText(current!)
    }
    await expect(next).toBeDisabled()
    expect(shortCaptions.join('')).toBe(caption)
    await page.setViewportSize({ width: 812, height: 180 })
    await expect(reader).toHaveAttribute('data-layout-error', 'true')
    await expect(position).toHaveText('书页空间不足')
    await expect(next).toBeDisabled()
  })

  test('keeps animated keyboard turns decorative and returns to the original pages', async ({ page }) => {
    const content = Array.from({ length: 24 }, (_, index) => (
      `第 ${index + 1} 段：${'我们把沿途的小事写进日记，慢慢翻到下一页。'.repeat(3)}`
    )).join('\n\n')
    await journalApi(page, [sampleEntry({ title: '可以翻动的书页', content })])
    const dialog = await unlock(page)
    await dialog.getByRole('button', { name: /可以翻动的书页/ }).click()
    const reader = dialog.locator('.book-reader')
    const position = reader.locator('.reader-position')
    const next = reader.getByRole('button', { name: '下一页', exact: true })
    await page.evaluate(async () => {
      await document.fonts.ready
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    })
    await expect(next).toBeEnabled()
    const firstPosition = await position.textContent()
    await next.click()
    await expect(position).not.toHaveText(firstPosition!)
    const originalPosition = await position.textContent()
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await dialog.locator('.book-stage').focus()
    // Capture the short-lived leaf in one browser task, before remote assertions can outlast it.
    const observation = await reader.evaluateHandle((element) => {
      const result: { snapshot: null | { visible: boolean; ariaHidden: string | null; inert: boolean; focusables: number } } = { snapshot: null }
      const observer = new MutationObserver(() => {
        const leaf = element.querySelector<HTMLElement>('.reader-turn-layer')
        if (!leaf) return
        const bounds = leaf.getBoundingClientRect()
        const style = getComputedStyle(leaf)
        result.snapshot = {
          visible: bounds.width > 0 && bounds.height > 0 && style.visibility !== 'hidden' && style.display !== 'none',
          ariaHidden: leaf.getAttribute('aria-hidden'),
          inert: leaf.inert,
          focusables: leaf.querySelectorAll('button, input, textarea, [tabindex]').length,
        }
        observer.disconnect()
      })
      observer.observe(element, { childList: true, subtree: true })
      return { result, disconnect: () => observer.disconnect() }
    })
    try {
      await page.keyboard.press('ArrowLeft')
      await expect(position).not.toHaveText(originalPosition!)
      await expect.poll(() => observation.evaluate(({ result }) => result.snapshot)).toEqual({
        visible: true, ariaHidden: 'true', inert: true, focusables: 0,
      })
      const turningLeaf = reader.locator('.reader-turn-layer')
      await expect(turningLeaf).toHaveCount(0)
      await page.keyboard.press('ArrowRight')
      await expect(position).toHaveText(originalPosition!)
      await expect(turningLeaf).toHaveCount(0)
    } finally {
      await observation.evaluate(({ disconnect }) => disconnect())
      await observation.dispose()
    }
  })

  test('can close the bookshelf and recover the scene after WebGL context loss', async ({ page }) => {
    await journalApi(page)
    const dialog = await unlock(page)
    await dialog.getByRole('button', { name: '写一页', exact: true }).first().click()
    await dialog.getByLabel('标题', { exact: true }).fill('场景异常时保留的草稿')
    await dialog.getByLabel('正文', { exact: true }).fill('画布异常不能挡住合上书架和恢复草稿。')
    await page.locator('.nest-canvas').evaluate((canvas) => canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true })))
    await dialog.getByRole('button', { name: '合上书架', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    expect(await page.evaluate(() => ({ inert: document.getElementById('app')!.inert, overflow: document.body.style.overflow }))).toEqual({ inert: false, overflow: '' })
    await page.getByRole('button', { name: '重新加载', exact: true }).click()
    await expect(page.getByRole('button', { name: '打开书架', exact: true })).toBeEnabled({ timeout: 40_000 })
    await page.getByRole('button', { name: '打开书架', exact: true }).click()
    await openBook(dialog)
    await dialog.getByRole('button', { name: '写一页', exact: true }).first().click()
    await expect(dialog.getByLabel('正文', { exact: true })).toHaveValue('画布异常不能挡住合上书架和恢复草稿。')
  })
})
