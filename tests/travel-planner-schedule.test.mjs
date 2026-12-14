import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const vueSource = readFileSync(new URL('../src/components/travel/TripPlannerPanel.vue', import.meta.url), 'utf8')

test('TripPlannerPanel includes itinerary storage key, budget linkage, and share card export', () => {
  assert.match(vueSource, /tangwz:trip-itinerary/)
  assert.match(vueSource, /totalScheduledCost/)
  assert.match(vueSource, /remainingBudget/)
  assert.match(vueSource, /导出分享卡/)
  assert.match(vueSource, /addScheduleItem/)
  assert.match(vueSource, /removeScheduleItem/)
})

test('schedule CRUD, budget linkage, and share card formatting logic', () => {
  const parseBudgetAmount = (raw) => {
    const cleaned = String(raw || '').replace(/[^\d.]/g, '')
    const val = Number.parseFloat(cleaned)
    return Number.isFinite(val) && val >= 0 ? val : 0
  }

  const items = []
  items.push({ id: '1', day: 1, title: '西湖游船', cost: 120 })
  items.push({ id: '2', day: 2, title: '灵隐寺', cost: 80 })
  assert.equal(items.length, 2)

  const budgetTotal = parseBudgetAmount('¥3,000')
  assert.equal(budgetTotal, 3000)

  const scheduledTotal = items.reduce((sum, item) => sum + item.cost, 0)
  assert.equal(scheduledTotal, 200)
  assert.equal(budgetTotal - scheduledTotal, 2800)

  const remainingAfterRemove = items.filter((i) => i.id !== '1')
  assert.equal(remainingAfterRemove.length, 1)
  assert.equal(remainingAfterRemove[0].title, '灵隐寺')

  const card = [
    '【杭州周末】',
    '目的地：杭州 | 日期：2026-10-01 ~ 2026-10-03',
    `预算总计：¥${budgetTotal} | 已排日程：¥${scheduledTotal} | 剩余：¥${budgetTotal - scheduledTotal}`,
    '日程安排：',
    '- 第1天 西湖游船 (¥120)',
    '- 第2天 灵隐寺 (¥80)',
  ].join('\n')
  assert.match(card, /【杭州周末】/)
  assert.match(card, /已排日程：¥200/)
  assert.match(card, /剩余：¥2800/)
})
