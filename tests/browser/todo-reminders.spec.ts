import { expect, test } from '@playwright/test'

const reminderKey = 'tangwz:todo-reminders'

for (const author of ['tangwz', 'lixq'] as const) {
  test(`/todos reminders keeps both authors visible but only ${author} can edit`, async ({ page }) => {
    const todos = [
      { id: 1, author: 'tangwz', content: 'Tangwz 的提醒', done: false, created_at: 1 },
      { id: 2, author: 'lixq', content: 'Lixq 的提醒', done: false, created_at: 2 },
    ]
    const dueAt = new Date(Date.now() - 60 * 60 * 1000).toISOString()
    const reminders = {
      '1': { dueAt, note: 'Tangwz 备注', notified: false, repeat: 'weekly' },
      '2': { dueAt, note: 'Lixq 备注', notified: false, repeat: 'weekly' },
    }

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.addInitScript(({ reminders, author }) => {
      localStorage.setItem('tangwz:todo-reminders', JSON.stringify(reminders))
      if (author === 'lixq') Reflect.deleteProperty(window, 'Notification')
      else Object.defineProperty(window, 'Notification', { value: class {
        static permission = 'granted'
        constructor() { throw new Error('Blocked by browser') }
      } })
    }, { reminders, author })
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname
      if (route.request().method() !== 'GET') return route.abort()
      if (path === '/api/couple/check') return route.fulfill({ json: { author } })
      if (path === '/api/couple/todos') return route.fulfill({ json: { todos } })
      return route.abort()
    })

    await page.goto('/todos')
    const password = page.getByLabel('清单口令')
    await expect(password).toBeVisible({ timeout: 15_000 })
    await password.fill('local-fixture')
    await password.press('Enter')
    await expect(page.locator('.identity-badge')).toHaveAttribute('data-author', author)
    await page.getByRole('button', { name: '提醒中心', exact: true }).click()

    const center = page.getByRole('region', { name: '智能提醒中心' })
    await expect(center).toBeVisible()
    if (author === 'lixq') {
      await expect(center.getByRole('button', { name: '不支持浏览器提醒' })).toBeDisabled()
    } else {
      await center.getByRole('button', { name: '发送测试提醒' }).click()
      await expect(center.locator('.rc-notice-feedback')).toContainText('发送失败')
    }
    const own = center.locator('.rc-item').filter({ hasText: author === 'tangwz' ? 'Tangwz 的提醒' : 'Lixq 的提醒' })
    const other = center.locator('.rc-item').filter({ hasText: author === 'tangwz' ? 'Lixq 的提醒' : 'Tangwz 的提醒' })
    await expect(own).toBeVisible()
    await expect(other).toBeVisible()

    await expect(own.getByRole('button', { name: '延后 1h', exact: true })).toBeEnabled()
    await own.getByRole('button', { name: '调整提醒' }).click()
    const note = own.getByLabel(/^备注说明/)
    const oversized = '备'.repeat(119) + '🐾'
    await note.fill(oversized)
    await own.getByRole('button', { name: '保存提醒' }).click()
    await expect(center.locator('.rc-notice-feedback')).toContainText('不能超过 120')
    await expect(note).toHaveValue(oversized)
    await own.getByRole('button', { name: '收起设置' }).click()
    await expect(other.getByRole('button', { name: '延后 1h', exact: true })).toBeDisabled()
    await expect(other.getByRole('button', { name: /^标记完成：/ })).toBeDisabled()
    expect(await other.locator('button').evaluateAll(buttons =>
      buttons.length > 0 && buttons.every(button => (button as HTMLButtonElement).disabled),
    )).toBe(true)

    const batch = center.getByRole('button', { name: '全部 +1h', exact: true })
    await expect(center.getByRole('button', { name: '一键消解冲突' })).toBeDisabled()
    await expect(batch).toBeEnabled()
    await batch.click()
    await expect(center.locator('.rc-notice-feedback')).toHaveText('已顺延 1 项逾期提醒')
    await expect(batch).toBeDisabled()
    await expect(center.getByRole('button', { name: '智能错峰顺延' })).toBeDisabled()

    const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}'), reminderKey)
    const ownId = author === 'tangwz' ? '1' : '2'
    const otherId = author === 'tangwz' ? '2' : '1'
    expect(stored[ownId].snoozeCount).toBe(1)
    expect(stored[otherId].snoozeCount).toBeUndefined()
    expect(stored[ownId].dueAt).not.toBe(dueAt)
    expect(stored[otherId].dueAt).toBe(dueAt)
  })
}
