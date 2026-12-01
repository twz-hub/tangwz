import { test, expect } from '@playwright/test'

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
  await page.getByRole('link', { name: '冬至', exact: true }).click()
  const heading = page.getByRole('heading', { name: '冬至', exact: true })
  await expect(heading).toBeFocused()
  const link = new URL(page.url())
  expect(link.searchParams.get('source')).toBe('feed')
  expect(link.hash).toBe(`#${encodeURIComponent('冬至')}`)
  await page.goto('about:blank')
  await page.goto(link.href)
  await expect(heading).toBeInViewport()
  expect(requests).toBe(3)
})
