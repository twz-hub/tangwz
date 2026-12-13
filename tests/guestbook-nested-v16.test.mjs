import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildGuestbookThreadTree,
  computeThreadDepthSpan,
  countUnreadRepliesByDepth,
  flattenThreadReplies,
  formatUnreadRepliesBadge,
} from '../src/lib/guestbook-replies.ts'

function msg(id, nickname, content, created_at, parent_id = null) {
  return { id, nickname, content, created_at, parent_id }
}

test('countUnreadRepliesByDepth splits direct and nested unread replies', () => {
  const base = 1_700_000_000_000
  const messages = [
    msg(1, '楼主', '主楼', base + 100),
    msg(2, 'Alice', 'read direct', base + 200, 1),
    msg(3, 'Bob', 'unread direct', base + 400, 1),
    msg(4, 'Charlie', 'unread nested', base + 500, 2),
    msg(5, 'Dave', 'unread deep nested', base + 600, 4),
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const flattened = flattenThreadReplies(tree)

  assert.deepEqual(countUnreadRepliesByDepth(flattened, base + 300), {
    direct: 1,
    nested: 2,
  })
  assert.deepEqual(countUnreadRepliesByDepth(flattened, null), {
    direct: 0,
    nested: 0,
  })
  assert.deepEqual(countUnreadRepliesByDepth([], base + 300), {
    direct: 0,
    nested: 0,
  })
})

test('formatUnreadRepliesBadge formats unread counts and nested breakdown', () => {
  assert.equal(formatUnreadRepliesBadge(0), '')
  assert.equal(formatUnreadRepliesBadge(-2), '')
  assert.equal(formatUnreadRepliesBadge(2, { direct: 2, nested: 0 }), '未读 2')
  assert.equal(
    formatUnreadRepliesBadge(3, { direct: 1, nested: 2 }),
    '未读 3（含 2 楼中楼）',
  )
})

test('computeThreadDepthSpan calculates maxDepth and deepBranchCount', () => {
  assert.deepEqual(computeThreadDepthSpan([]), {
    maxDepth: 0,
    deepBranchCount: 0,
  })

  const messages = [
    msg(1, '楼主', '主楼', 100),
    msg(2, 'Alice', 'd1', 200, 1),
    msg(3, 'Bob', 'd2', 300, 2),
    msg(4, 'Charlie', 'd3', 400, 3),
    msg(5, 'Dave', 'd1-b', 500, 1),
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const flattened = flattenThreadReplies(tree)

  assert.deepEqual(computeThreadDepthSpan(flattened), {
    maxDepth: 3,
    deepBranchCount: 2,
  })
})
