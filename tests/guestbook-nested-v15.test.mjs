import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildGuestbookThreadTree,
  countRecentReplies,
  flattenThreadReplies,
  formatRecentRepliesBadge,
  formatThreadParticipantOverview,
  summarizeThreadParticipants,
} from '../src/lib/guestbook-replies.ts'

function msg(id, nickname, content, created_at, parent_id = null) {
  return { id, nickname, content, created_at, parent_id }
}

test('formatThreadParticipantOverview formats participant summary and respects maxVisible', () => {
  assert.equal(formatThreadParticipantOverview([]), '')

  const messages = [
    msg(1, '楼主', '主楼', 100),
    msg(2, 'Alice', 'r1', 200, 1),
    msg(3, 'Alice', 'r2', 300, 1),
    msg(4, 'Bob', 'r3', 400, 2),
    msg(5, 'Charlie', 'r4', 500, 1),
    msg(6, 'Dave', 'r5', 600, 1),
  ]
  const stats = summarizeThreadParticipants(messages, 1)

  assert.equal(
    formatThreadParticipantOverview(stats, 3),
    'Alice(2)、Bob(1)、Charlie(1) 等 4 人',
  )
  assert.equal(
    formatThreadParticipantOverview(stats, 5),
    'Alice(2)、Bob(1)、Charlie(1)、Dave(1)',
  )
  assert.equal(formatThreadParticipantOverview(stats, 0), 'Alice(2) 等 4 人')
})

test('countRecentReplies counts replies within window and handles edge cases', () => {
  const now = 1_000_000_000
  const hour = 60 * 60 * 1000
  const messages = [
    msg(1, '楼主', '主楼', now - 48 * hour),
    msg(2, 'Alice', 'old', now - 25 * hour, 1),
    msg(3, 'Bob', 'recent1', now - 2 * hour, 1),
    msg(4, 'Charlie', 'recent2', now, 3),
    msg(5, 'Future', 'future', now + hour, 1),
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const flattened = flattenThreadReplies(tree)

  assert.equal(countRecentReplies(flattened, now, 24 * hour), 2)
  assert.equal(countRecentReplies(flattened, now, 0), 0)
  assert.equal(countRecentReplies([], now, 24 * hour), 0)
})

test('formatRecentRepliesBadge formats positive counts and hides non-positive counts', () => {
  assert.equal(formatRecentRepliesBadge(0), '')
  assert.equal(formatRecentRepliesBadge(-3), '')
  assert.equal(formatRecentRepliesBadge(1), '近24h +1')
  assert.equal(formatRecentRepliesBadge(5), '近24h +5')
})
