import { expect, test } from '@playwright/test'

const image = '/avatar-240.webp'
const responses: Record<string, object> = {
  '/api/site/settings': { settings: null },
  '/api/couple/profile': { profile: null },
  '/api/couple/moments': { moments: [{ id: 1, author: 'tangwz', content: '公开动态', images: [image], created_at: 1 }] },
  '/api/couple/dates': { dates: [] },
  '/api/couple/wishes': { wishes: [] },
  '/api/couple/check': { author: 'tangwz' },
  '/api/posts': { posts: [{ slug: 'example', title: '公开文章', author: 'tangwz', summary: '', tags: '', created_at: 1, updated_at: 1 }], hasMore: false },
  '/api/admin/posts': { posts: [] },
}

for (const surface of [
  { path: '/blog', entry: '.brand', content: '公开文章', destination: '/admin', password: '管理令牌' },
  { path: '/love', entry: '.heart', content: '公开动态', destination: '/admin/love', password: '情侣空间口令' },
]) {
  test(`${surface.path} keeps writing behind login and avatar selection keyboard accessible`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.route('**/api/**', route => {
      const payload = responses[new URL(route.request().url()).pathname]
      return payload && route.request().method() === 'GET' ? route.fulfill({ json: payload }) : route.abort()
    })
    await page.goto(surface.path)
    await expect(page.getByText(surface.content, { exact: true })).toBeVisible({ timeout: 15_000 })
    const writing = page.locator('.editor, .composer, input[type=file]')
    await expect(writing).toHaveCount(0)
    const entry = page.locator(surface.entry)
    await expect(page.locator(`a[href="${surface.destination}"]`)).toHaveCount(1)
    await expect(entry).toHaveAttribute('href', surface.destination)
    await entry.press('Enter')
    const password = page.getByLabel(surface.password, { exact: true })
    await expect(password).toBeVisible()
    await expect(writing).toHaveCount(0)
    await password.fill('local-fixture')
    await password.press('Enter')
    await expect(page.locator('.editor, .composer')).toBeVisible()
    const picker = page.locator('.settings input[type=file]')
    await expect(picker).toBeEnabled()
    await expect(picker).toHaveAccessibleName(/更换.*头像/)
    await picker.focus()
    await page.keyboard.press('Shift+Tab')
    await expect(picker).not.toBeFocused()
    await page.keyboard.press('Tab')
    await expect(picker).toBeFocused()
    await expect(picker.locator('..')).toHaveCSS('outline-style', 'solid')
    const choosing = page.waitForEvent('filechooser')
    await page.keyboard.press('Enter')
    await (await choosing).setFiles([])
    if (surface.path === '/love') {
      const photo = page.locator('.moment-images').getByRole('button', { name: /放大.*第 1 张/ })
      await photo.press('Space')
      await expect(page.getByRole('dialog', { name: '图片查看器' })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(photo).toBeFocused()
    }
    await page.getByRole('button', { name: '退出', exact: true }).click()
    await expect(password).toBeVisible()
    await expect(writing).toHaveCount(0)
  })
}
