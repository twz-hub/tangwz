import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { parse } from '@vue/compiler-sfc'

test('photo story shortcuts respect nested controls, modifiers and keyboard photo activation', () => {
  const { scriptSetup, template } = parse(readFileSync(new URL('../src/components/travel/TravelPhotoWall.vue', import.meta.url), 'utf8')).descriptor
  const script = ts.createSourceFile('wall.ts', scriptSetup.content, ts.ScriptTarget.ES2022)
  const handler = script.statements.find(node => ts.isFunctionDeclaration(node) && node.name.text === 'handleStoryKeydown')
  const calls = []
  const handle = vm.runInNewContext(`${ts.transpile(handler.getText(script))}\nhandleStoryKeydown`, {
    storyOpen: { value: true }, currentStorySlide: { value: { photo: {} } },
    toggleStoryAutoPlay: () => calls.push('play'), handleToggleFavorite: () => calls.push('favorite'),
  })
  const player = {}
  const event = { key: ' ', currentTarget: player, target: player, preventDefault: () => calls.push('prevent') }
  handle({ ...event, target: {} })
  handle({ ...event, ctrlKey: true, key: 's' })
  handle({ ...event, isComposing: true })
  assert.deepEqual(calls, [])
  handle(event)
  assert.deepEqual(calls, ['prevent', 'play'])
  const photo = template.content.match(/<img\b[^>]*class="tpw-story-img"[^>]*>/)?.[0]
  assert.match(photo, /role="button"/)
  assert.match(photo, /tabindex="0"/)
  for (const key of ['enter', 'space']) assert.ok(photo.includes(`@keydown.${key}.prevent="handlePhotoClick(currentStorySlide.photo)"`))
})

function loadTsModule(relativePath) {
  const source = readFileSync(new URL(relativePath, import.meta.url), 'utf8')
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText

  const mod = { exports: {} }
  const fn = new vm.Script(transpiled, { filename: relativePath }).runInThisContext()
  if (typeof fn === 'function') {
    fn(mod.exports, () => { throw new Error('unexpected require') }, mod)
  }
  return mod.exports
}

// Use CommonJS wrapper so exports/module work cleanly in vm
function loadTravelPhotoWall() {
  const source = readFileSync(new URL('../src/lib/travel-photo-wall.ts', import.meta.url), 'utf8')
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText
  const mod = { exports: {} }
  const wrapped = new Function('exports', 'require', 'module', transpiled)
  wrapped(mod.exports, () => { throw new Error('unexpected require') }, mod)
  return mod.exports
}

const lib = loadTravelPhotoWall()

const sampleItems = [
  {
    id: 'p1',
    placeId: 101,
    placeName: '西湖断桥',
    city: '杭州',
    visitedOn: '2026-04-02',
    season: 'spring',
    author: 'tangwz',
    caption: '春风十里',
    dataUrl: 'data:image/png;base64,AAA',
  },
  {
    id: 'p2',
    placeId: 101,
    placeName: '西湖断桥',
    city: '杭州',
    visitedOn: '2026-04-03',
    season: 'spring',
    author: 'lixq',
    caption: '',
    dataUrl: 'data:image/png;base64,BBB',
  },
  {
    id: 'p3',
    placeId: 102,
    placeName: '鼓浪屿',
    city: '厦门',
    visitedOn: '2026-08-15',
    season: 'summer',
    author: 'tangwz',
    caption: '海边日落',
    dataUrl: 'data:image/png;base64,CCC',
  },
  {
    id: 'p4',
    placeId: 103,
    placeName: '香山红叶',
    city: '北京',
    visitedOn: '2026-10-20',
    season: 'autumn',
    author: 'lixq',
    caption: '满山红叶',
    dataUrl: 'data:image/png;base64,DDD',
  },
]

test('buildTravelSeasonBreakdown aggregates photos, places, and captions per season', () => {
  assert.deepEqual(lib.buildTravelSeasonBreakdown([]), [])

  const breakdown = lib.buildTravelSeasonBreakdown(sampleItems)
  assert.equal(breakdown.length, 3)
  assert.equal(breakdown[0].season, 'spring')
  assert.equal(breakdown[0].photoCount, 2)
  assert.equal(breakdown[0].placeCount, 1)
  assert.equal(breakdown[0].captionedCount, 1)
  assert.equal(breakdown[0].leadPhotoDataUrl, 'data:image/png;base64,BBB')
  assert.equal(breakdown[0].leadCity, '杭州')
})

test('buildTravelCollagePlan prioritizes captioned unique places and assigns spans', () => {
  const empty = lib.buildTravelCollagePlan([])
  assert.equal(empty.selectedCount, 0)
  assert.deepEqual(empty.slots, [])

  const plan = lib.buildTravelCollagePlan(sampleItems, { maxSlots: 3, preferCaptioned: true })
  assert.equal(plan.totalCandidates, 4)
  assert.equal(plan.selectedCount, 3)
  assert.equal(plan.uniqueCities, 3)
  assert.equal(plan.slots[0].span, 'hero')
  assert.equal(plan.slots[1].span, 'square')
  assert.equal(plan.slots[2].span, 'square')
  assert.ok(plan.slots.every((s) => s.caption.length > 0))
})

test('buildTravelAlbumCurationStats computes coverage, author counts, and readiness', () => {
  const empty = lib.buildTravelAlbumCurationStats([])
  assert.equal(empty.totalPhotos, 0)
  assert.equal(empty.readinessLabel, '暂无照片')

  const stats = lib.buildTravelAlbumCurationStats(sampleItems)
  assert.equal(stats.totalPhotos, 4)
  assert.equal(stats.captionedCount, 3)
  assert.equal(stats.captionCoveragePercent, 75)
  assert.equal(stats.tangwzCount, 2)
  assert.equal(stats.lixqCount, 2)
  assert.equal(stats.topCity, '杭州')
  assert.equal(stats.readinessLabel, '已具雏形 · 可补充配文')
})

test('buildTravelMasonryColumns distributes items across balanced columns', () => {
  const empty = lib.buildTravelMasonryColumns([], { columnCount: 3 })
  assert.equal(empty.columnCount, 3)
  assert.equal(empty.totalItems, 0)
  assert.equal(empty.columns.length, 3)

  const layout = lib.buildTravelMasonryColumns(sampleItems, { columnCount: 2 })
  assert.equal(layout.columnCount, 2)
  assert.equal(layout.totalItems, 4)
  assert.equal(layout.columns[0].items.length + layout.columns[1].items.length, 4)
  assert.ok(layout.columns[0].estimatedWeight > 0)
  assert.ok(layout.columns[1].estimatedWeight > 0)
})

test('selectTravelWallHighlights scores favorites, captions, and diversifies cities', () => {
  assert.deepEqual(lib.selectTravelWallHighlights([]), [])

  const highlights = lib.selectTravelWallHighlights(sampleItems, {
    limit: 3,
    favoritedIds: ['101:p2'],
    preferCityDiversity: true,
  })
  assert.equal(highlights.length, 3)
  assert.equal(highlights[0].photo.id, 'p2')
  assert.ok(highlights[0].reasons.includes('星标珍藏'))
  const cities = new Set(highlights.map((h) => h.photo.city))
  assert.equal(cities.size, 3)
})

test('buildTravelAlbumExportManifest builds ordered entries with sanitized filenames', () => {
  const empty = lib.buildTravelAlbumExportManifest([])
  assert.equal(empty.totalPhotos, 0)
  assert.deepEqual(empty.entries, [])

  const manifest = lib.buildTravelAlbumExportManifest(sampleItems, {
    title: '2026 年度旅行',
    order: 'chronological',
  })
  assert.equal(manifest.title, '2026 年度旅行')
  assert.equal(manifest.totalPhotos, 4)
  assert.deepEqual(manifest.dateRange, { start: '2026-04-02', end: '2026-10-20' })
  assert.equal(manifest.entries[0].order, 1)
  assert.equal(manifest.entries[0].filename, '001-2026-04-02-杭州-西湖断桥.png')
  assert.equal(manifest.entries[3].filename, '004-2026-10-20-北京-香山红叶.png')
})

test('auditTravelPhotoCompleteness detects missing captions, tags, dates, and duplicate dataUrls', () => {
  const empty = lib.auditTravelPhotoCompleteness([])
  assert.equal(empty.totalPhotos, 0)
  assert.equal(empty.completenessPercent, 0)
  assert.deepEqual(empty.itemsNeedingAttention, [])

  const dupItem = {
    ...sampleItems[0],
    id: 'p1-dup',
    placeId: 109,
    caption: '短',
    tags: [],
    visitedOn: '',
  }
  const audit = lib.auditTravelPhotoCompleteness([...sampleItems, dupItem], {
    minCaptionLength: 4,
  })
  assert.equal(audit.totalPhotos, 5)
  assert.equal(audit.missingCaptionCount, 1)
  assert.equal(audit.missingTagsCount, 5)
  assert.equal(audit.duplicateDataUrlCount, 2)
  assert.ok(audit.itemsNeedingAttention.length >= 2)
  assert.equal(audit.itemsNeedingAttention[0].photoKey, '109:p1-dup')
  assert.ok(audit.itemsNeedingAttention[0].issues.includes('short-caption'))
  assert.ok(audit.itemsNeedingAttention[0].issues.includes('missing-tags'))
  assert.ok(audit.itemsNeedingAttention[0].issues.includes('missing-date'))
  assert.ok(audit.itemsNeedingAttention[0].issues.includes('duplicate-data-url'))
})

test('groupTravelPhotoBursts groups same-place same-day photos and picks representative', () => {
  assert.deepEqual(lib.groupTravelPhotoBursts([]), [])

  const burstItem = {
    ...sampleItems[0],
    id: 'p1-burst',
    photoIndex: 1,
  }
  const itemsWithBurst = [...sampleItems, burstItem]

  const groups = lib.groupTravelPhotoBursts(itemsWithBurst, {
    favoritedIds: ['101:p1-burst'],
  })
  assert.equal(groups.length, 4)
  const burstGroup = groups.find((g) => g.placeId === 101 && g.visitedOn === '2026-04-02')
  assert.ok(burstGroup)
  assert.equal(burstGroup.count, 2)
  assert.equal(burstGroup.representative.id, 'p1-burst')

  const burstsOnly = lib.groupTravelPhotoBursts(itemsWithBurst, { minGroupSize: 2 })
  assert.equal(burstsOnly.length, 1)
  assert.equal(burstsOnly[0].placeId, 101)
})

test('selectTravelAlbumCover picks highest-scoring candidate with reasons', () => {
  assert.equal(lib.selectTravelAlbumCover([]), null)

  const cover = lib.selectTravelAlbumCover(sampleItems, {
    favoritedIds: ['101:p2'],
    preferredSeason: 'spring',
    preferredCity: '杭州',
  })
  assert.ok(cover)
  assert.equal(cover.photo.id, 'p2')
  assert.ok(cover.reasons.includes('星标珍藏'))
  assert.ok(cover.reasons.includes('契合季节'))
  assert.ok(cover.reasons.includes('契合城市'))
})

test('detectNearDuplicateTravelPhotos identifies identical dataUrl and same-day city+caption duplicates', () => {
  const empty = lib.detectNearDuplicateTravelPhotos([])
  assert.equal(empty.totalDuplicates, 0)
  assert.equal(empty.uniqueCount, 0)

  const items = [
    ...sampleItems,
    { ...sampleItems[0], id: 'p1-url-dup', placeId: 199 },
    { ...sampleItems[2], id: 'p3-meta-dup', dataUrl: 'data:image/png;base64,EEE' },
  ]
  const report = lib.detectNearDuplicateTravelPhotos(items)
  assert.equal(report.groups.length, 2)
  assert.equal(report.totalDuplicates, 2)
  assert.equal(report.uniqueCount, 4)
  assert.equal(report.groups[0].reason, 'identical-data-url')
  assert.equal(report.groups[1].reason, 'same-day-city-caption')
})

test('balanceTravelMasonryRows groups photos into rows with width percentages summing to 100', () => {
  assert.deepEqual(lib.balanceTravelMasonryRows([]), [])

  const rows = lib.balanceTravelMasonryRows(sampleItems, { maxItemsPerRow: 2 })
  assert.equal(rows.length, 2)
  assert.equal(rows[0].items.length, 2)
  assert.equal(rows[1].items.length, 2)
  for (const row of rows) {
    const sum = row.items.reduce((acc, s) => acc + s.widthPercent, 0)
    assert.ok(Math.abs(sum - 100) < 0.05)
  }
})

test('groupTravelPhotoChapters groups by gap or month with transition summaries and undated fallback', () => {
  assert.deepEqual(lib.groupTravelPhotoChapters([]), [])

  const itemsWithUndated = [
    ...sampleItems,
    { ...sampleItems[0], id: 'p-undated', placeId: 200, visitedOn: '', city: '成都' },
  ]
  const gapChapters = lib.groupTravelPhotoChapters(itemsWithUndated, { gapDays: 10 })
  assert.equal(gapChapters.length, 4)
  assert.equal(gapChapters[0].startDate, '2026-04-02')
  assert.equal(gapChapters[0].transitionFromPrevious, null)
  assert.ok(gapChapters[1].transitionFromPrevious.gapDays > 10)
  assert.equal(gapChapters[1].transitionFromPrevious.cityChanged, true)
  assert.equal(gapChapters[3].chapterId, 'undated')
  assert.equal(gapChapters[3].title, '未标注日期')

  const monthChapters = lib.groupTravelPhotoChapters(sampleItems, { groupBy: 'month' })
  assert.equal(monthChapters.length, 3)
  assert.equal(monthChapters[0].photoCount, 2)
})

test('analyzeTravelPhotoAspectDistribution computes orientation counts and print-fit layout', () => {
  const empty = lib.analyzeTravelPhotoAspectDistribution([])
  assert.equal(empty.total, 0)
  assert.equal(empty.recommendedLayout, 'mixed-masonry')

  const landscapeHeavy = lib.analyzeTravelPhotoAspectDistribution(sampleItems, {
    getDimensions: () => ({ width: 1600, height: 900 }),
  })
  assert.equal(landscapeHeavy.landscapeCount, 4)
  assert.equal(landscapeHeavy.landscapePercent, 100)
  assert.equal(landscapeHeavy.dominantOrientation, 'landscape')
  assert.equal(landscapeHeavy.recommendedLayout, '2-column-landscape')

  const portraitHeavy = lib.analyzeTravelPhotoAspectDistribution(sampleItems, {
    getDimensions: () => ({ width: 900, height: 1600 }),
  })
  assert.equal(portraitHeavy.portraitCount, 4)
  assert.equal(portraitHeavy.recommendedLayout, '3-column-portrait')
})

test('buildTravelPhotoWallShareDigest builds structured digest and shareable text', () => {
  const empty = lib.buildTravelPhotoWallShareDigest([])
  assert.equal(empty.totalPhotos, 0)
  assert.equal(empty.dateRange, '—')

  const digest = lib.buildTravelPhotoWallShareDigest(sampleItems, {
    title: '年度足迹',
    maxHighlights: 2,
    favoritedIds: ['102:p3'],
  })
  assert.equal(digest.title, '年度足迹')
  assert.equal(digest.totalPhotos, 4)
  assert.equal(digest.cityCount, 3)
  assert.equal(digest.dateRange, '2026-04-02 ~ 2026-10-20')
  assert.equal(digest.highlights.length, 2)
  assert.equal(digest.highlights[0].photoKey, '102:p3')
  assert.match(digest.shareText, /年度足迹（2026-04-02 ~ 2026-10-20）/)
})

test('buildTravelPhotoLocationClusters groups by city, tracks multi-visit cities and solo places', () => {
  const empty = lib.buildTravelPhotoLocationClusters([])
  assert.equal(empty.totalClusters, 0)
  assert.deepEqual(empty.multiVisitCities, [])
  assert.deepEqual(empty.soloPlaces, [])

  const report = lib.buildTravelPhotoLocationClusters(sampleItems)
  assert.equal(report.totalClusters, 3)
  assert.equal(report.clusters[0].city, '杭州')
  assert.equal(report.clusters[0].photoCount, 2)
  assert.ok(report.multiVisitCities.includes('杭州'))
  assert.ok(report.soloPlaces.length >= 2)

  const filtered = lib.buildTravelPhotoLocationClusters(sampleItems, { minClusterSize: 2 })
  assert.equal(filtered.totalClusters, 1)
  assert.equal(filtered.clusters[0].city, '杭州')
})

test('buildTravelPhotoBatchSelectionPlan matches ids, detects unmatched and limit overflow', () => {
  const empty = lib.buildTravelPhotoBatchSelectionPlan(sampleItems, [])
  assert.equal(empty.selectedItems.length, 0)
  assert.equal(empty.exceedsLimit, false)
  assert.equal(empty.summary, '未选中可导出的照片')

  const plan = lib.buildTravelPhotoBatchSelectionPlan(
    sampleItems,
    ['101:p1', 'p2', 'missing-id', '101:p1'],
    { maxExportCount: 1 },
  )
  assert.equal(plan.selectedItems.length, 2)
  assert.deepEqual(plan.unmatchedIds, ['missing-id'])
  assert.equal(plan.exceedsLimit, true)
  assert.deepEqual(plan.cities, ['杭州'])
  assert.match(plan.summary, /超出单批上限 1 张/)
})
