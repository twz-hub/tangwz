import { test, expect } from '@playwright/test'

test('oversized pastes and unavailable guestbook replies keep the whole draft and the original target', async ({ page }) => {
  const messages = [{ id: 1, nickname: '小鱼', content: '主楼', created_at: 1, parent_id: null }]
  const submitted: unknown[] = []
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/api/guestbook', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { messages } })
    if (route.request().method() !== 'POST') return route.abort()
    submitted.push(route.request().postDataJSON())
    return route.fulfill({ status: 503, json: { error: '留言回复暂不可用，请稍后再试或取消回复' } })
  })
  await page.goto('/guestbook')
  await page.getByRole('button', { name: '回复 小鱼' }).press('Enter')
  const input = page.getByLabel('留言内容', { exact: true })
  const publish = page.getByRole('button', { name: '发布留言' })
  const draft = '文'.repeat(499) + '🐾'
  await input.fill(draft)
  await publish.click()
  await expect(page.getByRole('alert')).toContainText('500')
  await expect(input).toHaveValue(draft)
  expect(submitted).toEqual([])
  await input.fill(draft.slice(1))
  await input.press('Control+Enter')
  await expect(page.getByRole('alert')).toContainText('回复暂不可用')
  await expect(input).toHaveValue(draft.slice(1))
  await expect(page.getByRole('button', { name: '取消回复' })).toBeVisible()
  expect(submitted).toEqual([{ nickname: '', content: draft.slice(1), parent_id: 1 }])
})

test('replying to a guestbook reply sends its direct parent and does not rewrite a full draft', async ({ page }) => {
  const messages = [
    { id: 2, nickname: '访客甲', content: '第一条回复', parent_id: 1, created_at: 2 },
    { id: 1, nickname: '访客乙', content: '主楼', parent_id: null, created_at: 1 },
  ]
  const submitted: unknown[] = []
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/api/guestbook', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { messages } })
    if (route.request().method() !== 'POST') return route.abort()
    const body = route.request().postDataJSON()
    submitted.push(body)
    messages.unshift({ ...body, id: 3, created_at: 3, nickname: '匿名' })
    return route.fulfill({ json: { ok: true } })
  })
  await page.goto('/guestbook')
  const input = page.getByLabel('留言内容', { exact: true })
  const draft = '文'.repeat(498) + '🐾'
  await input.fill(draft)
  await page.getByRole('button', { name: '回复 访客甲' }).click()
  await expect(input).toBeFocused()
  await expect(input).toHaveValue(draft)
  await expect(page.getByRole('button', { name: /插入.*表情包/ }).first()).toBeDisabled()
  await page.getByRole('button', { name: '发布留言' }).click()
  await expect(page.getByRole('region', { name: '留言回复' })).toContainText(draft)
  expect(submitted).toEqual([{ nickname: '', content: draft, parent_id: 2 }])
})

test('a long local note is kept intact until the reader shortens it', async ({ page }) => {
  const post = { slug: 'qa-note', title: '笔记测试', content_md: '正文', status: 'published', author: 'tangwz', tags: '', created_at: 1, updated_at: 1 }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/api/posts/qa-note', route => route.fulfill({ json: { post, previous: null, next: null } }))
  await page.goto('/blog/qa-note')
  await page.getByText('更多阅读工具与本机笔记', { exact: true }).click()
  await page.getByRole('button', { name: '打开阅读反馈与本地笔记' }).click()
  const input = page.getByLabel('记下一句阅读笔记（仅本机可见）')
  const draft = '文'.repeat(239) + '🐾'
  await input.fill(draft)
  await input.press('Control+Enter')
  await expect(input).toHaveValue(draft)
  await expect(input).toHaveAccessibleDescription(/241 \/ 240.*不能超过 240/)
  await expect(page.locator('.note-item')).toHaveCount(0)
  await input.fill(draft.slice(1))
  await input.press('Control+Enter')
  await expect(page.locator('.note-item')).toContainText(draft.slice(1))
  await expect(input).toHaveValue('')
})

test('readers can retry an article and reopen its Chinese section link', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const title = '冬日札记'
  const fill = '沿街散步，回来把看到的景色写下来。\n\n'.repeat(22)
  const post = {
    slug: 'qa-winter', title, summary: '节气札记',
    content_md: `## 大雪\n\n${fill}## 冬至\n\n${fill}## 小寒\n\n${fill}`,
    status: 'published', author: 'tangwz', tags: '', created_at: 1, updated_at: 1,
  }
  let requests = 0
  await page.route('**/api/posts/qa-winter', (route) => ++requests === 1
    ? route.fulfill({ status: 503, json: { error: 'unavailable' } })
    : route.fulfill({ json: { post, previous: null, next: null } }))
  await page.goto('/blog/qa-winter?source=feed')
  await expect(page.getByRole('alert')).toContainText('服务暂时不可用')
  await page.getByRole('button', { name: '重试' }).click()
  await expect(page.getByRole('heading', { name: title })).toBeFocused()
  await page.locator('.post-outline > summary').click()
  const sectionLink = page.getByRole('link', { name: '冬至', exact: true })
  await sectionLink.click()
  const heading = page.getByRole('heading', { name: '冬至', exact: true })
  const otherHeading = page.getByRole('heading', { name: '大雪', exact: true })
  const ink = () => otherHeading.evaluate(el => getComputedStyle(el).color)
  await expect(heading).toBeFocused()
  const narrow = await page.evaluate(() => window.matchMedia('(max-width: 720px)').matches)
  await expect(page.locator('.post-outline')).toHaveJSProperty('open', !narrow)
  await expect(page.locator('.post-outline a[aria-current="location"]')).toHaveText('冬至')
  await expect(heading).not.toHaveCSS('color', await ink())
  const link = new URL(page.url())
  expect(link.searchParams.get('source')).toBe('feed')
  expect(link.hash).toBe(`#${encodeURIComponent('冬至')}`)
  await page.goto('about:blank')
  await page.goto(link.href)
  await expect(heading).toBeInViewport()
  await expect(heading).not.toHaveCSS('color', await ink())
  expect(requests).toBe(3)
})

test('dimensioned article images reserve layout space until a delayed image loads', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/api/site/settings', route => route.fulfill({ json: { settings: null } }))
  await page.route('**/api/couple/profile', route => route.fulfill({ json: { profile: null } }))
  await page.route(url => url.pathname === '/api/posts/qa-image-layout', route => route.fulfill({
    json: {
      post: {
        slug: 'qa-image-layout',
        title: 'Image dimensions',
        summary: 'Synthetic article',
        content_md: '![Lake](https://images.invalid/slow.svg "tangwz-image-size:1200x600")\n\n## After image',
        status: 'published',
        author: 'tangwz',
        tags: '',
        created_at: 1,
        updated_at: 1,
      },
      previous: null,
      next: null,
    },
  }))

  let releaseImage!: () => void
  const pendingImage = new Promise<void>(resolve => { releaseImage = resolve })
  const imageRequest = page.waitForRequest(request => new URL(request.url()).pathname === '/slow.svg')
  await page.route('https://images.invalid/slow.svg', async route => {
    await pendingImage
    await route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="600"><rect width="1200" height="600" fill="#83a1b8"/></svg>',
    })
  })

  try {
    await page.goto('/blog/qa-image-layout')
    const image = page.locator('.markdown img')
    await expect(image).toHaveAttribute('width', '1200')
    await expect(image).toHaveAttribute('height', '600')
    await image.scrollIntoViewIfNeeded()
    await imageRequest

    const before = await page.getByRole('heading', { name: 'After image', exact: true })
      .evaluate(element => element.getBoundingClientRect().top)
    await expect.poll(() => image.evaluate(element => (element as HTMLImageElement).complete)).toBe(false)
    await expect.poll(() => image.evaluate(element => element.getBoundingClientRect().height)).toBeGreaterThan(0)

    releaseImage()
    await expect.poll(() => image.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBe(1200)
    const after = await page.getByRole('heading', { name: 'After image', exact: true })
      .evaluate(element => element.getBoundingClientRect().top)
    expect(Math.abs(after - before)).toBeLessThanOrEqual(1)
  } finally {
    releaseImage()
  }
})

test('readers can apply a card tag from the middle of a long blog list', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const posts = Array.from({ length: 24 }, (_, i) => ({
    slug: `qa-note-${i}`, title: `札记 ${i}`, summary: '出发前的一段记录。', author: 'tangwz',
    tags: i % 2 ? '旅行' : '日常', created_at: 1700000000000 - i, updated_at: 1700000000000 - i,
  }))
  await page.route(url => url.pathname === '/api/posts', route => route.fulfill({ json: { posts, hasMore: false } }))
  await page.goto('/blog')
  const notes = page.getByRole('heading', { name: /^札记 \d+$/ })
  await expect(notes).toHaveCount(24)
  await notes.nth(13).scrollIntoViewIfNeeded()
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(500)
  const tag = notes.nth(13).locator('xpath=ancestor::li').getByRole('button', { name: '筛选标签：旅行', exact: true })
  await expect(tag).toBeInViewport({ ratio: 1 })
  await tag.click()
  await expect(notes).toHaveCount(12)
  await expect(page.getByRole('heading', { name: '札记 0', exact: true })).toHaveCount(0)
  await expect(page).toHaveURL(url => url.searchParams.get('tag') === '旅行')
})

test('unavailable bookmarks can only be cleared after every catalog page succeeds', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const key = 'tangwz:blog-bookmarks'
  const posts = Array.from({ length: 101 }, (_, i) => ({
    slug: `qa-catalog-${i}`, title: `目录札记 ${i}`, summary: '保留更早的收藏。',
    author: 'tangwz', tags: '日常', created_at: 1700000000000 - i, updated_at: 1700000000000 - i,
  }))
  const valid = posts[100]!
  const stale = 'qa-unpublished-bookmark'
  await page.addInitScript(({ key, slugs }) => localStorage.setItem(key, JSON.stringify(slugs)), {
    key, slugs: [stale, valid.slug],
  })
  let lastPageFails = true
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  const offsets: number[] = []
  await page.route(url => url.pathname === '/api/posts', async route => {
    const offset = Number(new URL(route.request().url()).searchParams.get('offset') ?? 0)
    offsets.push(offset)
    if (offset === 100) {
      if (lastPageFails) return route.fulfill({ status: 503, json: { error: 'unavailable' } })
      await pending
    }
    await route.fulfill({ json: { posts: posts.slice(offset, offset + 50), hasMore: offset + 50 < posts.length } })
  })
  await page.goto('/blog?saved=1')
  await page.getByRole('button', { name: '继续查找收藏', exact: true }).click()
  const cleanup = page.getByRole('button', { name: '清理失效收藏' })
  const savedOnly = page.getByRole('button', { name: '只看收藏' })
  const stored = () => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '[]'), key)
  await expect(page.getByRole('alert')).toContainText('更多文章暂时加载失败')
  await expect(cleanup).toHaveCount(0)
  expect(await stored()).toEqual([stale, valid.slug])
  expect(offsets).toEqual([0, 50, 100])

  lastPageFails = false
  await page.getByRole('button', { name: '重试加载' }).press('Enter')
  try {
    await expect.poll(() => offsets).toEqual([0, 50, 100, 100])
    await expect(cleanup).toHaveCount(0)
    expect(await stored()).toEqual([stale, valid.slug])
  } finally { release() }
  await expect(page.getByRole('link', { name: valid.title, exact: true })).toBeVisible()
  await expect(cleanup).toBeVisible()
  await page.getByRole('searchbox', { name: '搜索文章' }).fill('没有匹配的文章')
  await expect(cleanup).toHaveCount(0)
  await page.getByRole('button', { name: '清空搜索' }).click()
  await expect(cleanup).toBeVisible()
  await cleanup.press('Space')
  await expect(cleanup).toHaveCount(0)
  await expect(savedOnly).toBeFocused()
  expect(await stored()).toEqual([valid.slug])
  await expect(page.getByRole('link', { name: valid.title, exact: true })).toBeVisible()
})
