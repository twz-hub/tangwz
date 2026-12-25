import { expect, test } from '@playwright/test'

const image = '/avatar-240.webp'

function localDateKey(date = new Date()): string {
  const shanghai = new Date(date.getTime() + 8 * 60 * 60 * 1000)
  const year = shanghai.getUTCFullYear()
  const month = String(shanghai.getUTCMonth() + 1).padStart(2, '0')
  const day = String(shanghai.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

for (const author of ['tangwz', 'lixq'] as const) {
  test(`/todos calendar keeps both authors visible and gates edits for ${author}`, async ({ page }) => {
    const dateKey = localDateKey()
    const todos = [
      { id: 1, author: 'tangwz', content: '计划看海', done: false, created_at: Date.now() },
      { id: 2, author: 'lixq', content: '计划爬山', done: false, created_at: Date.now() + 1 },
    ]
    let createAttempts = 0
    const fixtures: Record<string, object> = {
      '/api/site/settings': { settings: null },
      '/api/couple/profile': { profile: null },
      '/api/couple/moments': { moments: [{ id: 1, author: 'tangwz', content: '公开动态', images: [image], created_at: 1 }] },
      '/api/couple/dates': { dates: [] },
      '/api/couple/wishes': { wishes: [] },
      '/api/couple/check': { author },
      '/api/couple/todos': { todos },
    }

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.addInitScript(({ date }) => {
      localStorage.setItem('tangwz:todo-reminders', JSON.stringify({
        1: { dueAt: `${date}T10:00`, priority: 'high', notified: false, repeat: 'weekly', note: '保留备注' },
        2: { dueAt: `${date}T11:00`, priority: 'medium', notified: false, repeat: 'daily', note: '保留备注' },
      }))
    }, { date: dateKey })
    await page.route('**/api/**', async route => {
      const request = route.request()
      const pathname = new URL(request.url()).pathname
      if (pathname === '/api/couple/todos' && request.method() === 'POST') {
        createAttempts += 1
        if (createAttempts === 1) {
          const body = request.postDataJSON() as { content?: string }
          todos.push({ id: 3, author, content: body.content ?? '', done: false, created_at: Date.now() })
          todos.push({ id: 4, author, content: body.content ?? '', done: false, created_at: Date.now() + 1 })
          return route.fulfill({ json: { ok: true, id: 3 } })
        }
        return route.fulfill({ status: 400, json: { error: '模拟创建失败' } })
      }
      const payload = fixtures[pathname]
      if (payload && request.method() === 'GET') {
        return route.fulfill({ json: payload })
      }
      return route.abort()
    })

    await page.goto('/todos')
    const password = page.getByLabel('清单口令')
    await expect(password).toBeVisible({ timeout: 15_000 })
    await password.fill('local-fixture')
    await password.press('Enter')
    await expect(page.locator('.identity-badge')).toHaveAttribute('data-author', author)
    await page.getByRole('button', { name: '日历视图', exact: true }).click()
    await expect(page.locator('.cal-card')).toBeVisible()

    const owned = author === 'tangwz' ? '计划看海' : '计划爬山'
    const other = author === 'tangwz' ? '计划爬山' : '计划看海'
    const ownedRow = page.locator('.cal-agenda-item').filter({ hasText: owned })
    const otherRow = page.locator('.cal-agenda-item').filter({ hasText: other })
    await expect(ownedRow).toHaveCount(1)
    await expect(otherRow).toHaveCount(1)
    await expect(ownedRow.getByRole('button', { name: new RegExp(`标记完成：${owned}`) })).toBeEnabled()
    await expect(otherRow.getByRole('button', { name: new RegExp(`标记完成：${other}`) })).toBeDisabled()
    await expect(ownedRow.getByTitle('顺延到明天')).toBeEnabled()
    await expect(otherRow.getByTitle('顺延到明天')).toBeDisabled()
    await expect(ownedRow.getByRole('button', { name: '排期' })).toBeEnabled()
    await expect(otherRow.getByRole('button', { name: '排期' })).toBeDisabled()
    const postpone = page.getByRole('button', { name: '全部顺延 +1天' })
    await postpone.click()
    await expect(postpone).toBeDisabled()
    await expect(otherRow).toBeVisible()
    await expect(ownedRow).toHaveCount(0)
    const moved = await page.evaluate(() => JSON.parse(localStorage.getItem('tangwz:todo-reminders') ?? '{}'))
    const mine = author === 'tangwz' ? '1' : '2'
    const partner = author === 'tangwz' ? '2' : '1'
    expect(moved[mine].note).toBe('保留备注')
    expect(moved[mine].repeat).toBe(mine === '1' ? 'weekly' : 'daily')
    expect(moved[partner].dueAt.slice(0, 10)).toBe(dateKey)

    const quickInput = page.getByLabel(new RegExp(`在 ${dateKey} 新建待办事项`))
    await quickInput.fill('日历快速新增')
    await Promise.all([
      page.waitForRequest(request => request.url().endsWith('/api/couple/todos') && request.method() === 'POST'),
      page.getByRole('button', { name: '新建排期' }).click(),
    ])
    await expect(quickInput).toHaveValue('')
    const storedReminders = await page.evaluate(() => JSON.parse(localStorage.getItem('tangwz:todo-reminders') ?? '{}'))
    expect(storedReminders['3']?.dueAt).toBe(`${dateKey}T18:00`)
    expect(storedReminders['4']).toBeUndefined()

    await quickInput.fill('失败时保留草稿')
    await page.getByRole('button', { name: '新建排期' }).click()
    await expect(page.getByRole('alert').filter({ hasText: '模拟创建失败' })).toBeVisible()
    await expect(quickInput).toHaveValue('失败时保留草稿')
  })
}
