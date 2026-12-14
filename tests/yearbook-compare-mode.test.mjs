import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const yearbookViewSource = readFileSync(resolve(ROOT, 'src/views/YearbookView.vue'), 'utf8')
const comparePanelSource = readFileSync(resolve(ROOT, 'src/components/yearbook/YearbookComparePanel.vue'), 'utf8')

test('YearbookView and YearbookComparePanel wire side-by-side compare mode and localStorage prefs', () => {
  assert.match(yearbookViewSource, /COMPARE_PREFS_KEY\s*=\s*['"]tangwz:yearbook-compare-prefs['"]/)
  assert.match(yearbookViewSource, /v-model:primary-year="year"/)
  assert.match(yearbookViewSource, /v-model:compare-year="compareYear"/)
  assert.match(yearbookViewSource, /v-model:diff-only="compareDiffOnly"/)
  assert.match(comparePanelSource, /仅看差异项/)
  assert.match(comparePanelSource, /is-diff-up/)
  assert.match(comparePanelSource, /is-diff-down/)
  assert.match(comparePanelSource, /yb-cmp-side-by-side/)
})

test('Yearbook side-by-side two-year comparison calculation, diff highlighting, and diff-only filter', () => {
  const sourceKeys = ['diary', 'daily', 'album', 'moment']
  const labels = { diary: '日记', daily: '日常', album: '照片夹', moment: '动态' }
  const items = [
    { source: 'diary', date: '2026-01-05' },
    { source: 'diary', date: '2026-02-05' },
    { source: 'diary', date: '2025-01-05' },
    { source: 'daily', date: '2026-03-01' },
    { source: 'daily', date: '2025-03-01' },
    { source: 'album', date: '2025-04-10' },
    { source: 'album', date: '2025-05-10' },
    { source: 'moment', date: '2026-06-01' },
  ]

  const countByYear = (year) => {
    const counts = { diary: 0, daily: 0, album: 0, moment: 0, total: 0 }
    for (const item of items) {
      if (Number(item.date.slice(0, 4)) === year) {
        counts[item.source] += 1
        counts.total += 1
      }
    }
    return counts
  }

  const buildRows = (yearA, yearB, diffOnly) => {
    const a = countByYear(yearA)
    const b = countByYear(yearB)
    const rows = [...sourceKeys, 'total'].map((key) => {
      const delta = a[key] - b[key]
      return {
        key,
        label: key === 'total' ? '总计' : labels[key],
        a: a[key],
        b: b[key],
        delta,
        deltaLabel: delta > 0 ? `+${delta}` : delta < 0 ? `${delta}` : '持平',
        diffClass: delta > 0 ? 'is-diff-up' : delta < 0 ? 'is-diff-down' : '',
      }
    })
    return diffOnly ? rows.filter((r) => r.delta !== 0) : rows
  }

  const allRows = buildRows(2026, 2025, false)
  assert.equal(allRows.length, 5)
  assert.deepEqual(
    allRows.map((r) => [r.key, r.a, r.b, r.deltaLabel, r.diffClass]),
    [
      ['diary', 2, 1, '+1', 'is-diff-up'],
      ['daily', 1, 1, '持平', ''],
      ['album', 0, 2, '-2', 'is-diff-down'],
      ['moment', 1, 0, '+1', 'is-diff-up'],
      ['total', 4, 4, '持平', ''],
    ],
  )

  const diffOnlyRows = buildRows(2026, 2025, true)
  assert.deepEqual(
    diffOnlyRows.map((r) => r.key),
    ['diary', 'album', 'moment'],
  )
})
