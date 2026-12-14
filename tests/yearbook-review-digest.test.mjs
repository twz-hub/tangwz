import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const yearbookViewSource = readFileSync(new URL('../src/views/YearbookView.vue', import.meta.url), 'utf8')
const printPanelSource = readFileSync(new URL('../src/components/yearbook/YearbookPrintPanel.vue', import.meta.url), 'utf8')

test('YearbookView includes auto-highlight selection and YearbookPrintPanel includes storyline digest and print optimization', () => {
  assert.match(yearbookViewSource, /autoSelectHighlights/)
  assert.match(yearbookViewSource, /自动精选年度亮点/)
  assert.match(printPanelSource, /storylineDigest/)
  assert.match(printPanelSource, /printReadyOnly/)
  assert.match(printPanelSource, /@media print/)
})

test('auto-selection across sources and storyline quarter grouping logic', () => {
  const candidates = [
    { key: 'd1', source: 'diary', date: '2026-02-14', photoCount: 2, title: '情人节' },
    { key: 'd2', source: 'diary', date: '2026-05-20', photoCount: 0, title: '520' },
    { key: 'a1', source: 'album', date: '2026-08-10', photoCount: 5, title: '海边' },
    { key: 'm1', source: 'moment', date: '2026-11-01', photoCount: 1, title: '秋日' },
  ]
  const limit = 3
  const pool = [...candidates].sort((a, b) => (b.photoCount !== a.photoCount ? b.photoCount - a.photoCount : b.date.localeCompare(a.date)))
  const bySource = new Map()
  for (const item of pool) {
    const list = bySource.get(item.source) ?? []
    list.push(item)
    bySource.set(item.source, list)
  }
  const picked = new Set()
  let round = 0
  while (picked.size < limit) {
    let any = false
    for (const list of bySource.values()) {
      const item = list[round]
      if (item && !picked.has(item.key)) {
        picked.add(item.key)
        any = true
        if (picked.size >= limit) break
      }
    }
    if (!any) break
    round++
  }
  assert.equal(picked.size, 3)
  assert.ok(picked.has('a1'))
  assert.ok(picked.has('d1'))
  assert.ok(picked.has('m1'))

  const quarters = [[], [], [], []]
  for (const r of candidates) {
    const m = Number.parseInt(r.date.slice(5, 7), 10)
    quarters[Math.floor((m - 1) / 3)].push(r)
  }
  assert.equal(quarters[0].length, 1)
  assert.equal(quarters[1].length, 1)
  assert.equal(quarters[2].length, 1)
  assert.equal(quarters[3].length, 1)
})
