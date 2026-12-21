import { expect, test } from '@playwright/test'

test('public wishes expose completed reading through a quiet keyboard disclosure and recover in place', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  let wishReads = 0
  let releaseWishes!: () => void
  const pendingWishes = new Promise<void>(resolve => { releaseWishes = resolve })
  const writes: string[] = []
  await page.route('**/api/**', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() !== 'GET') {
      writes.push(`${request.method()} ${url.pathname}`)
      return route.fulfill({ status: 405, json: { error: 'synthetic read-only fixture' } })
    }
    if (url.pathname === '/api/site/settings') return route.fulfill({ json: { settings: null } })
    if (url.pathname === '/api/couple/profile') return route.fulfill({ json: { profile: null } })
    if (url.pathname === '/api/couple/moments') return route.fulfill({ json: { moments: [] } })
    if (url.pathname === '/api/couple/dates') return route.fulfill({ json: { dates: [] } })
    if (url.pathname === '/api/couple/wishes') {
      wishReads++
      if (wishReads === 1) return route.fulfill({ status: 503, json: { error: 'synthetic unavailable' } })
      if (wishReads === 2) await pendingWishes
      return route.fulfill({ json: { wishes: [
        { id: 1, content: '一起看海', done: false, author: 'Tangwz', created_at: 1 },
        { id: 2, content: '去山里散步', done: true, author: 'Lixq', created_at: 2 },
      ] } })
    }
    if (url.pathname === '/api/couple/moments?limit=20') return route.fulfill({ json: { moments: [] } })
    return route.fulfill({ status: 404, json: { error: 'unconfigured synthetic fixture' } })
  })
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/love')
  const section = page.getByRole('region', { name: '心愿清单' })
  const retry = section.getByRole('button', { name: '重试读取心愿' })
  await expect(retry).toBeVisible()
  await expect(section.getByRole('alert')).toContainText('心愿加载失败')
  await retry.focus()
  await retry.press('Enter')
  await expect(retry).toHaveText('正在重试读取心愿…')
  await expect(retry).toBeFocused()
  releaseWishes()
  await expect(section.getByText('一起看海', { exact: true })).toBeVisible()
  await expect(section.getByRole('status')).toBeFocused()
  await expect(section.getByRole('button', { name: /重试读取心愿/ })).toHaveCount(0)

  const completed = section.locator('.wish-completed')
  const summary = section.getByText('已实现 1 个心愿', { exact: true })
  await expect(completed).not.toHaveAttribute('open', '')
  await summary.focus()
  await expect(summary).toBeFocused()
  await expect(summary).toHaveCSS('min-height', '44px')
  const readsBeforeDisclosure = wishReads
  await page.keyboard.press('Enter')
  await expect(completed).toHaveAttribute('open', '')
  await expect(section.getByText('去山里散步', { exact: true })).toBeVisible()
  await expect(summary).toBeFocused()
  await page.keyboard.press('Space')
  await expect(completed).not.toHaveAttribute('open', '')
  await expect(summary).toBeFocused()
  expect(wishReads).toBe(readsBeforeDisclosure)
  expect(writes).toEqual([])
  await page.setViewportSize({ width: 320, height: 568 })
  await expect(page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).resolves.toBe(true)
  await expect(summary).toBeVisible()
  expect(errors).toEqual([])
})

test('saved posts persist across reader and list visits, including posts beyond the first page', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const posts = Array.from({ length: 51 }, (_, i) => ({
    slug: `qa-save-${i}`, title: `海边札记 ${i}`, summary: '写在海边的一天。',
    author: 'tangwz', tags: '散步', created_at: 1700000000000 - i, updated_at: 1700000000000 - i,
  }))
  const first = posts[0]!
  const older = posts[50]!
  const offsets: number[] = []
  await page.route(url => url.pathname === '/api/posts', route => {
    const offset = Number(new URL(route.request().url()).searchParams.get('offset') ?? 0)
    offsets.push(offset)
    return route.fulfill({ json: { posts: posts.slice(offset, offset + 50), hasMore: offset + 50 < posts.length } })
  })
  await page.route(url => url.pathname === `/api/posts/${older.slug}`, route => route.fulfill({
    json: { post: { ...older, status: 'published', content_md: '海边风很大。' }, previous: null, next: null },
  }))
  const bookmark = (title: string) => page.getByRole('button', { name: `收藏《${title}》`, exact: true })
  const savedMode = page.getByRole('button', { name: '只看收藏' })
  const olderPath = `/blog/${older.slug}`
  await page.goto(olderPath)
  await bookmark(older.title).press('Space')
  await expect(bookmark(older.title)).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(bookmark(older.title)).toHaveAttribute('aria-pressed', 'true')

  await page.getByRole('link', { name: '返回 Blog' }).click()
  await bookmark(first.title).press('Space')
  await expect(bookmark(first.title)).toHaveAttribute('aria-pressed', 'true')
  await savedMode.click()
  await expect(page).toHaveURL(url => url.searchParams.get('saved') === '1')
  await expect(page.getByRole('link', { name: older.title, exact: true })).toBeVisible()
  const callsBeforeReload = offsets.length
  await page.reload()
  await expect(savedMode).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('link', { name: first.title, exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: older.title, exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: posts[1]!.title, exact: true })).toHaveCount(0)
  expect(offsets.slice(callsBeforeReload)).toEqual([0, 50])
  await bookmark(first.title).press('Space')
  await expect(bookmark(first.title)).toHaveCount(0)
  await bookmark(older.title).press('Space')
  await expect(page.getByText('还没有收藏文章', { exact: true })).toBeVisible()
  await expect(savedMode).toBeFocused()
  await page.goto(olderPath)
  await expect(bookmark(older.title)).toHaveAttribute('aria-pressed', 'false')
})

test('visitors can find older photos and return to the same thumbnail using the keyboard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const recent = Array.from({ length: 20 }, (_, i) => ({
    id: 40 - i, author: '旅行者', content: `散步记录 ${40 - i}`, images: [], created_at: 1700000000000 - i,
  }))
  const older = {
    id: 20, author: '旅行者', content: '一起看日落', images: ['/avatar-240.webp', '/icon-192.png'], created_at: 1699999999980,
  }
  const cursors: (string | null)[] = []
  await page.route(url => url.pathname === '/api/couple/moments', route => {
    const before = new URL(route.request().url()).searchParams.get('before_id')
    cursors.push(before)
    return route.fulfill({ json: { moments: before === null ? recent : before === '21' ? [older] : [] } })
  })
  await page.goto('/love')
  const first = page.getByText(recent[0]!.content, { exact: true })
  await expect(first).toBeVisible()
  const modes = page.getByRole('group', { name: '动态筛选' })
  const photos = modes.getByRole('button', { name: '只看照片' })
  await photos.press('Space')
  await expect(photos).toHaveAttribute('aria-pressed', 'true')
  await expect(first).toHaveCount(0)
  await expect(page.getByText('已加载的动态里还没有照片。')).toBeVisible()
  expect(cursors).toEqual([null])

  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: '加载更早的动态' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByText(older.content)).toBeVisible()
  await expect(page.getByRole('button', { name: '放大旅行者的照片，第 1 张，共 2 张' })).toBeFocused()
  await page.keyboard.press('Tab')
  const second = page.getByRole('button', { name: '放大旅行者的照片，第 2 张，共 2 张' })
  await expect(second).toBeFocused()
  await page.keyboard.press('Space')
  const dialog = page.getByRole('dialog', { name: '图片查看器' })
  await expect(dialog.getByRole('img', { name: '图片 2' })).toHaveAttribute('src', older.images[1]!)
  await page.keyboard.press('ArrowLeft')
  await expect(dialog.getByRole('img', { name: '图片 1' })).toHaveAttribute('src', older.images[0]!)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(second).toBeFocused()
  await modes.getByRole('button', { name: '全部动态' }).click()
  await expect(first).toBeVisible()
  await expect(second).toBeVisible()
  expect(cursors).toEqual([null, '21'])
})

for (const moveFocus of [false, true]) {
  test(`an empty final photo page ${moveFocus ? 'leaves focus where the visitor moved it' : 'returns focus to the active filter'}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const recent = Array.from({ length: 20 }, (_, i) => ({
      id: 20 - i, author: '旅行者', content: '散步记录', images: [], created_at: 1700000000000 - i,
    }))
    let finish!: () => void
    const pending = new Promise<void>(resolve => { finish = resolve })
    await page.route(url => url.pathname === '/api/couple/moments', async route => {
      const older = new URL(route.request().url()).searchParams.has('before_id')
      if (older) await pending
      await route.fulfill({ json: { moments: older ? [] : recent } })
    })
    await page.goto('/love')
    const photos = page.getByRole('button', { name: '只看照片' })
    const all = page.getByRole('button', { name: '全部动态' })
    const load = page.getByRole('button', { name: '加载更早的动态' })
    await photos.press('Space')
    await page.keyboard.press('Tab')
    await expect(load).toBeFocused()
    await page.keyboard.press('Enter')
    try {
      await expect(page.getByRole('button', { name: '加载中…' })).toBeFocused()
      if (moveFocus) {
        await page.keyboard.press('Shift+Tab')
        await page.keyboard.press('Shift+Tab')
        await expect(all).toBeFocused()
      }
    } finally { finish() }
    await expect(page.getByText('还没有带照片的动态。')).toBeVisible()
    await expect(moveFocus ? all : photos).toBeFocused()
  })
}
