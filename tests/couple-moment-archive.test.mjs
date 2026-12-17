import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  emptyMomentArchiveControls,
  hasMomentArchiveControls,
  momentArchiveDay,
  momentArchiveMonthLabel,
  momentArchiveRangeError,
  projectMomentArchive,
} from '../src/lib/couple-moment-archive.ts'

const coupleViewSource = readFileSync(new URL('../src/views/CoupleView.vue', import.meta.url), 'utf8')
const archiveComponentSource = readFileSync(new URL('../src/components/CoupleMomentArchive.vue', import.meta.url), 'utf8')

function moment(id, author, content, date, images = []) {
  return {
    id,
    author,
    content,
    images,
    created_at: date === null ? Number.NaN : new Date(`${date}T12:00:00`).getTime(),
  }
}

const fixture = [
  moment(1, 'Tangwz', '第一次 去海边散步', '2026-01-15', ['sunset.jpg']),
  moment(2, 'Lixq', '在海边看日落', '2026-01-20'),
  moment(3, 'Tangwz', '春天的花园', '2026-03-08', ['flower.jpg']),
  moment(4, 'Lixq', '五月旅行计划', '2026-05-02', ['map.jpg']),
  moment(5, 'Tangwz', '五月的雨', '2026-05-26'),
  moment(6, 'Lixq', '日期暂缺的旧记录', null),
]

function filters(patch = {}) {
  return { ...emptyMomentArchiveControls(), author: 'all', photosOnly: false, ...patch }
}

test('CoupleView wires one loaded-moment projection into archive controls and paging', () => {
  assert.match(coupleViewSource, /projectMomentArchive\(moments\.value/)
  assert.match(coupleViewSource, /<CoupleMomentArchive[\s\S]*?:projection="momentArchive"/)
  assert.match(coupleViewSource, /@reset="resetMomentArchive"/)
  assert.match(coupleViewSource, /const result = await coupleListMomentsPaged\(PAGE_SIZE\)/)
  assert.match(coupleViewSource, /const older = await coupleListMomentsPaged\(PAGE_SIZE, oldest\)/)
  assert.doesNotMatch(coupleViewSource, /coupleListMomentsPaged\([^\n]*(?:query|month|from|to)/)
  assert.match(coupleViewSource, /firstVisibleOlder = projectMomentArchive\(uniqueOlder/)
})

test('archive controls expose accessible local-only help, removable filters, and visible loaded range', () => {
  assert.match(archiveComponentSource, /:aria-describedby="`\$\{id\}-scope \$\{id\}-search-note`"/)
  assert.match(archiveComponentSource, /:aria-describedby="monthDescription"/)
  assert.match(archiveComponentSource, /props\.modelValue\.query\.trim\(\)\s*\?/)
  assert.match(archiveComponentSource, /role="group" aria-label="动态日期区间，包含端点当天" :aria-describedby="dateDescription"/)
  assert.match(archiveComponentSource, /按月份或日期查找/)
  assert.match(archiveComponentSource, /最近十二个命中月份/)
  assert.match(archiveComponentSource, /当前动态条件，点击可移除/)
  assert.match(archiveComponentSource, /role="status" aria-live="polite" aria-atomic="true"/)
  assert.match(archiveComponentSource, /跨度不表示每天都有记录或完整历史/)
  assert.match(archiveComponentSource, /月份数量沿用关键词、作者、照片和日期条件/)
  assert.match(archiveComponentSource, /还有更早记录未读取/)
  assert.match(archiveComponentSource, /forced-colors: active/)
  assert.match(archiveComponentSource, /:aria-busy="loading"/)
  assert.match(archiveComponentSource, /<p v-if="projection\.error"[^>]*class="archive-error" role="alert"/)
  assert.match(archiveComponentSource, /role="group" :aria-labelledby/)
})

test('empty controls default to newest-first and reset visibility reflects actual conditions', () => {
  const defaults = emptyMomentArchiveControls()
  assert.deepEqual(defaults, { query: '', month: '', from: '', to: '', order: 'newest' })
  assert.equal(hasMomentArchiveControls(defaults), false)
  assert.equal(hasMomentArchiveControls({ ...defaults, query: '   ' }), false)
  assert.equal(hasMomentArchiveControls({ ...defaults, order: 'oldest' }), true)
})

test('local archive day extraction uses local calendar date and safely rejects invalid timestamps', () => {
  const original = process.env.TZ
  process.env.TZ = 'America/New_York'
  try {
    const timestamp = new Date(2026, 0, 3, 0, 15).getTime()
    assert.equal(momentArchiveDay(timestamp), '2026-01-03')
    assert.equal(momentArchiveDay(Number.NaN), '')
    assert.equal(momentArchiveDay(Number.POSITIVE_INFINITY), '')
    assert.equal(momentArchiveDay('not-a-timestamp'), '')
  } finally {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  }
})

test('month projection uses real months and counts only active non-month conditions', () => {
  const result = projectMomentArchive(fixture, filters({
    author: 'tangwz',
    photosOnly: true,
    query: '春天',
  }))
  assert.deepEqual(result.months, [{ key: '2026-03', label: '2026 年 3 月', count: 1 }])
  assert.deepEqual(result.visible.map(item => item.id), [3])
  assert.equal(result.loadedCount, fixture.length)
  assert.equal(result.undatedCount, 1)
  assert.equal(result.firstDay, '2026-01-15')
  assert.equal(result.lastDay, '2026-05-26')
})

test('selecting a month narrows results without changing month option counts', () => {
  const allMonths = projectMomentArchive(fixture, filters())
  const selectedMonth = projectMomentArchive(fixture, filters({ month: '2026-05' }))
  assert.deepEqual(selectedMonth.visible.map(item => item.id), [5, 4])
  assert.deepEqual(selectedMonth.months, allMonths.months)
  assert.deepEqual(selectedMonth.months.map(item => [item.key, item.count]), [
    ['2026-05', 2],
    ['2026-03', 1],
    ['2026-01', 2],
  ])
})

test('inclusive date range combines with month and keeps range endpoints', () => {
  const result = projectMomentArchive(fixture, filters({
    from: '2026-01-20',
    to: '2026-05-02',
  }))
  assert.deepEqual(result.visible.map(item => item.id), [4, 3, 2])
  assert.deepEqual(result.months.map(item => [item.key, item.count]), [
    ['2026-05', 1],
    ['2026-03', 1],
    ['2026-01', 1],
  ])
  const monthAndRange = projectMomentArchive(fixture, filters({
    month: '2026-01',
    from: '2026-01-20',
    to: '2026-05-02',
  }))
  assert.deepEqual(monthAndRange.visible.map(item => item.id), [2])
})

test('a one-sided end date is inclusive and ignores the unknown-date sentinel', () => {
  const result = projectMomentArchive(fixture, filters({ to: '2026-01-20' }))
  assert.deepEqual(result.visible.map(item => item.id), [2, 1])
  assert.deepEqual(result.months.map(item => [item.key, item.count]), [['2026-01', 2]])
})

test('date range excludes records without usable local dates instead of guessing', () => {
  const result = projectMomentArchive(fixture, filters({ from: '2026-01-01' }))
  assert.deepEqual(result.visible.map(item => item.id), [5, 4, 3, 2, 1])
  assert.equal(result.undatedCount, 1)
})

test('search matches every literal normalized term only in public moment text', () => {
  const matching = projectMomentArchive(fixture, filters({ query: '第一次 海边' }))
  assert.deepEqual(matching.visible.map(item => item.id), [1])
  assert.deepEqual(projectMomentArchive(fixture, filters({ query: '海边' })).visible.map(item => item.id), [2, 1])
  const normalized = projectMomentArchive([
    moment(9, 'Lixq', 'ＡＢＣ　街道', '2026-02-01'),
  ], filters({ query: 'abc 街道' }))
  assert.deepEqual(normalized.visible.map(item => item.id), [9])
  assert.deepEqual(projectMomentArchive(fixture, filters({ query: '日落 山顶' })).visible, [])
})

test('search terms are literal, deduplicated, trimmed, normalized, and bounded by code points', () => {
  const rows = [moment(1, 'Tangwz', '花园里的白色小花', '2026-03-01')]
  const longRows = [moment(2, 'Lixq', '花'.repeat(120), '2026-03-02')]
  assert.equal(projectMomentArchive(rows, filters({ query: '花园 花园 小花' })).visible.length, 1)
  assert.equal(projectMomentArchive(rows, filters({ query: '.*' })).visible.length, 0)
  assert.equal(projectMomentArchive(longRows, filters({ query: '花'.repeat(121) })).visible.length, 1)
  assert.equal(projectMomentArchive(longRows, filters({ query: '花'.repeat(120) })).visible.length, 1)
})

test('author and photo filters compose with date, month and query filters', () => {
  const result = projectMomentArchive(fixture, filters({
    author: 'tangwz',
    photosOnly: true,
    query: '五月',
    from: '2026-05-01',
    to: '2026-05-31',
  }))
  assert.deepEqual(result.visible, [])
  const another = projectMomentArchive(fixture, filters({
    author: 'lixq',
    photosOnly: true,
    month: '2026-05',
  }))
  assert.deepEqual(another.visible.map(item => item.id), [4])
})

test('unknown dates stay visible without date filters and sort after dated moments', () => {
  const newest = projectMomentArchive(fixture, filters())
  assert.deepEqual(newest.visible.map(item => item.id), [5, 4, 3, 2, 1, 6])
  const oldest = projectMomentArchive(fixture, filters({ order: 'oldest' }))
  assert.deepEqual(oldest.visible.map(item => item.id), [1, 2, 3, 4, 5, 6])
  assert.deepEqual(projectMomentArchive(fixture, filters({ month: '2026-02' })).visible, [])
})

test('finite but unsupported timestamps follow unknown-date ordering in both directions', () => {
  const dated = moment(1, 'Tangwz', '有日期', '2026-05-04')
  const rows = [
    { ...dated, id: 2, created_at: Number.MAX_VALUE },
    dated,
    { ...dated, id: 3, created_at: new Date(10000, 0, 1).getTime() },
    { ...dated, id: 4, created_at: new Date(-1, 0, 1).getTime() },
  ]
  for (const order of ['newest', 'oldest']) {
    const result = projectMomentArchive(rows, filters({ order }))
    assert.deepEqual(result.visible.map(item => item.id), [1, 2, 3, 4])
    assert.equal(result.undatedCount, 3)
    assert.equal(result.firstDay, '2026-05-04')
    assert.equal(result.lastDay, '2026-05-04')
    assert.deepEqual(projectMomentArchive(rows, filters({ order, from: '2026-01-01' })).visible.map(item => item.id), [1])
  }
})

test('local date endpoints include the entire spring-forward and fall-back days', () => {
  const original = process.env.TZ
  process.env.TZ = 'America/New_York'
  try {
    for (const [month, day] of [[2, 8], [10, 1]]) {
      const start = new Date(2026, month, day)
      const end = new Date(2026, month, day + 1)
      const selected = momentArchiveDay(start.getTime())
      const rows = [start.getTime() - 1, start.getTime(), end.getTime() - 1, end.getTime()]
        .map((created_at, id) => ({ id, author: 'Tangwz', content: '', images: [], created_at }))
      const result = projectMomentArchive(rows, filters({ from: selected, to: selected, order: 'oldest' }))
      assert.deepEqual(result.visible.map(item => item.id), [1, 2])
    }
  } finally {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  }
})

test('invalid, reversed and impossible date/month controls fail closed with a clear error', () => {
  for (const controls of [
    { from: '2026-02-30' },
    { to: 'tomorrow' },
    { from: '2026-04-02', to: '2026-04-01' },
    { month: '2026-13' },
  ]) {
    const result = projectMomentArchive(fixture, filters(controls))
    assert.ok(result.error)
    assert.deepEqual(result.visible, [])
  }
  assert.equal(momentArchiveRangeError(filters({ from: '2024-02-29' })), '')
  assert.equal(momentArchiveRangeError(filters({ from: '2025-02-29' })), '开始日期无效，请重新选择。')
})

test('whitespace-only search does not hide content and search never examines author or image URLs', () => {
  const rows = [moment(1, 'secret-search-term', '只有正文命中', '2026-02-01', ['https://example.invalid/secret-search-term.jpg'])]
  assert.equal(projectMomentArchive(rows, filters({ query: '   \t ' })).visible.length, 1)
  assert.deepEqual(projectMomentArchive(rows, filters({ query: 'secret-search-term' })).visible, [])
  assert.deepEqual(projectMomentArchive(rows, filters({ query: '只有正文命中' })).visible.map(item => item.id), [1])
})

test('month labels are safe for valid and invalid keys', () => {
  assert.equal(momentArchiveMonthLabel('2026-09'), '2026 年 9 月')
  assert.equal(momentArchiveMonthLabel('2026-00'), '无效月份')
})

test('reordered equal timestamps retain source order and never mutate the source page', () => {
  const equal = [
    { ...moment(3, 'Tangwz', 'third', '2026-05-04'), created_at: 1_777_900_000_000 },
    { ...moment(1, 'Lixq', 'first', '2026-05-04'), created_at: 1_777_900_000_000 },
  ]
  const original = [...equal]
  const result = projectMomentArchive(equal, filters())
  assert.deepEqual(result.visible.map(item => item.id), [3, 1])
  assert.deepEqual(equal, original)
})
