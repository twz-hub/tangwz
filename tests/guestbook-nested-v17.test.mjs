import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildGuestbookThreadTree,
  collectReplyMentions,
  flattenThreadReplies,
  formatCollapsedOverviewLabel,
  sortRepliesByDepthAndTime,
  summarizeCollapsedBranchOverview,
} from '../src/lib/guestbook-replies.ts'

function msg(id, nickname, content, created_at, parent_id = null) {
  return { id, nickname, content, created_at, parent_id }
}

test('summarizeCollapsedBranchOverview and formatCollapsedOverviewLabel summarize collapsed branches', () => {
  const messages = [
    msg(1, '楼主', '主楼', 100),
    msg(2, 'Alice', 'branch A', 200, 1),
    msg(3, 'Bob', 'A-1', 300, 2),
    msg(4, 'Charlie', 'A-2', 400, 3),
    msg(5, 'Dave', 'branch B', 500, 1),
    msg(6, 'Eve', 'B-1', 600, 5),
  ]
  const tree = buildGuestbookThreadTree(messages, 1)

  const expanded = flattenThreadReplies(tree)
  assert.deepEqual(summarizeCollapsedBranchOverview(expanded), {
    collapsedBranchCount: 0,
    totalHiddenReplies: 0,
  })
  assert.equal(formatCollapsedOverviewLabel({ collapsedBranchCount: 0, totalHiddenReplies: 0 }), '')

  const collapsed = flattenThreadReplies(tree, { collapseIds: new Set([2, 5]) })
  const overview = summarizeCollapsedBranchOverview(collapsed)
  assert.deepEqual(overview, {
    collapsedBranchCount: 2,
    totalHiddenReplies: 3,
  })
  assert.equal(
    formatCollapsedOverviewLabel(overview),
    '已折叠 2 处分支（共 3 条回复）',
  )
})

test('collectReplyMentions returns unique reply target nicknames in order', () => {
  const messages = [
    msg(1, '楼主', '主楼', 100),
    msg(2, 'Alice', 'd1', 200, 1),
    msg(3, 'Bob', 'd2 to Alice', 300, 2),
    msg(4, 'Charlie', 'd2 to Alice again', 400, 2),
    msg(5, 'Dave', 'd3 to Bob', 500, 3),
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const flattened = flattenThreadReplies(tree)

  assert.deepEqual(collectReplyMentions(flattened), ['楼主', 'Alice', 'Bob'])
  assert.deepEqual(collectReplyMentions([]), [])
})

test('sortRepliesByDepthAndTime orders by depth then created_at then id without mutating input', () => {
  const messages = [
    msg(1, '楼主', '主楼', 100),
    msg(2, 'Alice', 'd1-early', 200, 1),
    msg(3, 'Bob', 'd2-early', 250, 2),
    msg(4, 'Charlie', 'd1-late', 300, 1),
    msg(5, 'Dave', 'd3', 350, 3),
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const flattened = flattenThreadReplies(tree)
  const originalOrder = flattened.map((item) => item.message.id)

  const sorted = sortRepliesByDepthAndTime(flattened)
  assert.deepEqual(
    sorted.map((item) => [item.depth, item.message.id]),
    [
      [1, 2],
      [1, 4],
      [2, 3],
      [3, 5],
    ],
  )
  assert.deepEqual(
    flattened.map((item) => item.message.id),
    originalOrder,
  )
})
