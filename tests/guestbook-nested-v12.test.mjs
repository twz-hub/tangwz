import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildGuestbookThreadTree,
  buildReplyChainBreadcrumb,
  flattenThreadReplies,
  formatThreadMentionSummary,
  summarizeThreadMentions,
} from '../src/lib/guestbook-replies.ts'

function msg(id, nickname, content, created_at, parent_id = null) {
  return { id, nickname, content, created_at, parent_id }
}

test('buildReplyChainBreadcrumb builds full chain and truncates middle nodes when exceeding maxSteps', () => {
  const messages = [
    msg(1, '楼主', '主楼', 100),
    msg(2, 'Alice', '一级', 200, 1),
    msg(3, 'Bob', '二级', 300, 2),
    msg(4, 'Charlie', '三级', 400, 3),
    msg(5, '  ', '四级匿名', 500, 4),
  ]

  assert.equal(
    buildReplyChainBreadcrumb(messages, 3, 4),
    '楼主 → Alice → Bob',
  )
  assert.equal(
    buildReplyChainBreadcrumb(messages, 5, 3),
    '楼主 → … → Charlie → 匿名',
  )
  assert.equal(buildReplyChainBreadcrumb(messages, 5, 1), '匿名')
  assert.equal(buildReplyChainBreadcrumb(messages, 999, 4), '')
  assert.equal(buildReplyChainBreadcrumb(messages, 3, 0), '')
})

test('summarizeThreadMentions and formatThreadMentionSummary aggregate @mentions and reply targets', () => {
  const messages = [
    msg(1, '楼主', '主楼', 100),
    msg(2, 'Alice', '回复主楼 @Bob', 200, 1),
    msg(3, 'Bob', '回复Alice @Alice 你好', 210, 2),
    msg(4, 'Charlie', '再提到 @Alice 和 @Bob！', 220, 1),
    msg(5, 'Dave', '继续 @Alice', 230, 3),
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const flattened = flattenThreadReplies(tree)

  const mentions = summarizeThreadMentions(flattened, 3)
  assert.deepEqual(mentions, [
    { nickname: 'Alice', mentionCount: 3 },
    { nickname: 'Bob', mentionCount: 3 },
    { nickname: '楼主', mentionCount: 2 },
  ])
  assert.equal(
    formatThreadMentionSummary(flattened, 2),
    '常被提及：@Alice(3) · @Bob(3)',
  )
  assert.equal(formatThreadMentionSummary([], 3), '')
  assert.deepEqual(summarizeThreadMentions(flattened, 0), [])
})
