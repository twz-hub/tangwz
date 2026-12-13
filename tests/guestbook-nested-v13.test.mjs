import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildGuestbookThreadTree,
  flattenThreadReplies,
  formatThreadActivityBadge,
  paginateFlattenedReplies,
  summarizeThreadActivityWindow,
} from '../src/lib/guestbook-replies.ts'

function msg(id, nickname, content, created_at, parent_id = null) {
  return { id, nickname, content, created_at, parent_id }
}

test('paginateFlattenedReplies slices pages and clamps out-of-range page numbers', () => {
  const messages = [
    msg(1, '楼主', '主楼', 100),
    msg(2, 'Alice', '一楼', 200, 1),
    msg(3, 'Bob', '二楼', 300, 1),
    msg(4, 'Charlie', '三楼', 400, 2),
    msg(5, 'Dave', '四楼', 500, 1),
    msg(6, 'Eve', '五楼', 600, 3),
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const flattened = flattenThreadReplies(tree)

  const page1 = paginateFlattenedReplies(flattened, 1, 2)
  assert.equal(page1.page, 1)
  assert.equal(page1.totalPages, 3)
  assert.equal(page1.totalItems, 5)
  assert.equal(page1.hasMore, true)
  assert.deepEqual(page1.items.map((item) => item.message.id), [2, 4])

  const page3 = paginateFlattenedReplies(flattened, 99, 2)
  assert.equal(page3.page, 3)
  assert.equal(page3.hasMore, false)
  assert.deepEqual(page3.items.map((item) => item.message.id), [5])

  const emptyPage = paginateFlattenedReplies([], 2, 5)
  assert.equal(emptyPage.page, 1)
  assert.equal(emptyPage.totalPages, 1)
  assert.equal(emptyPage.hasMore, false)
  assert.deepEqual(emptyPage.items, [])
})

test('summarizeThreadActivityWindow and formatThreadActivityBadge compute recent activity', () => {
  const now = 1_700_000_000_000
  const hour = 3_600_000
  const messages = [
    msg(1, '楼主', '主楼', now - 48 * hour),
    msg(2, 'Alice', '旧回复', now - 30 * hour, 1),
    msg(3, 'Bob', '新回复1', now - 5 * hour, 1),
    msg(4, 'Alice', '新回复2', now - 2 * hour, 3),
    msg(5, '  ', '匿名新回复', now - hour, 1),
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const flattened = flattenThreadReplies(tree)

  const summary = summarizeThreadActivityWindow(flattened, 24 * hour, now)
  assert.deepEqual(summary, {
    totalReplies: 4,
    recentReplies: 3,
    activeAuthors: 3,
    latestReplyAt: now - hour,
    isActive: true,
  })
  assert.equal(formatThreadActivityBadge(summary), '近期 3 条回复 · 3 人参与')

  const stale = summarizeThreadActivityWindow(flattened, 1000, now)
  assert.equal(stale.isActive, false)
  assert.equal(stale.recentReplies, 0)
  assert.equal(formatThreadActivityBadge(stale), '')

  const empty = summarizeThreadActivityWindow([], 24 * hour, now)
  assert.equal(empty.latestReplyAt, null)
  assert.equal(empty.isActive, false)
})
