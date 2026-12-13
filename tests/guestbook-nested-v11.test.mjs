import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildGuestbookThreadTree,
  buildParticipantReplyChainDigest,
  flattenThreadReplies,
  formatCollapsedBranchSummary,
  summarizeCollapsedBranches,
} from '../src/lib/guestbook-replies.ts'

function msg(id, nickname, content, created_at, parent_id = null) {
  return { id, nickname, content, created_at, parent_id }
}

test('summarizeCollapsedBranches returns zero counts when no branches are collapsed', () => {
  const messages = [
    msg(1, '楼主', '主楼', 100),
    msg(2, 'Alice', '一级回复', 200, 1),
    msg(3, 'Bob', '二级回复', 300, 2),
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const flattened = flattenThreadReplies(tree)
  const summary = summarizeCollapsedBranches(flattened)
  assert.deepEqual(summary, {
    collapsedBranchCount: 0,
    hiddenReplyCount: 0,
    hiddenAuthors: [],
  })
  assert.equal(formatCollapsedBranchSummary(flattened), '')
})

test('summarizeCollapsedBranches and formatCollapsedBranchSummary aggregate collapsed branches and deduplicate authors', () => {
  const messages = [
    msg(1, '楼主', '主楼', 100),
    msg(2, 'Alice', '分支A', 200, 1),
    msg(3, 'Bob', '分支A-1', 210, 2),
    msg(4, 'Charlie', '分支A-2', 220, 3),
    msg(5, '', '匿名分支B', 300, 1),
    msg(6, 'Dave', '分支B-1', 310, 5),
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const flattened = flattenThreadReplies(tree, {
    collapseIds: new Set([2, 5]),
  })
  const summary = summarizeCollapsedBranches(flattened)
  assert.equal(summary.collapsedBranchCount, 2)
  assert.equal(summary.hiddenReplyCount, 3)
  assert.deepEqual(summary.hiddenAuthors, ['Alice', '匿名'])
  assert.equal(
    formatCollapsedBranchSummary(flattened),
    '已折叠 2 个分支 · 隐藏 3 条回复',
  )
})

test('buildParticipantReplyChainDigest ranks active participants and respects maxParticipants', () => {
  const messages = [
    msg(1, '楼主', '主楼', 100),
    msg(2, 'Alice', 'r1', 200, 1),
    msg(3, 'Bob', 'r2', 210, 1),
    msg(4, 'Alice', 'r3', 220, 3),
    msg(5, 'Alice', 'r4', 230, 1),
    msg(6, 'Bob', 'r5', 240, 2),
    msg(7, 'Charlie', 'r6', 250, 1),
    msg(8, '   ', 'r7', 260, 1),
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const flattened = flattenThreadReplies(tree)
  assert.equal(
    buildParticipantReplyChainDigest(flattened, 2),
    '活跃回复：Alice(3) · Bob(2)',
  )
  assert.equal(
    buildParticipantReplyChainDigest(flattened, 4),
    '活跃回复：Alice(3) · Bob(2) · Charlie(1) · 匿名(1)',
  )
  assert.equal(buildParticipantReplyChainDigest([], 3), '')
  assert.equal(buildParticipantReplyChainDigest(flattened, 0), '')
})
