import assert from 'node:assert/strict'
import { test } from 'node:test'
import { groupJournalEntriesByMonth } from '../src/lib/nest-journal-index.ts'

const summary = (id, book, entry_date, title = `${book}-${id}`) => ({
  id, book, entry_date, title, mood: '', author: 'tangwz', created_at: 0, updated_at: 0,
  version: 1, photo_count: 0, excerpt: '',
})

test('monthly index merges books, sorts recent first and keeps duplicate pages once', () => {
  const groups = groupJournalEntriesByMonth([
    summary(4, 'album', '2026-11-20'),
    summary(5, 'diary', '2026-11-20'),
    summary(4, 'album', '2026-11-20', 'duplicate'),
    summary(1, 'daily', '2026-10-31'),
    summary(2, 'diary', '2025-01-02'),
  ])

  assert.deepEqual(groups.map(({ month, label }) => [month, label]), [
    ['2026-11', '2026年11月'],
    ['2026-10', '2026年10月'],
    ['2025-01', '2025年1月'],
  ])
  assert.deepEqual(groups[0].entries.map(({ id, book }) => [book, id]), [['diary', 5], ['album', 4]])
  assert.deepEqual(groups.map(({ entries }) => entries.length), [2, 1, 1])
})

test('an empty journal produces no month groups', () => {
  assert.deepEqual(groupJournalEntriesByMonth([]), [])
})
