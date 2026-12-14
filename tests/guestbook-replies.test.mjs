import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

const source = readFileSync(new URL('../src/lib/guestbook-replies.ts', import.meta.url), 'utf8')
const script = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText

const module = { exports: {} }
vm.runInNewContext(script, { module, exports: module.exports })
const {
  groupGuestbookReplies,
  getRepliesFor,
  countRepliesFor,
  buildGuestbookThreadTree,
  flattenThreadReplies,
  inspectThreadModeration,
  buildCollapsedBranchPreview,
  findThreadReplyAnchor,
  buildThreadNotificationTargets,
  summarizeThreadActivityBuckets,
  partitionReadAndUnreadReplies,
  findFirstUnreadReply,
  computeThreadReadingProgress,
  markThreadReadCursor,
} = module.exports

test('groupGuestbookReplies separates top-level messages and sorts replies chronologically', () => {
  const messages = [
    { id: 1, nickname: 'A', content: 'top 1', created_at: 1000 },
    { id: 2, nickname: 'B', content: 'reply 2', created_at: 3000, parent_id: 1 },
    { id: 3, nickname: 'C', content: 'reply 1', created_at: 2000, parent_id: 1 },
    { id: 4, nickname: 'D', content: 'top 2', created_at: 4000, parent_id: null },
  ]

  const { topLevel, repliesByParent } = groupGuestbookReplies(messages)
  assert.deepEqual(
    Array.from(topLevel.map((m) => m.id)),
    [1, 4],
  )
  assert.deepEqual(
    Array.from(getRepliesFor(repliesByParent, 1).map((m) => m.id)),
    [3, 2],
  )
  assert.equal(countRepliesFor(repliesByParent, 1), 2)
  assert.equal(countRepliesFor(repliesByParent, 4), 0)
})

test('groupGuestbookReplies flattens nested reply-to-reply under root thread', () => {
  const messages = [
    { id: 10, nickname: 'Root', content: 'root', created_at: 100 },
    { id: 11, nickname: 'R1', content: 'first', created_at: 200, parent_id: 10 },
    { id: 12, nickname: 'R2', content: 'second', created_at: 300, parent_id: 11 },
  ]

  const { topLevel, repliesByParent } = groupGuestbookReplies(messages)
  assert.deepEqual(
    Array.from(topLevel.map((m) => m.id)),
    [10],
  )
  assert.deepEqual(
    Array.from(getRepliesFor(repliesByParent, 10).map((m) => m.id)),
    [11, 12],
  )
})

test('groupGuestbookReplies treats orphan replies as top-level messages', () => {
  const messages = [
    { id: 20, nickname: 'Orphan', content: 'missing parent', created_at: 500, parent_id: 999 },
    { id: 21, nickname: 'Self', content: 'self parent', created_at: 600, parent_id: 21 },
  ]

  const { topLevel, repliesByParent } = groupGuestbookReplies(messages)
  assert.deepEqual(
    Array.from(topLevel.map((m) => m.id)),
    [20, 21],
  )
  assert.deepEqual({ ...repliesByParent }, {})
})

test('inspectThreadModeration flags excessive mentions, duplicates, and spam keywords', () => {
  const messages = [
    { id: 1, nickname: 'OP', content: '主楼', created_at: 100 },
    { id: 2, nickname: 'Alice', content: '正常回复 @OP', created_at: 200, parent_id: 1 },
    { id: 3, nickname: 'Bob', content: '@A @B @C 刷屏广告', created_at: 300, parent_id: 1 },
    { id: 4, nickname: 'Alice', content: '正常回复 @OP', created_at: 400, parent_id: 1 },
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const flat = flattenThreadReplies(tree)
  const report = inspectThreadModeration(flat, { maxMentions: 2, spamKeywords: ['广告'] })

  assert.equal(report.totalChecked, 3)
  assert.equal(report.flaggedCount, 2)
  assert.deepEqual(Array.from(report.flaggedItems[0].flags), ['excessive_mentions', 'spam_suspect'])
  assert.deepEqual(Array.from(report.flaggedItems[1].flags), ['duplicate'])
})

test('buildCollapsedBranchPreview and findThreadReplyAnchor work on nested threads', () => {
  const messages = [
    { id: 1, nickname: 'OP', content: '主楼', created_at: 100 },
    { id: 2, nickname: 'Alice', content: '一楼', created_at: 200, parent_id: 1 },
    { id: 3, nickname: 'Bob', content: '二楼', created_at: 300, parent_id: 2 },
    { id: 4, nickname: 'Carol', content: '三楼', created_at: 400, parent_id: 3 },
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const preview = buildCollapsedBranchPreview(tree[0])
  assert.equal(preview.hiddenCount, 2)
  assert.deepEqual(Array.from(preview.hiddenAuthors), ['Bob', 'Carol'])
  assert.match(preview.previewLabel, /已折叠 2 条回复/)

  const flat = flattenThreadReplies(tree)
  assert.equal(findThreadReplyAnchor(flat, '#2F')?.message.id, 3)
  assert.equal(findThreadReplyAnchor(flat, 4)?.floorNumber, 3)
  assert.equal(findThreadReplyAnchor(flat, 'unknown'), null)
})

test('buildThreadNotificationTargets deduplicates recipients and excludes self', () => {
  const messages = [
    { id: 1, nickname: 'OP', content: '主楼', created_at: 100 },
    { id: 2, nickname: 'Alice', content: '一楼', created_at: 200, parent_id: 1 },
    { id: 3, nickname: 'Bob', content: '回复 @Alice 和 @Carol @Bob', created_at: 300, parent_id: 2 },
  ]
  const targets = buildThreadNotificationTargets(messages, 3)
  assert.ok(targets)
  assert.equal(targets.parentAuthor, 'Alice')
  assert.equal(targets.rootAuthor, 'OP')
  assert.deepEqual(Array.from(targets.mentionedAuthors), ['Alice', 'Carol'])
  assert.deepEqual(Array.from(targets.notifyRecipients), ['Alice', 'OP', 'Carol'])
  assert.equal(buildThreadNotificationTargets(messages, 999), null)
})

test('summarizeThreadActivityBuckets groups replies into chronological time buckets', () => {
  const messages = [
    { id: 1, nickname: 'OP', content: '主楼', created_at: 0 },
    { id: 2, nickname: 'Alice', content: 'r1', created_at: 1000, parent_id: 1 },
    { id: 3, nickname: 'Bob', content: 'r2', created_at: 2000, parent_id: 1 },
    { id: 4, nickname: 'Alice', content: 'r3', created_at: 7000, parent_id: 1 },
  ]
  const buckets = summarizeThreadActivityBuckets(messages, 1, 5000)
  assert.equal(buckets.length, 2)
  assert.equal(buckets[0].bucketStart, 0)
  assert.equal(buckets[0].count, 2)
  assert.deepEqual(Array.from(buckets[0].authors), ['Alice', 'Bob'])
  assert.equal(buckets[1].bucketStart, 5000)
  assert.equal(buckets[1].count, 1)
  assert.deepEqual(Array.from(buckets[1].authors), ['Alice'])
})

test('computeThreadReadingProgress tracks unread replies by lastReadAt and lastReadId', () => {
  const messages = [
    { id: 1, nickname: 'OP', content: '主楼', created_at: 100 },
    { id: 2, nickname: 'Alice', content: 'r1', created_at: 200, parent_id: 1 },
    { id: 3, nickname: 'Bob', content: 'r2', created_at: 300, parent_id: 2 },
    { id: 4, nickname: 'Carol', content: 'r3', created_at: 400, parent_id: 1 },
  ]

  const allUnread = computeThreadReadingProgress(messages, 1)
  assert.equal(allUnread.totalReplies, 3)
  assert.equal(allUnread.readCount, 0)
  assert.equal(allUnread.unreadCount, 3)
  assert.equal(allUnread.progressPct, 0)
  assert.equal(allUnread.firstUnreadId, 2)
  assert.equal(allUnread.latestReplyId, 4)
  assert.equal(allUnread.hasUnread, true)

  const byTime = computeThreadReadingProgress(messages, 1, { lastReadAt: 200 })
  assert.equal(byTime.readCount, 1)
  assert.equal(byTime.unreadCount, 2)
  assert.equal(byTime.progressPct, 33)
  assert.equal(byTime.firstUnreadId, 3)

  const byId = computeThreadReadingProgress(messages, 1, { lastReadId: 3 })
  assert.equal(byId.readCount, 2)
  assert.equal(byId.unreadCount, 1)
  assert.equal(byId.progressPct, 67)
  assert.equal(byId.firstUnreadId, 4)

  const allRead = computeThreadReadingProgress(messages, 1, { lastReadAt: 400 })
  assert.equal(allRead.unreadCount, 0)
  assert.equal(allRead.progressPct, 100)
  assert.equal(allRead.firstUnreadId, null)
  assert.equal(allRead.hasUnread, false)
})

test('partitionReadAndUnreadReplies, findFirstUnreadReply, and markThreadReadCursor handle edge cases', () => {
  const messages = [
    { id: 10, nickname: 'OP', content: '主楼', created_at: 100 },
    { id: 11, nickname: 'Alice', content: 'r1', created_at: 200, parent_id: 10 },
    { id: 12, nickname: 'Bob', content: 'r2', created_at: 300, parent_id: 10 },
  ]
  const tree = buildGuestbookThreadTree(messages, 10)
  const flat = flattenThreadReplies(tree, { sort: 'oldest' })

  const unknownId = partitionReadAndUnreadReplies(flat, { lastReadId: 999 })
  assert.equal(unknownId.read.length, 0)
  assert.equal(unknownId.unread.length, 2)
  assert.equal(findFirstUnreadReply(flat, { lastReadAt: 200 })?.message.id, 12)
  assert.equal(findFirstUnreadReply(flat, { lastReadAt: 300 }), null)

  const cursor = markThreadReadCursor(messages, 10)
  assert.deepEqual({ ...cursor }, { rootId: 10, lastReadId: 12, lastReadAt: 300 })

  const emptyProgress = computeThreadReadingProgress([{ id: 99, nickname: 'OP', content: 'empty', created_at: 1 }], 99)
  assert.equal(emptyProgress.totalReplies, 0)
  assert.equal(emptyProgress.progressPct, 100)
  assert.equal(emptyProgress.hasUnread, false)
  assert.deepEqual({ ...markThreadReadCursor([{ id: 99, nickname: 'OP', content: 'empty', created_at: 1 }], 99) }, {
    rootId: 99,
    lastReadId: null,
    lastReadAt: null,
  })
})

test('paginateFlattenedThread paginates replies and clamps visualDepth', () => {
  const { paginateFlattenedThread } = module.exports
  const messages = [
    { id: 1, nickname: 'OP', content: '主楼', created_at: 100 },
    { id: 2, nickname: 'A', content: 'r1', created_at: 200, parent_id: 1 },
    { id: 3, nickname: 'B', content: 'r2', created_at: 300, parent_id: 2 },
    { id: 4, nickname: 'C', content: 'r3', created_at: 400, parent_id: 3 },
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const flat = flattenThreadReplies(tree, { sort: 'oldest', maxVisualDepth: 5 })

  const page1 = paginateFlattenedThread(flat, { page: 1, pageSize: 2, maxVisualDepth: 2 })
  assert.equal(page1.totalItems, 3)
  assert.equal(page1.totalPages, 2)
  assert.equal(page1.hasPrev, false)
  assert.equal(page1.hasNext, true)
  assert.equal(page1.startFloor, 1)
  assert.equal(page1.endFloor, 2)
  assert.ok(page1.items.every((item) => item.visualDepth <= 2))

  const page2 = paginateFlattenedThread(flat, { page: 2, pageSize: 2, maxVisualDepth: 2 })
  assert.equal(page2.items.length, 1)
  assert.equal(page2.hasPrev, true)
  assert.equal(page2.hasNext, false)
  assert.equal(page2.items[0].visualDepth, 2)
})

test('sortThreadWithModerationAndPins prioritizes pinned and demotes or hides flagged branches', () => {
  const { sortThreadWithModerationAndPins } = module.exports
  const messages = [
    { id: 1, nickname: 'OP', content: '主楼', created_at: 100 },
    { id: 2, nickname: 'Normal', content: 'r1', created_at: 200, parent_id: 1 },
    { id: 3, nickname: 'Spam', content: 'r2', created_at: 300, parent_id: 1 },
    { id: 4, nickname: 'Pinned', content: 'r3', created_at: 400, parent_id: 1 },
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const sorted = sortThreadWithModerationAndPins(tree, {
    pinnedIds: [4],
    demotedIds: [3],
  })
  assert.deepEqual(
    Array.from(sorted.map((n) => n.message.id)),
    [4, 2, 3],
  )

  const hidden = sortThreadWithModerationAndPins(tree, {
    pinnedIds: [4],
    demotedIds: [3],
    hideDemoted: true,
  })
  assert.deepEqual(
    Array.from(hidden.map((n) => n.message.id)),
    [4, 2],
  )
})

test('computeThreadHeatAndVelocity scores reply velocity, recency, and heat tier', () => {
  const { computeThreadHeatAndVelocity } = module.exports
  const nowMs = 1_700_000_000_000
  const messages = [
    { id: 1, nickname: 'OP', content: '主楼', created_at: nowMs - 10 * 3600_000 },
    { id: 2, nickname: 'Alice', content: 'r1', created_at: nowMs - 30 * 60_000, parent_id: 1 },
    { id: 3, nickname: 'Bob', content: 'r2', created_at: nowMs - 20 * 60_000, parent_id: 2 },
    { id: 4, nickname: 'OP', content: 'r3', created_at: nowMs - 10 * 60_000, parent_id: 3 },
  ]
  const report = computeThreadHeatAndVelocity(messages, 1, { nowMs })
  assert.equal(report.rootId, 1)
  assert.equal(report.totalReplies, 3)
  assert.equal(report.recentReplies, 3)
  assert.equal(report.spanMinutes, 20)
  assert.equal(report.repliesPerHour, 9)
  assert.ok(report.heatScore >= 60)
  assert.equal(report.tier, 'hot')

  const empty = computeThreadHeatAndVelocity([{ id: 9, nickname: 'OP', content: 'solo', created_at: nowMs }], 9, {
    nowMs,
  })
  assert.equal(empty.totalReplies, 0)
  assert.equal(empty.heatScore, 0)
  assert.equal(empty.tier, 'cold')
})

test('buildThreadInteractionGraph summarizes participants, directed edges, and top contributor', () => {
  const { buildThreadInteractionGraph } = module.exports
  const messages = [
    { id: 1, nickname: 'OP', content: '主楼', created_at: 100 },
    { id: 2, nickname: 'Alice', content: 'hello @Carol', created_at: 200, parent_id: 1 },
    { id: 3, nickname: 'Alice', content: 'again', created_at: 300, parent_id: 1 },
    { id: 4, nickname: 'Bob', content: 'reply @Alice', created_at: 400, parent_id: 2 },
  ]
  const graph = buildThreadInteractionGraph(messages, 1)
  assert.equal(graph.rootId, 1)
  assert.deepEqual(Array.from(graph.participants).sort(), ['Alice', 'Bob', 'Carol', 'OP'])
  assert.equal(graph.topParticipant, 'Alice')
  assert.equal(graph.totalInteractions, 5)
  assert.equal(graph.edges[0].from, 'Alice')
  assert.equal(graph.edges[0].to, 'OP')
  assert.equal(graph.edges[0].weight, 2)
})

test('buildThreadReplyBreadcrumb traces root-to-target path and handles missing or top-level targets', () => {
  const { buildThreadReplyBreadcrumb } = module.exports
  const messages = [
    { id: 1, nickname: 'OP', content: '主楼内容很长需要截断测试一下', created_at: 100 },
    { id: 2, nickname: 'Alice', content: '一楼回复', created_at: 200, parent_id: 1 },
    { id: 3, nickname: 'Bob', content: '二楼回复', created_at: 300, parent_id: 2 },
  ]

  const deep = buildThreadReplyBreadcrumb(messages, 3, 6)
  assert.ok(deep)
  assert.equal(deep.rootId, 1)
  assert.equal(deep.targetId, 3)
  assert.equal(deep.isTopLevel, false)
  assert.equal(deep.depth, 2)
  assert.deepEqual(
    Array.from(deep.items.map((i) => ({ id: i.id, depth: i.depth }))),
    [
      { id: 1, depth: 0 },
      { id: 2, depth: 1 },
      { id: 3, depth: 2 },
    ],
  )
  assert.equal(deep.items[0].excerpt, '主楼内容很长…')

  const top = buildThreadReplyBreadcrumb(messages, 1)
  assert.ok(top)
  assert.equal(top.isTopLevel, true)
  assert.equal(top.depth, 0)

  assert.equal(buildThreadReplyBreadcrumb(messages, 999), null)
})

test('computeThreadReplyDepthHistogram summarizes depth counts and deepest node', () => {
  const { computeThreadReplyDepthHistogram } = module.exports
  const messages = [
    { id: 1, nickname: 'OP', content: '主楼', created_at: 100 },
    { id: 2, nickname: 'A', content: 'd1-a', created_at: 200, parent_id: 1 },
    { id: 3, nickname: 'B', content: 'd1-b', created_at: 300, parent_id: 1 },
    { id: 4, nickname: 'C', content: 'd2', created_at: 400, parent_id: 2 },
    { id: 5, nickname: 'D', content: 'd3', created_at: 500, parent_id: 4 },
  ]
  const tree = buildGuestbookThreadTree(messages, 1)
  const hist = computeThreadReplyDepthHistogram(tree)
  assert.equal(hist.totalNodes, 4)
  assert.equal(hist.maxDepth, 3)
  assert.equal(hist.deepestNodeId, 5)
  assert.deepEqual(JSON.parse(JSON.stringify(hist.byDepth)), { 1: 2, 2: 1, 3: 1 })

  const emptyHist = computeThreadReplyDepthHistogram([])
  assert.equal(emptyHist.totalNodes, 0)
  assert.equal(emptyHist.maxDepth, 0)
  assert.equal(emptyHist.deepestNodeId, null)
})
