import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'

function loadTsModule(relativePath) {
  const fullPath = new URL(`../${relativePath}`, import.meta.url)
  const source = readFileSync(fullPath, 'utf8')
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ES2022,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: fullPath.pathname,
  }).outputText
  const dataUrl = `data:text/javascript;base64,${Buffer.from(transpiled, 'utf8').toString('base64')}`
  return import(dataUrl)
}

test('travel-photo-wall: extracts, summarizes, filters, and groups travel photos', async () => {
  const {
    extractTravelWallPhotos,
    summarizeTravelPhotoWall,
    filterTravelWallPhotos,
    groupWallPhotosByCity,
  } = await loadTsModule('src/lib/travel-photo-wall.ts')

  const places = [
    {
      id: 1,
      name: '八大关海边',
      city: '青岛',
      visited_on: '2026-08-15',
      author: 'tangwz',
      note: '海风很舒服，拍了落日与礁石。',
      photos: [
        { id: 'p1', dataUrl: 'data:image/jpeg;base64,AAA', caption: '落日礁石' },
        { id: 'p2', dataUrl: 'data:image/jpeg;base64,BBB', caption: '海边长椅' },
        { id: 'empty', dataUrl: '   ', caption: '无效空图' },
      ],
    },
    {
      id: 2,
      name: '西湖断桥',
      city: '杭州',
      visited_on: '2026-10-02',
      author: 'lixq',
      note: '秋天的桂花香。',
      photos: [{ id: 'p3', dataUrl: 'data:image/jpeg;base64,CCC', caption: '湖面游船' }],
    },
    {
      id: 3,
      name: '栈桥喂海鸥',
      city: '青岛',
      visited_on: '2025-12-20',
      author: 'tangwz',
      note: '冬日海鸥成群。',
      photos: [{ id: 'p4', dataUrl: 'data:image/jpeg;base64,DDD', caption: '海鸥飞翔' }],
    },
  ]

  const items = extractTravelWallPhotos(places)
  assert.equal(items.length, 4)
  assert.equal(items[0].placeName, '西湖断桥')
  assert.equal(items[0].year, '2026')

  const stats = summarizeTravelPhotoWall(items)
  assert.equal(stats.totalPhotos, 4)
  assert.equal(stats.placesWithPhotos, 3)
  assert.equal(stats.totalCities, 2)
  assert.deepEqual(stats.years, ['2026', '2025'])
  assert.equal(stats.byAuthor.tangwz, 3)
  assert.equal(stats.byAuthor.lixq, 1)

  const qingdao2026 = filterTravelWallPhotos(items, {
    year: '2026',
    city: '青岛',
    author: 'tangwz',
    query: '长椅',
    sort: 'newest',
  })
  assert.equal(qingdao2026.length, 1)
  assert.equal(qingdao2026[0].id, 'p2')

  const oldest = filterTravelWallPhotos(items, { sort: 'oldest' })
  assert.equal(oldest[0].id, 'p4')

  const groups = groupWallPhotosByCity(items)
  assert.equal(groups.length, 2)
  assert.equal(groups[0].city, '青岛')
  assert.equal(groups[0].count, 3)
  assert.equal(groups[0].latestDate, '2026-08-15')
})

test('yearbook-map: extracts destination cities and builds yearbook map report with route lines', async () => {
  const {
    extractCitiesFromText,
    buildYearbookMapReport,
    HOME_BASE_CITY,
  } = await loadTsModule('src/lib/yearbook-map.ts')

  const detected = extractCitiesFromText('今年夏天先去了青岛八大关看海，秋天又去杭州西湖和厦门鼓浪屿')
  assert.ok(detected.includes('青岛'))
  assert.ok(detected.includes('杭州'))
  assert.ok(detected.includes('厦门'))
  assert.deepEqual(extractCitiesFromText('景德镇之旅'), ['景德镇'])

  const items = [
    {
      key: 'diary:1',
      id: 1,
      source: 'diary',
      date: '2026-05-02',
      title: '青岛看海周末',
      excerpt: '在栈桥和八大关吹海风',
      author: 'tangwz',
      photoCount: 3,
    },
    {
      key: 'album:2',
      id: 2,
      source: 'album',
      date: '2026-09-18',
      title: '成都火锅与熊猫',
      excerpt: '春熙路散步吃火锅',
      author: 'lixq',
      photoCount: 5,
    },
    {
      key: 'daily:3',
      id: 3,
      source: 'daily',
      date: '2026-11-11',
      title: '周末在家做饭',
      excerpt: '一起煮了番茄牛腩面',
      author: 'tangwz',
      photoCount: 1,
    },
  ]

  const withoutFallback = buildYearbookMapReport(items, { includeHomeFallback: false })
  assert.equal(withoutFallback.totalMatchedEntries, 2)
  assert.equal(withoutFallback.totalUnmatchedEntries, 1)
  assert.equal(withoutFallback.totalCities, 2)
  assert.equal(withoutFallback.totalPhotos, 8)
  assert.equal(withoutFallback.routeLines.length, 1)
  assert.equal(withoutFallback.routeLines[0].fromCity, '青岛')
  assert.equal(withoutFallback.routeLines[0].toCity, '成都')

  const withFallback = buildYearbookMapReport(items, { includeHomeFallback: true })
  assert.equal(withFallback.totalCities, 3)
  assert.ok(withFallback.spots.some((s) => s.city === HOME_BASE_CITY))

  const southwestOnly = buildYearbookMapReport(items, {
    regionFilter: '西南',
    includeHomeFallback: true,
  })
  assert.equal(southwestOnly.spots.length, 1)
  assert.equal(southwestOnly.spots[0].city, '成都')
})

test('guestbook-moderation: evaluates heuristic rules, audits list, and filters public wall', async () => {
  const {
    evaluateGuestbookMessage,
    auditGuestbookList,
    filterModeratedMessages,
  } = await loadTsModule('src/lib/guestbook-moderation.ts')

  const cleanMsg = { id: 1, nickname: '小王', content: '祝你们一直幸福久久！', created_at: 1700000000000 }
  const spamMsg = { id: 2, nickname: '推广员', content: '免费领福利加微 https://spam.example.com/ad', created_at: 1700000005000 }
  const floodMsg = { id: 3, nickname: '路人', content: '哈哈哈哈哈哈哈哈哈哈', created_at: 1700000010000 }

  const cleanAudit = evaluateGuestbookMessage(cleanMsg)
  assert.equal(cleanAudit.riskLevel, 'clean')
  assert.equal(cleanAudit.effectiveStatus, 'approved')
  assert.equal(cleanAudit.isAutoFlagged, false)

  const spamAudit = evaluateGuestbookMessage(spamMsg)
  assert.equal(spamAudit.riskLevel, 'high')
  assert.equal(spamAudit.effectiveStatus, 'pending')
  assert.equal(spamAudit.isAutoFlagged, true)
  assert.ok(spamAudit.reasons.length >= 2)

  const manualHidden = evaluateGuestbookMessage(cleanMsg, 'hidden')
  assert.equal(manualHidden.effectiveStatus, 'hidden')

  const { summary } = auditGuestbookList([cleanMsg, spamMsg, floodMsg], { '3': 'hidden' })
  assert.equal(summary.total, 3)
  assert.equal(summary.approved, 1)
  assert.equal(summary.pending, 1)
  assert.equal(summary.hidden, 1)

  const wallStrict = filterModeratedMessages([cleanMsg, spamMsg, floodMsg], { '3': 'hidden' }, { includePending: false })
  assert.deepEqual(wallStrict.map((m) => m.id), [1])

  const wallRelaxed = filterModeratedMessages([cleanMsg, spamMsg, floodMsg], { '3': 'hidden' }, { includePending: true })
  assert.deepEqual(wallRelaxed.map((m) => m.id), [1, 2])
})

test('todoReminders: buckets reminders, builds center model, and computes snooze/repeat times', async () => {
  const {
    computeReminderBucket,
    buildReminderCenterModel,
    computeSnoozedDueAt,
    computeNextRepeatDueAt,
  } = await loadTsModule('src/lib/todoReminders.ts')

  const nowMs = new Date(2026, 11, 12, 10, 0, 0).getTime()
  const todos = [
    { id: 1, content: '订机票', author: 'tangwz', done: false },
    { id: 2, content: '取干洗衣服', author: 'lixq', done: false },
    { id: 3, content: '看跨年电影', author: 'tangwz', done: false },
    { id: 4, content: '已完成事项', author: 'lixq', done: true },
  ]
  const reminders = {
    '1': { dueAt: '2026-12-11T18:00', priority: 'high', repeat: 'none' },
    '2': { dueAt: '2026-12-12T16:30', priority: 'medium', repeat: 'daily' },
    '3': { dueAt: '2026-12-20T20:00', priority: 'normal', repeat: 'weekly' },
  }

  assert.equal(computeReminderBucket(todos[0], reminders['1'], nowMs), 'overdue')
  assert.equal(computeReminderBucket(todos[1], reminders['2'], nowMs), 'today')
  assert.equal(computeReminderBucket(todos[2], reminders['3'], nowMs), 'upcoming')
  assert.equal(computeReminderBucket(todos[3], reminders['1'], nowMs), 'unscheduled')

  const model = buildReminderCenterModel(todos, reminders, nowMs)
  assert.equal(model.summary.overdueCount, 1)
  assert.equal(model.summary.todayCount, 1)
  assert.equal(model.summary.upcomingCount, 1)
  assert.equal(model.summary.highPriorityPending, 1)
  assert.equal(model.items[0].id, 1)

  const snooze1h = computeSnoozedDueAt(nowMs, '1h')
  assert.equal(snooze1h, '2026-12-12T11:00')

  const nextDaily = computeNextRepeatDueAt('2026-12-12T16:30', 'daily')
  assert.equal(nextDaily, '2026-12-13T16:30')

  const nextMonthly = computeNextRepeatDueAt('2026-01-31T09:00', 'monthly')
  assert.equal(nextMonthly, '2026-02-28T09:00')
})

test('hubDataCards: builds 6 metric cards and summary metrics from site snapshot', async () => {
  const { buildHubDataSummary } = await loadTsModule('src/lib/hubDataCards.ts')

  const nowMs = Date.UTC(2026, 11, 12, 8, 0, 0)
  const report = buildHubDataSummary({
    nowMs,
    anniversary: '2024-05-20',
    blogSince: '2026-10-24',
    posts: [
      { slug: 'a', title: 'Vue3 实践', author: 'tangwz', created_at: nowMs - 86400_000 },
      { slug: 'b', title: 'Worker 边缘限频', author: 'tangwz', created_at: nowMs - 86400_000 * 5 },
    ],
    guestbook: [
      { id: 1, nickname: '访客A', content: '加油', created_at: nowMs - 3600_000 },
      { id: 2, nickname: '访客B', content: '好看', created_at: nowMs - 86400_000 * 10 },
    ],
    wishes: [
      { id: 1, done: true },
      { id: 2, done: false },
    ],
    devices: [
      { id: 'tangwz-pc', name: 'PC', online: true, author: 'tangwz' },
      { id: 'lixq-phone', name: 'Phone', online: false, author: 'lixq' },
    ],
    habitCompletedToday: 3,
    habitTotal: 4,
  })

  assert.equal(report.cards.length, 6)
  assert.equal(report.cards[0].id, 'days')
  assert.ok(report.daysTogether > 500)
  assert.equal(report.postCount, 2)
  assert.equal(report.guestbookCount, 2)
  assert.equal(report.recentGuestbook7d, 1)
  assert.equal(report.wishCompletionPct, 50)
  assert.equal(report.onlineDeviceCount, 1)
  assert.equal(report.totalDeviceCount, 2)
})

test('aboutGuestbookHighlights: ranks and filters featured guestbook messages', async () => {
  const { selectFeaturedGuestbook } = await loadTsModule('src/lib/aboutGuestbookHighlights.ts')

  const messages = [
    {
      id: 1,
      nickname: '阿泽',
      content: '很喜欢这个液态玻璃的设计，祝你们99幸福！',
      created_at: 1765000000000,
    },
    {
      id: 2,
      nickname: '小林',
      content: '文章写得很扎实，Three.js 小窝特别可爱，会常来逛逛的～',
      created_at: 1765100000000,
    },
    {
      id: 3,
      nickname: '匿名',
      content: 'https://spam.example.com',
      created_at: 1765200000000,
    },
    {
      id: 4,
      nickname: 'Tangwz',
      content: '谢谢阿泽！',
      created_at: 1765000050000,
      parent_id: 1,
    },
  ]

  const allFeatured = selectFeaturedGuestbook(messages, {
    pinnedIds: [1],
    reactions: {
      '1': { '❤️': { count: 4, reacted: true } },
      '2': { '👍': { count: 3, reacted: false } },
    },
    filter: 'all',
    limit: 6,
  })
  assert.equal(allFeatured.totalMessages, 4)
  assert.equal(allFeatured.pinnedCount, 1)
  assert.equal(allFeatured.totalReactions, 7)
  assert.equal(allFeatured.items.length, 2)
  assert.equal(allFeatured.items[0].id, 1)
  assert.equal(allFeatured.items[0].reasonLabel, '站长置顶')
  assert.equal(allFeatured.items[0].replyCount, 1)

  const pinnedOnly = selectFeaturedGuestbook(messages, {
    pinnedIds: [1],
    filter: 'pinned',
  })
  assert.equal(pinnedOnly.items.length, 1)
  assert.equal(pinnedOnly.items[0].id, 1)

  const hotOnly = selectFeaturedGuestbook(messages, {
    reactions: { '2': { '👍': { count: 3 } } },
    filter: 'hot',
  })
  assert.equal(hotOnly.items.length, 2)
  assert.equal(hotOnly.items[0].id, 2)
})
