import assert from 'node:assert/strict'
import test from 'node:test'

import {
  countUnreadGuestbookReplies,
  filterFeaturedMessages,
  markAllGuestbookRepliesRead,
  toggleFeaturedMessage,
} from '../src/lib/guestbook-replies.ts'

const sampleMessages = [
  { id: 1, nickname: 'A', content: '第一条留言', created_at: 1000, parent_id: null },
  { id: 2, nickname: 'B', content: '第二条留言', created_at: 2000, parent_id: null },
  { id: 3, nickname: 'C', content: '回复第一条', created_at: 3000, parent_id: 1 },
  { id: 4, nickname: 'D', content: '回复第二条', created_at: 4000, parent_id: 2 },
]

test('toggleFeaturedMessage adds and removes message ids cleanly', () => {
  const added = toggleFeaturedMessage([], 1)
  assert.deepEqual(added, [1])
  const addedSecond = toggleFeaturedMessage(added, 2)
  assert.deepEqual(addedSecond, [1, 2])
  const removed = toggleFeaturedMessage(addedSecond, 1)
  assert.deepEqual(removed, [2])
})

test('filterFeaturedMessages returns only featured messages', () => {
  const filtered = filterFeaturedMessages(sampleMessages, [2, 4])
  assert.deepEqual(
    filtered.map((item) => item.id),
    [2, 4],
  )
})

test('countUnreadGuestbookReplies and markAllGuestbookRepliesRead track notification state', () => {
  assert.equal(countUnreadGuestbookReplies(sampleMessages, [], true), 2)
  assert.equal(countUnreadGuestbookReplies(sampleMessages, [3], true), 1)
  assert.equal(countUnreadGuestbookReplies(sampleMessages, [3], false), 0)

  const readIds = markAllGuestbookRepliesRead(sampleMessages)
  assert.deepEqual(readIds, [3, 4])
  assert.equal(countUnreadGuestbookReplies(sampleMessages, readIds, true), 0)
})
