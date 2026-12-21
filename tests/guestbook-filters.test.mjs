import assert from 'node:assert/strict'
import test from 'node:test'

import { selectVisibleGuestbookThreads } from '../src/lib/guestbook-filters.ts'

const message = (id, parent_id = null) => ({
  id,
  nickname: `author-${id}`,
  content: `content-${id}`,
  created_at: id,
  parent_id,
})

test('moderation keeps hidden roots and their descendants out without reparenting branches', () => {
  const root = message(1)
  const hiddenReply = message(2, 1)
  const childOfHidden = message(3, 2)
  const visibleReply = message(4, 1)
  const hiddenRoot = message(5)
  const replyToHiddenRoot = message(6, 5)

  const visible = selectVisibleGuestbookThreads({
    topLevel: [root, hiddenRoot],
    repliesByParent: { 1: [hiddenReply, childOfHidden, visibleReply], 5: [replyToHiddenRoot] },
  }, item => ![2, 3, 5, 6].includes(item.id))

  assert.deepEqual(visible.topLevel.map(item => item.id), [1])
  assert.deepEqual(visible.messages.map(item => item.id), [1, 4])
  assert.deepEqual(visible.repliesByParent[1].map(item => item.id), [4])
  assert.equal(visible.repliesByParent[5], undefined)
})

test('visible replies retain their root grouping and chronological input order', () => {
  const root = message(1)
  const later = message(3, 1)
  const earlier = message(2, 1)
  const visible = selectVisibleGuestbookThreads({
    topLevel: [root],
    repliesByParent: { 1: [earlier, later] },
  }, () => true)

  assert.deepEqual(visible.topLevel.map(item => item.id), [1])
  assert.deepEqual(visible.repliesByParent[1].map(item => item.id), [2, 3])
  assert.deepEqual(visible.messages.map(item => item.id), [1, 2, 3])
})
