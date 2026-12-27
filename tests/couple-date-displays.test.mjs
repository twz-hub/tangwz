import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDateDisplays, calendarDateToLocalDate } from '../src/lib/coupleCountdown.ts'

test('date displays preserve anniversary, repeating dates, and past one-off dates without progress data', () => {
  const items = buildDateDisplays(
    new Date(2024, 4, 20),
    [
      { title: '明天', date: '2026-05-11', repeat: false },
      { title: '生日', date: '2020-05-10', repeat: true },
      { title: '过去', date: '2026-05-01', repeat: false },
    ],
    new Date(2026, 4, 10),
  )

  assert.equal(items[0].title, '恋爱纪念日')
  assert.equal(items[0].label, '还有 10 天')
  assert.equal(items[1].title, '生日')
  assert.equal(items[1].label, '就是今天！')
  assert.equal(items[2].label, '就是明天')
  assert.equal(items[3].label, '已过去 9 天')
  assert.ok(items.every((item) => !('progress' in item)))
})

test('repeating February 29 dates fall on February 28 in non-leap years', () => {
  const items = buildDateDisplays(
    new Date(2020, 4, 20),
    [{ title: '闰日', date: '2020-02-29', repeat: true }],
    new Date(2025, 1, 27),
  )

  assert.equal(items[1].date, '2月29日')
  assert.equal(items[1].label, '就是明天')
})

test('calendar dates in years 0001 through 0099 keep their literal year', () => {
  const makeDate = (year, month, day) => {
    const date = new Date(0)
    date.setFullYear(year, month - 1, day)
    date.setHours(0, 0, 0, 0)
    return date
  }
  const now = new Date(2026, 0, 1)
  const anniversary = makeDate(1, 1, 2)
  const oneTime = buildDateDisplays(anniversary, [
    { title: 'One time', date: '0001-01-02', repeat: false },
  ], now)

  const expected = (Date.parse('0001-01-02T00:00:00Z') - Date.parse('2026-01-01T00:00:00Z')) / 86_400_000
  assert.equal(oneTime[1].daysRemaining, expected)
  assert.equal(calendarDateToLocalDate('0001-01-02').getFullYear(), 1)
  assert.equal(calendarDateToLocalDate('0099-12-31').getFullYear(), 99)
  assert.equal(calendarDateToLocalDate('0000-02-29').getFullYear(), 0)
})

test('invalid saved calendar dates do not roll forward into the public countdown', () => {
  for (const date of ['2026-02-30', '0099-02-29', '2026-00-01', '2026-02-03\n', '']) {
    assert.equal(calendarDateToLocalDate(date), null, JSON.stringify(date))
  }
  const items = buildDateDisplays(new Date(2024, 4, 20), [
    { title: '旧记录的一次性无效日期', date: '2026-02-30' },
    { title: '旧记录的重复无效日期', date: '2026-02-30', repeat: true },
    { title: '有效日期', date: '2026-03-02' },
  ], new Date(2026, 2, 1, 23, 59))
  assert.deepEqual(items.map(item => item.title), ['恋爱纪念日', '有效日期'])
  assert.equal(items[1].daysRemaining, 1)
})

test('public date countdowns count calendar days across midnight and New Year', () => {
  const anniversary = calendarDateToLocalDate('2020-01-01')
  const before = buildDateDisplays(anniversary, [], new Date(2026, 11, 31, 23, 59, 59))[0]
  const after = buildDateDisplays(anniversary, [], new Date(2027, 0, 1, 0, 0, 1))[0]
  assert.equal(before.daysRemaining, 1)
  assert.equal(after.daysRemaining, 0)
  assert.equal(after.badge, before.badge)
})
