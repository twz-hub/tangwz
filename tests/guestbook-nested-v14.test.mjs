import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildBranchShareSnippet,
  buildGuestbookThreadTree,
  findMatchingReplyIds,
  flattenThreadReplies,
  formatThreadMatchBadge,
  resolveMatchNavigationIndex,
} from '../src/lib/guestbook-replies.ts'

function msg(id, nickname, content, created_at, parent_id = null) {
  return { id, nickname, content, created_at, parent_id }
}

test('findMatchingReplyIds matches nickname or content case-insensitively', () => {
  const messages = [
    msg(1, '楼主', '主楼', 100),
    msg(2, 'Alice', 'Hello World', 200, 1),
    msg(3, 'Bob', 'Reply to alice', 300, 1),
    msg(4, 'Charlie', 'unrelated text', 400, 2),
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const flattened = flattenThreadReplies(tree)

  assert.deepEqual(findMatchingReplyIds(flattened, '  ALICE '), [2, 3])
  assert.deepEqual(findMatchingReplyIds(flattened, 'world'), [2])
  assert.deepEqual(findMatchingReplyIds(flattened, '   '), [])
  assert.deepEqual(findMatchingReplyIds(flattened, 'not-found'), [])
})

test('resolveMatchNavigationIndex cycles prev and next and formatThreadMatchBadge formats counts', () => {
  const matchIds = [10, 20, 30]

  assert.deepEqual(resolveMatchNavigationIndex(matchIds, null, 'next'), {
    targetId: 10,
    index: 0,
    total: 3,
  })
  assert.deepEqual(resolveMatchNavigationIndex(matchIds, null, 'prev'), {
    targetId: 30,
    index: 2,
    total: 3,
  })
  assert.deepEqual(resolveMatchNavigationIndex(matchIds, 30, 'next'), {
    targetId: 10,
    index: 0,
    total: 3,
  })
  assert.deepEqual(resolveMatchNavigationIndex(matchIds, 10, 'prev'), {
    targetId: 30,
    index: 2,
    total: 3,
  })
  assert.deepEqual(resolveMatchNavigationIndex([], 10, 'next'), {
    targetId: null,
    index: -1,
    total: 0,
  })

  assert.equal(formatThreadMatchBadge(0, -1), '')
  assert.equal(formatThreadMatchBadge(3, -1), '命中 3 条')
  assert.equal(formatThreadMatchBadge(3, 1), '命中 3 条 · 2/3')
})

test('buildBranchShareSnippet builds ancestor chain and truncates cleanly', () => {
  const root = msg(1, '楼主', '今天天气真好', 100)
  const messages = [
    root,
    msg(2, 'Alice', '确实不错', 200, 1),
    msg(3, 'Bob', '适合出去散步', 300, 2),
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const flattened = flattenThreadReplies(tree)

  const full = buildBranchShareSnippet(root, flattened, 3, 240)
  assert.equal(full, '[主楼] 楼主: 今天天气真好\n↳ Alice: 确实不错\n↳ Bob: 适合出去散步')

  const truncated = buildBranchShareSnippet(root, flattened, 3, 24)
  assert.equal(truncated.endsWith('…'), true)
  assert.equal(truncated.length <= 24, true)

  assert.equal(buildBranchShareSnippet(root, flattened, 999), '')
})
