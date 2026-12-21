import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDateDisplays } from '../src/lib/coupleCountdown.ts'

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
