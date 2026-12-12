import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeYearMonthDayBreakdown,
  computeMilestoneInfo,
  computeNextAnniversary,
  buildDateDisplays,
} from '../src/lib/coupleCountdown.ts'

test('computeYearMonthDayBreakdown calculates exact years, months, and days', () => {
  const start = new Date(2024, 4, 20) // 2024-05-20
  const end = new Date(2026, 7, 25) // 2026-08-25
  const result = computeYearMonthDayBreakdown(start, end)
  assert.equal(result.years, 2)
  assert.equal(result.months, 3)
  assert.equal(result.days, 5)
  assert.equal(result.text, '2 年 3 个月 5 天')
})

test('computeMilestoneInfo finds next notable milestone and progress', () => {
  const anniv = new Date(2024, 0, 1) // 2024-01-01
  const info = computeMilestoneInfo(anniv, 250)
  assert.equal(info.prev, 200)
  assert.equal(info.next, 300)
  assert.equal(info.daysRemaining, 50)
  assert.equal(info.progressPct, 50)
  assert.equal(info.isTodayMilestone, false)

  const exact = computeMilestoneInfo(anniv, 365)
  assert.equal(exact.isTodayMilestone, true)
  assert.equal(exact.next, 500)
})

test('computeNextAnniversary handles upcoming and past-in-year dates', () => {
  const anniv = new Date(2024, 4, 20) // 2024-05-20
  const before = computeNextAnniversary(anniv, new Date(2026, 4, 19))
  assert.equal(before.daysRemaining, 1)
  assert.equal(before.yearsCount, 2)

  const onDay = computeNextAnniversary(anniv, new Date(2026, 4, 20))
  assert.equal(onDay.daysRemaining, 0)
  assert.equal(onDay.yearsCount, 2)

  const after = computeNextAnniversary(anniv, new Date(2026, 4, 21))
  assert.equal(after.yearsCount, 3)
  assert.equal(after.dateText, '2027年5月20日')
})

test('buildDateDisplays sorts manual dates and formats today/tomorrow/upcoming/past', () => {
  const anniv = new Date(2024, 4, 20)
  const now = new Date(2026, 4, 10)
  const list = buildDateDisplays(
    anniv,
    [
      { title: '明天', date: '2026-05-11', repeat: false },
      { title: '今天', date: '2026-05-10', repeat: false },
      { title: '过去', date: '2026-05-01', repeat: false },
    ],
    now,
  )
  assert.equal(list[0].title, '恋爱纪念日')
  assert.equal(list[0].badge, '第 2 周年')
  assert.equal(list[1].label, '就是今天！')
  assert.equal(list[1].status, 'today')
  assert.equal(list[2].label, '就是明天')
  assert.equal(list[2].status, 'tomorrow')
  assert.equal(list[3].label, '已过去 9 天')
  assert.equal(list[3].status, 'past')
})
