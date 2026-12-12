import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

const source = readFileSync(new URL('../src/lib/guestbook-hot.ts', import.meta.url), 'utf8')
const script = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText

const module = { exports: {} }
vm.runInNewContext(script, { module, exports: module.exports })
const {
  countMessageReactions,
  scoreGuestbookMessage,
  rankHotGuestbookMessages,
  rankActiveGuestbookAuthors,
  extractHotGuestbookTopics,
} = module.exports

const NOW = 1_700_000_000_000

test('countMessageReactions sums positive reaction counts for a message', () => {
  const reactions = {
    '10': {
      '❤️': { count: 3, reacted: true },
      '👍': { count: 2, reacted: false },
      '🎉': { count: 0, reacted: false },
    },
  }
  assert.equal(countMessageReactions(reactions, 10), 5)
  assert.equal(countMessageReactions(reactions, 99), 0)
  assert.equal(countMessageReactions(undefined, 10), 0)
})

test('rankHotGuestbookMessages ranks by engagement, pin status, length, and recency', () => {
  const messages = [
    { id: 1, nickname: 'A', content: 'hi', created_at: NOW - 30 * 86_400_000 },
    { id: 2, nickname: 'B', content: 'A very thoughtful and detailed message for the guestbook!', created_at: NOW - 2 * 86_400_000 },
    { id: 3, nickname: 'C', content: 'Popular', created_at: NOW - 10 * 86_400_000 },
    { id: 4, nickname: 'D', content: 'Pinned', created_at: NOW - 20 * 86_400_000 },
  ]
  const reactions = {
    '3': { '❤️': { count: 4, reacted: true } },
    '2': { '👍': { count: 1, reacted: false } },
  }

  const ranked = rankHotGuestbookMessages(messages, {
    reactions,
    pinnedIds: [4],
    nowMs: NOW,
    limit: 3,
  })

  assert.equal(ranked.length, 3)
  assert.deepEqual(
    ranked.map((item) => ({ id: item.message.id, rank: item.rank })),
    [
      { id: 3, rank: 1 },
      { id: 4, rank: 2 },
      { id: 2, rank: 3 },
    ],
  )
  assert.equal(ranked[0].reactionCount, 4)
  assert.equal(ranked[1].isPinned, true)
  assert.ok(scoreGuestbookMessage(messages[2], { reactions, nowMs: NOW }).score > 40)
})

test('guestbook hotlist v2 supports reply boost, timeRange filter, active authors, and hot topics', () => {
  const messages = [
    { id: 10, nickname: 'Alice', content: 'Old post [抱抱] #旅行', created_at: NOW - 45 * 86_400_000 },
    { id: 11, nickname: 'Bob', content: 'Recent post [抱抱] [比心] #旅行', created_at: NOW - 3 * 86_400_000 },
    { id: 12, nickname: 'Alice', content: 'Reply msg', created_at: NOW - 2 * 86_400_000, parent_id: 11 },
  ]
  const repliesByParent = new Map([[11, [messages[2]]]])
  const reactions = {
    '11': { '❤️': { count: 2, reacted: true } },
  }

  const recent7d = rankHotGuestbookMessages([messages[0], messages[1]], {
    reactions,
    repliesByParent,
    timeRange: '7d',
    nowMs: NOW,
  })
  assert.equal(recent7d.length, 1)
  assert.equal(recent7d[0].message.id, 11)
  assert.equal(recent7d[0].replyCount, 1)
  assert.ok(recent7d[0].badge.length > 0)

  const authors = rankActiveGuestbookAuthors(messages, reactions, 5)
  assert.equal(authors.length, 2)
  assert.ok(authors.some((a) => a.nickname === 'Alice' && a.messageCount === 2))
  assert.ok(authors.some((a) => a.nickname === 'Bob' && a.reactionReceived === 2))

  const topics = extractHotGuestbookTopics(messages, 5)
  assert.ok(topics.some((t) => t.topic === '[抱抱]' && t.count === 2))
  assert.ok(topics.some((t) => t.topic === '#旅行' && t.count === 2))
})
