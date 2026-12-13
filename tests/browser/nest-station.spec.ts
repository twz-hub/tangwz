import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

// Keep the explicit radio/booklet screenshots and DOM/network failure trace.
test.use({ trace: { mode: 'retain-on-failure', screenshots: false } })

test('radio follows the room and the cat booklet remembers completed interactions', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.clock.setFixedTime(new Date('2026-12-01T12:00:00+08:00'))
  await page.goto('/nest')
  const trigger = page.getByRole('button', { name: '窗边电台：晚安电台与麦麦手记' })
  const dialog = page.getByRole('dialog', { name: '窗边电台' })
  const button = (name: string) => dialog.getByRole('button', { name, exact: true })
  await expect(trigger).toBeEnabled({ timeout: 40000 })
  await trigger.click()
  await expect(button('日光')).toHaveAttribute('aria-pressed', 'true')
  for (const name of ['夜灯', '雨声', '帘后', '日光']) {
    await button(name).click()
    await expect(dialog.locator('.copy small')).toHaveText(`${name}频道`)
  }
  const initial = await dialog.locator('h3').textContent()
  await button('下一段').click()
  await expect(dialog.locator('h3')).not.toHaveText(initial!)
  await page.screenshot({ path: info.outputPath('radio.png') })
  expect((await new AxeBuilder({ page }).include('dialog[open]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map(x => x.id)).toEqual([])
  await page.locator('.nest-canvas').evaluate(el => (el as HTMLElement).focus())
  expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true)
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await page.getByRole('button', { name: '进屋', exact: true }).click()
  const more = page.getByRole('button', { name: '更多互动', exact: true })
  await more.click()
  await page.getByRole('button', { name: '拉上窗帘' }).click()
  // The scene can defer an action until the player reaches the object.
  await page.waitForFunction(() => (window as any).__nest.getNestScene().curtainsOpen === false,
    undefined, { timeout: 10000, polling: 100 })
  await trigger.click()
  await expect(button('帘后')).toHaveAttribute('aria-pressed', 'true')
  await button('麦麦手记').click()
  await expect(dialog.locator('h3')).toHaveText('想玩')
  await button('关闭窗边电台').click()
  for (const [action, mood, kind] of [['摸摸猫', '想挨着你', 'cat'], ['喂猫咪', '吃饱了', 'feed'], ['毛线逗猫', '还想玩', 'yarn']]) {
    if (kind === 'yarn') await more.click()
    await page.getByRole('button', { name: action, exact: true }).click()
    await page.waitForFunction(kind => (window as any).__nest.getNestScene().interaction?.kind === kind,
      kind, { timeout: 10000, polling: 100 })
    await trigger.click()
    await button('麦麦手记').click()
    await expect(dialog.locator('h3')).toHaveText(mood)
    await button('关闭窗边电台').click()
  }
  await page.reload()
  await expect(trigger).toBeEnabled({ timeout: 40000 })
  await trigger.click()
  await button('麦麦手记').click()
  await expect(dialog.locator('li')).toHaveCount(3)
  await expect(dialog.locator('h3')).toHaveText('还想玩')
  await page.screenshot({ path: info.outputPath('cat-booklet.png') })
})
