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

async function loadYearbookPrintModule() {
  const ybPath = new URL('../src/lib/yearbook.ts', import.meta.url)
  const ybSrc = readFileSync(ybPath, 'utf8')
  const ybJs = ts.transpileModule(ybSrc, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
    fileName: ybPath.pathname,
  }).outputText
  const ybUrl = `data:text/javascript;base64,${Buffer.from(ybJs, 'utf8').toString('base64')}`

  const ypPath = new URL('../src/lib/yearbook-print.ts', import.meta.url)
  const ypSrc = readFileSync(ypPath, 'utf8').replace("from './yearbook'", `from '${ybUrl}'`)
  const ypJs = ts.transpileModule(ypSrc, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
    fileName: ypPath.pathname,
  }).outputText
  const ypUrl = `data:text/javascript;base64,${Buffer.from(ypJs, 'utf8').toString('base64')}`
  return import(ypUrl)
}

test('travel-photo-wall v3: seasons, hashtags, collections, timeline, favorites, and markdown export', async () => {
  const {
    extractTravelWallPhotos,
    summarizeTravelPhotoWall,
    filterTravelWallPhotos,
    computeTravelPhotoTimeline,
    buildTravelPhotoCollections,
    toggleFavoritePhotoId,
    makePhotoUniqueKey,
    formatTravelPhotoWallMarkdown,
  } = await loadTsModule('src/lib/travel-photo-wall.ts')

  const places = [
    {
      id: 10,
      name: '鼓浪屿日光岩',
      city: '厦门',
      visited_on: '2026-04-12',
      author: 'tangwz',
      note: '春末海岛漫步 #看海 #日落',
      photos: [
        { id: 'xm-1', dataUrl: 'data:image/jpeg;base64,AAA', caption: '黄昏海岸线 #日落' },
        { id: 'xm-2', dataUrl: 'data:image/jpeg;base64,BBB', caption: '' },
      ],
    },
    {
      id: 11,
      name: '松花江畔',
      city: '哈尔滨',
      visited_on: '2026-01-18',
      author: 'lixq',
      note: '零下二十度的冰雪世界 #玩雪',
      photos: [{ id: 'hrb-1', dataUrl: 'data:image/jpeg;base64,CCC', caption: '索菲亚教堂夜景 #夜景' }],
    },
  ]

  const items = extractTravelWallPhotos(places)
  assert.equal(items.length, 3)
  const xm1 = items.find((p) => p.id === 'xm-1')
  assert.equal(xm1.season, 'spring')
  assert.deepEqual(xm1.tags, ['日落', '看海'])

  const stats = summarizeTravelPhotoWall(items)
  assert.equal(stats.bySeason.spring, 2)
  assert.equal(stats.bySeason.winter, 1)
  assert.ok(stats.tags.some((t) => t.tag === '日落' && t.count === 2))

  const uKey = makePhotoUniqueKey(xm1)
  const favs = toggleFavoritePhotoId([], uKey)
  assert.deepEqual(favs, [uKey])

  const filtered = filterTravelWallPhotos(items, {
    season: 'spring',
    tag: '日落',
    onlyFavorited: true,
    favoritedIds: favs,
    hasCaption: true,
    sort: 'caption',
  })
  assert.equal(filtered.length, 1)
  assert.equal(filtered[0].id, 'xm-1')

  const timeline = computeTravelPhotoTimeline(items)
  assert.equal(timeline.length, 2)
  assert.equal(timeline[0].periodKey, '2026-04')
  assert.equal(timeline[1].periodKey, '2026-01')

  const collections = buildTravelPhotoCollections(items, favs)
  assert.ok(collections.some((c) => c.id === 'col:favorites' && c.count === 1))
  assert.ok(collections.some((c) => c.id === 'col:season:spring' && c.count === 2))

  const md = formatTravelPhotoWallMarkdown(items, { title: '旅行相册足迹索引', favoritedIds: favs })
  assert.ok(md.includes('# 旅行相册足迹索引'))
  assert.ok(md.includes('★'))
})

test('yearbook-print v2: config normalization, pagination, preflight readiness, and CSP printable HTML', async () => {
  const {
    normalizeYearbookPrintConfig,
    estimateYearbookPrintPagination,
    auditYearbookPrintReadiness,
    buildPrintableYearbookHtml,
    formatYearbookPrintChecklistMarkdown,
  } = await loadYearbookPrintModule()

  const cfg = normalizeYearbookPrintConfig({
    paperSize: 'A5',
    orientation: 'portrait',
    colorMode: 'ink-saving',
    photoLayout: 'single-large',
    headerFooterNote: '2026 我们的故事',
  })
  assert.equal(cfg.paperSize, 'A5')
  assert.equal(cfg.colorMode, 'ink-saving')

  const records = [
    {
      id: 'moment:1',
      source: 'moment',
      date: '2026-05-20',
      title: '三周年纪念晚餐',
      content: '烛光与鲜花，许下新的愿望。',
      author: 'Tangwz',
      photos: [{ dataUrl: 'data:image/jpeg;base64,/9j/4AAQ', caption: '纪念日' }],
    },
    {
      id: 'post:2',
      source: 'post',
      date: '2026-05-25',
      title: '初夏露营手记',
      content: '在山谷里听风看星星。',
      author: 'Lixq',
      photos: [{ dataUrl: 'https://example.com/unsafe.jpg', caption: '外链图' }],
    },
  ]

  const est = estimateYearbookPrintPagination(records, cfg)
  assert.ok(est.estimatedPages >= 3)
  assert.ok(est.duplexSheets >= 2)
  assert.equal(est.inkLevel, 'low')

  const audit = auditYearbookPrintReadiness(records, cfg)
  assert.equal(audit.ready, true)
  assert.equal(audit.estimate.omittedPhotoCount, 1)
  assert.ok(audit.audits.some((a) => a.code === 'omitted-photos'))

  const options = {
    year: 2026,
    title: '2026 珍藏年鉴',
    names: ['Tangwz', 'Lixq'],
    records,
  }

  const html = buildPrintableYearbookHtml(options, cfg)
  assert.ok(html.includes("default-src 'none'; img-src data:; style-src 'unsafe-inline'"))
  assert.ok(html.includes('@page{size:A5;'))
  assert.ok(html.includes('2026 我们的故事'))
  assert.ok(!html.includes('https://example.com/unsafe.jpg'))

  const checklistMd = formatYearbookPrintChecklistMarkdown(options, cfg)
  assert.ok(checklistMd.includes('打印装帧清单'))
})

test('guestbook-replies v3: thread analytics, mentions, most_replies sort, filters, and transcript', async () => {
  const {
    buildGuestbookThreadTree,
    flattenThreadReplies,
    extractThreadMentions,
    analyzeThreadConversation,
    searchThreadReplies,
    buildThreadMarkdownTranscript,
  } = await loadTsModule('src/lib/guestbook-replies.ts')

  const messages = [
    { id: 1, nickname: '访客A', content: '好喜欢你们的网站设计！ @Tangwz', created_at: 1_000_000, parent_id: null },
    { id: 2, nickname: 'Tangwz', content: '谢谢夸奖 @访客A 欢迎常来玩', created_at: 1_600_000, parent_id: 1 },
    { id: 3, nickname: '访客A', content: '小窝里的猫咪也很可爱！', created_at: 2_200_000, parent_id: 2 },
    { id: 4, nickname: '路人B', content: '同感，液态玻璃质感太棒了', created_at: 2_500_000, parent_id: 1 },
  ]

  assert.deepEqual(extractThreadMentions('你好 @Tangwz 和 @访客A！'), ['Tangwz', '访客A'])

  const tree = buildGuestbookThreadTree(messages, 1)
  assert.equal(tree.length, 2)

  const analytics = analyzeThreadConversation(messages, 1)
  assert.equal(analytics.totalReplies, 3)
  assert.equal(analytics.opReplyCount, 1)
  assert.equal(analytics.hotBranchRootId, 2)
  assert.ok(analytics.heatScore > 20)

  const byMostReplies = flattenThreadReplies(tree, { sort: 'most_replies' })
  assert.equal(byMostReplies[0].message.id, 2)

  const opOnly = flattenThreadReplies(tree, { rootAuthor: '访客A', onlyOpReplies: true })
  assert.equal(opOnly.length, 1)
  assert.equal(opOnly[0].message.nickname, '访客A')

  const hits = searchThreadReplies(tree, '猫咪')
  assert.equal(hits.length, 1)
  assert.equal(hits[0].message.id, 3)

  const transcript = buildThreadMarkdownTranscript(messages, 1)
  assert.ok(transcript.includes('# 留言楼中楼对话纪要 (#1)'))
  assert.ok(transcript.includes('[楼主]'))
})

test('todosCalendar v2: workload levels, week view model, rescheduling, and agenda markdown', async () => {
  const {
    stepDateKey,
    computeDayWorkload,
    buildTodosCalendarWeek,
    buildTodosCalendarMonth,
    computeRescheduledDueAt,
    exportMonthAgendaMarkdown,
  } = await loadTsModule('src/lib/todosCalendar.ts')

  assert.equal(stepDateKey('2026-12-31', 1), '2027-01-01')
  assert.equal(
    computeDayWorkload({ pendingCount: 0, doneCount: 0, overdueCount: 0, highPriorityCount: 0, habitCheckins: [] }).level,
    'idle',
  )
  assert.equal(
    computeDayWorkload({ pendingCount: 3, doneCount: 0, overdueCount: 0, highPriorityCount: 1, habitCheckins: [] }).level,
    'heavy',
  )
  assert.equal(
    computeDayWorkload({ pendingCount: 4, doneCount: 1, overdueCount: 1, highPriorityCount: 1, habitCheckins: [] }).level,
    'overload',
  )

  const todos = [
    { id: 1, content: '买机票', done: false, author: 'tangwz', created_at: Date.UTC(2026, 11, 10) },
    { id: 2, content: '订酒店', done: false, author: 'lixq', created_at: Date.UTC(2026, 11, 10) },
    { id: 3, content: '打包行李', done: true, author: 'tangwz', created_at: Date.UTC(2026, 11, 10) },
  ]
  const reminders = {
    1: { dueAt: '2026-12-12T10:00', priority: 'high' },
    2: { dueAt: '2026-12-12T14:00', priority: 'normal' },
    3: { dueAt: '2026-12-14T18:00', priority: 'normal' },
  }

  const month = buildTodosCalendarMonth({
    year: 2026,
    month: 12,
    todos,
    reminders,
    nowMs: Date.UTC(2026, 11, 12, 8, 0, 0),
  })

  const week = buildTodosCalendarWeek(month, '2026-12-12')
  assert.equal(week.days.length, 7)
  assert.equal(week.totalPending, 2)
  assert.equal(week.freeDays.length, 6)

  assert.equal(computeRescheduledDueAt('2026-12-12', '10:00', 1), '2026-12-13T10:00')

  const md = exportMonthAgendaMarkdown(month)
  assert.ok(md.includes('# 2026 年 12 月 待办日程表'))
  assert.ok(md.includes('买机票'))
  assert.ok(md.includes('打包行李'))
})

test('hubDataCards v2: vitality index, category filter, pinned cards, sparkline, and markdown', async () => {
  const {
    buildHubDataSummary,
    computeSiteVitalityIndex,
    togglePinnedHubCard,
    filterAndSortHubCards,
    buildCardSparklinePoints,
    formatHubDataMarkdown,
  } = await loadTsModule('src/lib/hubDataCards.ts')

  const report = buildHubDataSummary({
    anniversary: '2023-05-20',
    blogSince: '2026-10-24',
    nowMs: Date.UTC(2026, 11, 12),
    posts: [{ slug: 'p1', title: 'Hello', author: 'tangwz', created_at: Date.UTC(2026, 11, 10) }],
    guestbook: [{ id: 1, nickname: 'A', content: 'Hi', created_at: Date.UTC(2026, 11, 11) }],
    wishes: [{ id: 1, done: true }],
    devices: [{ id: 'tangwz-pc', name: 'PC', online: true, author: 'tangwz' }],
  })

  const vitality = computeSiteVitalityIndex(report)
  assert.ok(vitality.score >= 10 && vitality.score <= 100)

  const pins = togglePinnedHubCard([], 'devices')
  assert.deepEqual(pins, ['devices'])

  const sorted = filterAndSortHubCards(report.cards, { category: 'all', pinnedIds: pins })
  assert.equal(sorted[0].id, 'devices')

  const loveOnly = filterAndSortHubCards(report.cards, { category: 'love' })
  assert.equal(loveOnly.length, 2)

  const poly = buildCardSparklinePoints([1, 3, 2, 5], 56, 18)
  assert.equal(poly.split(' ').length, 4)

  const md = formatHubDataMarkdown(report)
  assert.ok(md.includes('# 全站实时脉冲摘要'))
  assert.ok(md.includes('站点活力指数'))
})

test('aboutGuestbookHighlights v2: theme classification, search/sort, friend roll, spotlight, and digest', async () => {
  const {
    classifyMessageTheme,
    selectFeaturedGuestbook,
    buildGuestbookFriendRoll,
    pickSpotlightGuestbookItem,
    formatFeaturedGuestbookMarkdown,
  } = await loadTsModule('src/lib/aboutGuestbookHighlights.ts')

  assert.equal(classifyMessageTheme('祝你们幸福久久，百年好合！'), 'blessing')
  assert.equal(classifyMessageTheme('Cloudflare Worker 架构和性能很稳'), 'tech')
  assert.equal(classifyMessageTheme('液态玻璃设计和动画太丝滑了'), 'design')

  const messages = [
    { id: 1, nickname: '阿泽', content: '祝你们幸福久久！', created_at: 1000 },
    { id: 2, nickname: '阿泽', content: 'Cloudflare Worker 性能真快，架构很棒', created_at: 2000 },
    { id: 3, nickname: '小美', content: '液态玻璃视觉设计和配色太好看了', created_at: 3000 },
  ]

  const techSummary = selectFeaturedGuestbook(messages, {
    theme: 'tech',
    sort: 'newest',
  })
  assert.equal(techSummary.items.length, 1)
  assert.equal(techSummary.items[0].id, 2)

  const roll = buildGuestbookFriendRoll(messages)
  assert.equal(roll[0].nickname, '阿泽')
  assert.equal(roll[0].messageCount, 2)

  const spot = pickSpotlightGuestbookItem(techSummary.items, 3)
  assert.equal(spot.id, 2)

  const md = formatFeaturedGuestbookMarkdown(techSummary)
  assert.ok(md.includes('# 留言板精选回响'))
  assert.ok(md.includes('技术交流'))
})
