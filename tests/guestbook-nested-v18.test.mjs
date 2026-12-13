import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildGuestbookThreadTree,
  computeThreadReplyDensity,
  filterFlattenedRepliesByParticipant,
  flattenThreadReplies,
  formatReplyMentionStatsLabel,
  summarizeReplyMentionStats,
} from '../src/lib/guestbook-replies.ts'

function msg(id, nickname, content, created_at, parent_id = null) {
  return { id, nickname, content, created_at, parent_id }
}

test('summarizeReplyMentionStats and formatReplyMentionStatsLabel rank mention targets', () => {
  const messages = [
    msg(1, '楼主', '主楼', 100),
    msg(2, 'Alice', 'd1', 200, 1),
    msg(3, 'Bob', 'd2 to Alice', 300, 2),
    msg(4, 'Charlie', 'd2 to Alice again', 400, 2),
    msg(5, 'Dave', 'd1 to root', 500, 1),
    msg(6, 'Eve', 'd3 to Bob', 600, 3),
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const flattened = flattenThreadReplies(tree)

  const stats = summarizeReplyMentionStats(flattened)
  assert.deepEqual(stats, [
    { target: '楼主', count: 2 },
    { target: 'Alice', count: 2 },
    { target: 'Bob', count: 1 },
  ])
  assert.equal(
    formatReplyMentionStatsLabel(stats, 2),
    '常被回复：楼主 (2)、Alice (2)',
  )
  assert.equal(formatReplyMentionStatsLabel([], 3), '')
  assert.equal(formatReplyMentionStatsLabel(stats, 0), '')
})

test('computeThreadReplyDensity summarizes reply count, unique authors, and time span', () => {
  assert.deepEqual(computeThreadReplyDensity([]), {
    totalReplies: 0,
    uniqueAuthors: 0,
    earliestAt: null,
    latestAt: null,
    spanSeconds: 0,
  })

  const messages = [
    msg(1, '楼主', '主楼', 100),
    msg(2, 'Alice', 'r1', 200, 1),
    msg(3, 'Bob', 'r2', 350, 2),
    msg(4, 'Alice', 'r3', 500, 3),
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const flattened = flattenThreadReplies(tree)

  assert.deepEqual(computeThreadReplyDensity(flattened), {
    totalReplies: 3,
    uniqueAuthors: 2,
    earliestAt: 200,
    latestAt: 500,
    spanSeconds: 300,
  })
})

test('filterFlattenedRepliesByParticipant matches author or mention target case-insensitively', () => {
  const messages = [
    msg(1, '楼主', '主楼', 100),
    msg(2, 'Alice', 'r1', 200, 1),
    msg(3, 'Bob', 'r2 to Alice', 300, 2),
    msg(4, 'Charlie', 'r3 to Bob', 400, 3),
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const flattened = flattenThreadReplies(tree)

  const aliceRelated = filterFlattenedRepliesByParticipant(flattened, ' alice ')
  assert.deepEqual(
    aliceRelated.map((item) => item.message.id),
    [2, 3],
  )

  const all = filterFlattenedRepliesByParticipant(flattened, '   ')
  assert.deepEqual(
    all.map((item) => item.message.id),
    [2, 3, 4],
  )
})
