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

for (const author of ['tangwz', 'lixq']) {
  test(`/todos shows ${author} both authors’ items but enables only owned edits`, async ({ page }) => {
    const todos = [
      { id: 1, author: 'tangwz', content: '计划看海', done: false, created_at: 1 },
      { id: 2, author: 'lixq', content: '计划爬山', done: false, created_at: 2 },
    ]
    const fixtures: Record<string, object> = { ...responses, '/api/couple/check': { author }, '/api/couple/todos': { todos } }
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.addInitScript(items => {
      localStorage.setItem('tangwz:todo-tags', JSON.stringify({ 1: ['海边'], 2: ['山顶'] }))
      localStorage.setItem('tangwz:todo-comments', JSON.stringify(Object.fromEntries(items.map(item => [item.id, [
        { id: `comment-${item.id}`, todoId: item.id, author: item.author, text: '已有评论', createdAt: 1 },
      ]]))))
    }, todos)
    await page.route('**/api/**', route => {
      const payload = fixtures[new URL(route.request().url()).pathname]
      return payload && route.request().method() === 'GET' ? route.fulfill({ json: payload }) : route.abort()
    })
    await page.goto('/todos')
    const password = page.getByLabel('清单口令')
    await expect(password).toBeVisible({ timeout: 15_000 })
    const privateControls = page.locator('.composer, .todo-item-wrap, .quadrant-grid, .view-toggle')
    await expect(privateControls).toHaveCount(0)
    await password.fill('local-fixture')
    await password.press('Enter')
    await expect(page.locator('.identity-badge')).toHaveAttribute('data-author', author)
    for (const todo of todos) {
      const enabled = todo.author === author
      const row = page.locator('.todo-item-wrap').filter({ hasText: todo.content })
      await expect(row.locator('.todo-assignee-btn')).toBeEnabled({ enabled })
      await expect(row.locator('.todo-tag-remove')).toBeEnabled({ enabled })
      await expect(row.getByRole('button', { name: /^管理标签/ })).toBeEnabled({ enabled })
      await expect(row.getByRole('button', { name: /^设置提醒与优先级/ })).toBeEnabled({ enabled })
      const recurrence = row.getByLabel('修改重复周期')
      await expect(recurrence).toBeEnabled({ enabled })
      if (enabled) {
        await recurrence.selectOption('weekly')
        await expect(row.locator('.recurrence-badge')).toHaveText('每周')
      } else {
        await row.locator('.todo-tag-btn').click()
        await expect(page.locator('.todo-item-wrap')).toHaveCount(1)
        await row.locator('.todo-tag-btn').click()
        await expect(page.locator('.todo-item-wrap')).toHaveCount(2)
      }
      await row.getByRole('button', { name: /^协作评论/ }).click()
      await expect(row.locator('.todo-comments-drawer')).toContainText('已有评论')
      await expect(row.getByRole('button', { name: /^删除评论/ })).toBeEnabled({ enabled })
      await expect(row.getByLabel('评论作者')).toBeEnabled({ enabled })
      await expect(row.getByLabel(/^添加评论/)).toBeEnabled({ enabled })
      await expect(row.getByRole('button', { name: '发送' })).toBeEnabled({ enabled })
    }
    await page.getByRole('button', { name: '四象限', exact: true }).click()
    for (const todo of todos) {
      const enabled = todo.author === author
      const row = page.locator('.quadrant-item').filter({ hasText: todo.content })
      await expect(row).toHaveJSProperty('draggable', enabled)
      await expect(row.locator('.todo-assignee-btn')).toBeEnabled({ enabled })
      await expect(row.locator('.todo-tag-remove')).toBeEnabled({ enabled })
      await expect(row.locator('.todo-tag-btn')).toBeEnabled()
      const quadrant = row.getByLabel(/^调整象限/)
      await expect(quadrant).toBeEnabled({ enabled })
      if (enabled) {
        await quadrant.selectOption('q1')
        await expect(page.locator('.quadrant-card.is-q1')).toContainText(todo.content)
      }
    }
    await page.getByRole('button', { name: '甘特图', exact: true }).click()
    for (const todo of todos) {
      const enabled = todo.author === author
      const row = page.locator('.gantt-item-group').filter({ hasText: todo.content })
      await expect(row.locator('.gantt-task-btn')).toBeEnabled({ enabled })
      await expect(row.locator('.gantt-track-col')).toHaveAttribute('aria-disabled', String(!enabled))
      await row.locator('.gantt-track-col').dispatchEvent('click')
      await expect(row.locator('.gantt-schedule-editor')).toHaveCount(enabled ? 1 : 0)
    }
    await page.getByRole('button', { name: '上锁', exact: true }).click()
    await expect(password).toBeVisible()
    await expect(privateControls).toHaveCount(0)
  })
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

test('/todos collab keeps assigned partner items readable but reserves edits for their authors', async ({ page }) => {
  const todos = [
    { id: 1, author: 'tangwz', content: '准备野餐 #出行', done: false, created_at: 1 },
    { id: 2, author: 'lixq', content: '借帐篷', done: false, created_at: 2 },
    { id: 3, author: 'tangwz', content: '整理照片 #出行', done: false, created_at: 3 },
    { id: 5, author: 'tangwz', content: '准备餐布', done: false, created_at: 5 },
    { id: 4, author: 'lixq', content: '准备餐具', done: false, created_at: 4 },
  ]
  const fixtures: Record<string, object> = { ...responses, '/api/couple/todos': { todos } }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    localStorage.setItem('tangwz:todo-collab-v2', JSON.stringify({
      1: { effortPoints: 1, handoff: 'needs-review' },
      2: {
        assignee: 'lixq', blocker: 'blocked', blockerReason: '等天气', note: '明天确认',
        subtasks: [{ id: 'step', title: '问朋友', done: false, assignee: 'shared' }],
      },
      4: { assignee: 'shared', updatedAt: 1, handoff: 'co-working' },
    }))
  })
  await page.route('**/api/**', route => {
    const payload = fixtures[new URL(route.request().url()).pathname]
    return payload && route.request().method() === 'GET' ? route.fulfill({ json: payload }) : route.abort()
  })
  await page.goto('/todos')
  const password = page.getByLabel('清单口令')
  await expect(password).toBeVisible({ timeout: 15_000 })
  await password.fill('local-fixture')
  await password.press('Enter')
  await page.getByRole('button', { name: '协作看板', exact: true }).click()
  const board = page.locator('.collab-panel')
  const own = board.locator('.cp-card').filter({ hasText: '准备野餐' })
  const partner = board.locator('.cp-card').filter({ hasText: '借帐篷' })
  await expect(board.locator('[data-lane="tangwz"] .cp-card')).toHaveCount(3)
  await expect(board.getByRole('button', { name: '解除阻塞' })).toBeDisabled()
  await expect(board.getByRole('button', { name: '确认接力' })).toBeEnabled()
  await expect(board.locator('.cp-rebalance-btn:enabled')).toHaveCount(2)
  const before = await page.evaluate(() => localStorage.getItem('tangwz:todo-collab-v2'))
  await board.getByRole('button', { name: '查看', exact: true }).click()
  await expect(board.locator('.cp-card').filter({ hasText: '准备餐具' }).locator('.cp-detail')).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('tangwz:todo-collab-v2'))).toBe(before)
  await board.getByRole('button', { name: /^仅看阻塞/ }).click()
  await expect(own).toHaveCount(0)
  await partner.locator('.cp-expand-btn').click()
  await expect(partner.locator('.cp-detail')).toContainText('问朋友')
  await expect(partner.getByPlaceholder(/^添加交接备注/)).toHaveValue('明天确认')
  await expect(partner.getByRole('checkbox')).toBeDisabled()
  await expect(partner.locator(':is(button, input, select):enabled')).toHaveCount(1)
  await expect(partner.locator('.cp-expand-btn')).toBeEnabled()
  await board.getByRole('button', { name: '重置筛选' }).click()
  await own.locator('.cp-expand-btn').click()
  await expect(own.getByPlaceholder('拆解子步骤...')).toBeEnabled()
  await expect(own.locator(':disabled')).toHaveCount(0)
  await board.getByRole('button', { name: '一键均衡负载' }).click()
  await expect(board.locator('[data-lane="shared"]')).toContainText('准备野餐')
  await own.getByRole('checkbox').check()
  await board.locator('.cp-batch').getByRole('button', { name: /^指派/ }).last().click()
  await expect(board.locator('[data-lane="lixq"]')).toContainText('准备野餐')
  await expect(own.getByRole('checkbox')).toBeEnabled()
})
