import test from 'node:test'
import assert from 'node:assert/strict'

import {
  analyzeHubSearchIntent,
  buildHubSearchDeepResults,
  buildHubSearchFacetCounts,
  buildHubSearchShortcuts,
  buildRouteEntries,
  buildZeroResultRecoverySuggestions,
  computeFuzzyMatchScore,
  expandHubSearchQuerySynonyms,
  extractHubSearchEntities,
  extractMatchedSnippetHighlight,
  filterHubEntriesByFacet,
  highlightHubSearchSnippet,
  postsToSearchEntries,
  rankHubSearch,
  rankHubSearchWithRecency,
  rerankHubSearchByFacet,
  scoreHubEntryWithRecency,
  suggestHubSearchQueries,
  matchHubEntryWithFacetedFilters,
  rankHubEntriesByWeightedTags,
  buildSearchHistorySuggestions,
} from '../src/lib/hubSearch.ts'

test('buildRouteEntries includes profiles and all hub routes', () => {
  const entries = buildRouteEntries('Tangwz', 'Lixq')
  const routes = new Set(entries.map((entry) => entry.to))
  for (const expected of ['/tangwz', '/lixq', '/blog', '/love', '/trips', '/memories', '/todos', '/guestbook', '/about', '/nest']) {
    assert.equal(routes.has(expected), true, `missing route ${expected}`)
  }
  assert.equal(entries.every((entry) => entry.kind === 'route'), true)
})

test('postsToSearchEntries maps blog posts with tags and encoded slugs', () => {
  const entries = postsToSearchEntries([
    {
      slug: 'hello world',
      title: 'Hello World',
      summary: 'First post summary',
      tags: 'vue, cloudflare, notes',
      author: 'tangwz',
      created_at: 1,
      updated_at: 2,
    },
  ])
  assert.equal(entries.length, 1)
  assert.equal(entries[0].to, '/blog/hello%20world')
  assert.equal(entries[0].kind, 'post')
  assert.deepEqual(entries[0].tags, ['vue', 'cloudflare', 'notes'])
  assert.equal(entries[0].subtitle, 'vue · cloudflare — First post summary')
})

test('rankHubSearch returns empty for blank query and ranks exact/prefix matches first', () => {
  const entries = [
    ...buildRouteEntries('Tangwz', 'Lixq'),
    ...postsToSearchEntries([
      {
        slug: 'nest-notes',
        title: '小窝装修记录',
        summary: '记录三维小窝的灯光调整',
        tags: 'nest, 3d',
        author: 'tangwz',
        created_at: 1,
        updated_at: 1,
      },
    ]),
  ]

  assert.deepEqual(rankHubSearch(entries, '   '), [])

  const blogResults = rankHubSearch(entries, 'blog')
  assert.equal(blogResults[0].to, '/blog')

  const nestResults = rankHubSearch(entries, '小窝')
  assert.equal(nestResults.length, 2)
  assert.equal(nestResults[0].to, '/blog/nest-notes')
  assert.equal(nestResults[1].to, '/nest')
})

test('rankHubSearch respects limit and case-insensitive tag matching', () => {
  const posts = postsToSearchEntries(
    Array.from({ length: 15 }, (_, index) => ({
      slug: `post-${index}`,
      title: `Article ${index}`,
      summary: 'notes',
      tags: 'TypeScript',
      author: 'tangwz',
      created_at: index,
      updated_at: index,
    })),
  )

  const results = rankHubSearch(posts, 'typescript', 5)
  assert.equal(results.length, 5)
})

test('analyzeHubSearchIntent classifies empty, filter, action, read, navigate, and explore queries', () => {
  assert.equal(analyzeHubSearchIntent('   ').intent, 'empty')
  assert.equal(analyzeHubSearchIntent('tag:vue').intent, 'filter')
  assert.equal(analyzeHubSearchIntent('action:toggle-theme').intent, 'action')
  assert.equal(analyzeHubSearchIntent('post:hello').intent, 'read')
  assert.equal(analyzeHubSearchIntent('/nest').intent, 'navigate')
  assert.equal(analyzeHubSearchIntent('random-keyword').intent, 'explore')
})

test('buildHubSearchShortcuts returns macros, matching actions, and recent routes within limit', () => {
  const entries = [
    ...buildRouteEntries('Tangwz', 'Lixq'),
    {
      id: 'action:theme',
      title: '切换主题',
      subtitle: '深色/浅色外观',
      to: '',
      kind: 'action',
      action: 'toggle-theme',
      keywords: ['theme', '深色'],
      shortcutHint: 'T',
    },
  ]

  const shortcuts = buildHubSearchShortcuts(entries, '切换', {
    limit: 3,
    recentRoutes: ['/nest'],
  })
  assert.equal(shortcuts.length <= 3, true)
  assert.equal(shortcuts.some((item) => item.kind === 'action' && item.action === 'toggle-theme'), true)
})

test('buildHubSearchDeepResults enriches base search results with intent and shortcuts', () => {
  const entries = [
    ...buildRouteEntries('Tangwz', 'Lixq'),
    ...postsToSearchEntries([
      {
        slug: 'nest-notes',
        title: '小窝装修记录',
        summary: '记录三维小窝的灯光调整',
        tags: 'nest, 3d',
        author: 'tangwz',
        created_at: 1,
        updated_at: 1,
      },
    ]),
  ]

  const deep = buildHubSearchDeepResults(entries, '小窝', {
    recentRoutes: ['/blog'],
    shortcutLimit: 2,
  })
  assert.equal(deep.intentAnalysis.intent, 'navigate')
  assert.equal(deep.shortcuts.length <= 2, true)
  assert.equal(deep.results.length > 0, true)
})

test('highlightHubSearchSnippet splits text into matched and unmatched segments', () => {
  const segments = highlightHubSearchSnippet('Hello Vue and Cloudflare', ['vue', 'cloud'])
  assert.deepEqual(segments, [
    { text: 'Hello ', matched: false },
    { text: 'Vue', matched: true },
    { text: ' and ', matched: false },
    { text: 'Cloud', matched: true },
    { text: 'flare', matched: false },
  ])
  assert.deepEqual(highlightHubSearchSnippet('Plain text', []), [{ text: 'Plain text', matched: false }])
})

test('suggestHubSearchQueries prioritizes recent queries and deduplicates matches', () => {
  const entries = buildRouteEntries('Tangwz', 'Lixq')
  const suggestions = suggestHubSearchQueries(entries, 'blog', ['blog', 'blog notes'], 4)
  assert.equal(suggestions[0], 'blog')
  assert.equal(suggestions[1], 'blog notes')
  assert.equal(suggestions.length <= 4, true)
  assert.equal(new Set(suggestions.map((s) => s.toLowerCase())).size, suggestions.length)
})

test('computeFuzzyMatchScore scores exact, substring, subsequence, and non-matching strings', () => {
  assert.equal(computeFuzzyMatchScore('nest', 'nest'), 1)
  assert.equal(computeFuzzyMatchScore('nest', 'nest-notes') > 0.75, true)
  const subseq = computeFuzzyMatchScore('nst', 'nest')
  assert.equal(subseq > 0 && subseq <= 0.7, true)
  assert.equal(computeFuzzyMatchScore('xyz', 'nest'), 0)
})

test('expandHubSearchQuerySynonyms expands aliases and command macros with deduplication', () => {
  const expanded = expandHubSearchQuerySynonyms('ql', 4)
  assert.equal(expanded.originalQuery, 'ql')
  assert.equal(expanded.macroMatched, null)
  assert.equal(expanded.expandedTerms.includes('ql'), true)
  assert.equal(expanded.expandedTerms.includes('情侣'), true)
  assert.equal(expanded.expandedTerms.length <= 4, true)

  const macroExpanded = expandHubSearchQuerySynonyms('macro:trip', 6)
  assert.equal(macroExpanded.macroMatched?.id, 'macro:trip-prep')
  assert.equal(macroExpanded.expandedTerms.includes('旅行'), true)
  assert.equal(macroExpanded.expandedTerms.includes('清单'), true)
})

test('buildHubSearchFacetCounts aggregates kind, category, and top tags', () => {
  const entries = [
    ...buildRouteEntries('Tangwz', 'Lixq'),
    ...postsToSearchEntries([
      {
        slug: 'vue-tips',
        title: 'Vue Tips',
        summary: 'notes',
        tags: 'vue, typescript',
        author: 'tangwz',
        created_at: 1,
        updated_at: 1,
      },
      {
        slug: 'cf-workers',
        title: 'Cloudflare Workers',
        summary: 'notes',
        tags: 'cloudflare, vue',
        author: 'lixq',
        created_at: 2,
        updated_at: 2,
      },
    ]),
  ]

  const facets = buildHubSearchFacetCounts(entries, 3)
  assert.equal(facets.total, entries.length)
  assert.equal(facets.byKind.route, 10)
  assert.equal(facets.byKind.post, 2)
  assert.equal(facets.byKind.action, 0)
  assert.equal(facets.byCategory.core, 4)
  assert.equal(facets.byCategory.life, 4)
  assert.equal(facets.byCategory.content, 4)
  assert.equal(facets.topTags[0].tag, 'vue')
  assert.equal(facets.topTags[0].count, 2)
  assert.equal(facets.topTags.length <= 3, true)
})

test('scoreHubEntryWithRecency and rankHubSearchWithRecency boost fresher posts', () => {
  const nowMs = Date.UTC(2026, 11, 13)
  const oldPost = postsToSearchEntries([
    {
      slug: 'old-vue',
      title: 'Vue Notes',
      summary: 'older',
      tags: 'vue',
      author: 'tangwz',
      created_at: Math.floor((nowMs - 180 * 86400 * 1000) / 1000),
      updated_at: Math.floor((nowMs - 180 * 86400 * 1000) / 1000),
    },
  ])[0]
  const freshPost = postsToSearchEntries([
    {
      slug: 'fresh-vue',
      title: 'Vue Notes',
      summary: 'newer',
      tags: 'vue',
      author: 'tangwz',
      created_at: Math.floor((nowMs - 1 * 86400 * 1000) / 1000),
      updated_at: Math.floor((nowMs - 1 * 86400 * 1000) / 1000),
    },
  ])[0]

  const oldScore = scoreHubEntryWithRecency(oldPost, 'vue notes', { nowMs })
  const freshScore = scoreHubEntryWithRecency(freshPost, 'vue notes', { nowMs })
  assert.equal(oldScore.baseScore, freshScore.baseScore)
  assert.equal(freshScore.recencyBoost > oldScore.recencyBoost, true)
  assert.equal(freshScore.score > oldScore.score, true)

  const ranked = rankHubSearchWithRecency([oldPost, freshPost], 'vue notes', { nowMs, limit: 2 })
  assert.equal(ranked[0].id, 'post:fresh-vue')
  assert.equal(ranked[1].id, 'post:old-vue')
  assert.deepEqual(rankHubSearchWithRecency([oldPost, freshPost], '   ', { nowMs }), [])
})

test('filterHubEntriesByFacet filters by kind, category, and tag and updates facet counts', () => {
  const entries = [
    ...buildRouteEntries('Tangwz', 'Lixq'),
    ...postsToSearchEntries([
      {
        slug: 'vue-tips',
        title: 'Vue Tips',
        summary: 'notes',
        tags: 'vue, typescript',
        author: 'tangwz',
        created_at: 1,
        updated_at: 1,
      },
      {
        slug: 'cf-workers',
        title: 'Cloudflare Workers',
        summary: 'notes',
        tags: 'cloudflare, vue',
        author: 'lixq',
        created_at: 2,
        updated_at: 2,
      },
    ]),
  ]

  const postsOnly = filterHubEntriesByFacet(entries, { kind: 'post', tag: 'TypeScript' })
  assert.equal(postsOnly.entries.length, 1)
  assert.equal(postsOnly.entries[0].id, 'post:vue-tips')
  assert.equal(postsOnly.facets.total, 1)
  assert.equal(postsOnly.facets.byKind.post, 1)
  assert.equal(postsOnly.facets.byCategory.content, 1)
})

test('extractHubSearchEntities extracts tags, authors, routes, years, exclusions, and residual query', () => {
  const parsed = extractHubSearchEntities('tag:Vue #TypeScript @tangwz author:lixq /nest 2026 -draft 小窝')
  assert.deepEqual(parsed.tags, ['vue', 'typescript'])
  assert.deepEqual(parsed.authors, ['tangwz', 'lixq'])
  assert.deepEqual(parsed.routePaths, ['/nest'])
  assert.deepEqual(parsed.years, [2026])
  assert.deepEqual(parsed.excludedTerms, ['draft'])
  assert.equal(parsed.residualQuery, '小窝')
})

test('rerankHubSearchByFacet boosts matching kind, category, and preferred tags', () => {
  const entries = [
    ...buildRouteEntries('Tangwz', 'Lixq'),
    ...postsToSearchEntries([
      {
        slug: 'vue-guide',
        title: 'Vue Guide',
        summary: 'vue tips',
        tags: 'vue, typescript',
        author: 'tangwz',
        created_at: 1,
        updated_at: 1,
      },
      {
        slug: 'vue-blog',
        title: 'Vue Notes',
        summary: 'vue notes',
        tags: 'vue',
        author: 'lixq',
        created_at: 2,
        updated_at: 2,
      },
    ]),
  ]

  const reranked = rerankHubSearchByFacet(entries, 'vue', {
    preferredKind: 'post',
    preferredCategory: 'content',
    preferredTags: ['typescript'],
    limit: 5,
  })
  assert.equal(reranked[0].id, 'post:vue-guide')
  assert.equal(reranked[0].score > reranked[1].score, true)
  assert.deepEqual(rerankHubSearchByFacet(entries, '   '), [])
})

test('buildZeroResultRecoverySuggestions provides relaxed query, fuzzy matches, popular tags, and fallbacks', () => {
  const entries = [
    ...buildRouteEntries('Tangwz', 'Lixq'),
    ...postsToSearchEntries([
      {
        slug: 'cloudflare-workers',
        title: 'Cloudflare Workers',
        summary: 'edge runtime',
        tags: 'cloudflare, workers',
        author: 'tangwz',
        created_at: 1,
        updated_at: 1,
      },
    ]),
  ]

  const recovery = buildZeroResultRecoverySuggestions(entries, 'tag:nonexistent cldflare', 3)
  assert.equal(recovery.relaxedQuery, 'cldflare')
  assert.equal(recovery.fuzzyMatches.some((m) => m.id === 'post:cloudflare-workers'), true)
  assert.equal(recovery.popularTags.includes('cloudflare'), true)
  assert.equal(recovery.fallbackEntries.length, 3)
  assert.equal(recovery.fallbackEntries.every((e) => e.kind === 'route'), true)
})

test('extractMatchedSnippetHighlight extracts focused context window with highlight segments', () => {
  const longText = '这是一段很长的背景介绍文字，用来测试当搜索关键词出现在文章摘要较靠后位置时，能否正确截取包含 Cloudflare Workers 部署指南 的上下文片段。'
  const res = extractMatchedSnippetHighlight(longText, 'Cloudflare Workers', 36)
  assert.equal(res.hasMatch, true)
  assert.equal(res.snippet.includes('Cloudflare Workers'), true)
  assert.equal(res.segments.some((s) => s.matched && s.text.toLowerCase().includes('cloudflare')), true)

  const noMatch = extractMatchedSnippetHighlight(longText, 'nonexistent', 24)
  assert.equal(noMatch.hasMatch, false)
  assert.equal(noMatch.snippet.endsWith('…'), true)
  assert.equal(noMatch.segments.every((s) => !s.matched), true)

  const empty = extractMatchedSnippetHighlight('', 'vue', 24)
  assert.deepEqual(empty, { snippet: '', segments: [], hasMatch: false })
})

test('matchHubEntryWithFacetedFilters evaluates scope, tag, author, exclusion, and tokens', () => {
  const [post] = postsToSearchEntries([
    {
      slug: 'vue-cf',
      title: 'Vue on Cloudflare',
      summary: 'edge guide',
      tags: 'vue, cloudflare',
      author: 'tangwz',
      created_at: 1,
      updated_at: 1,
    },
  ])

  const hit = matchHubEntryWithFacetedFilters(post, 'post: tag:vue author:tangwz -draft cloudflare')
  assert.equal(hit.matched, true)
  assert.equal(hit.matchedFacets.includes('scope:post'), true)
  assert.equal(hit.matchedFacets.includes('tag:vue'), true)
  assert.equal(hit.matchedFacets.includes('author:tangwz'), true)

  const excluded = matchHubEntryWithFacetedFilters(post, 'vue -edge')
  assert.equal(excluded.matched, false)

  const wrongScope = matchHubEntryWithFacetedFilters(post, 'route: vue')
  assert.equal(wrongScope.matched, false)
})

test('rankHubEntriesByWeightedTags boosts entries with matching preferred tags', () => {
  const entries = postsToSearchEntries([
    {
      slug: 'vue-a',
      title: 'Vue Notes',
      summary: 'notes',
      tags: 'vue',
      author: 'tangwz',
      created_at: 1,
      updated_at: 1,
    },
    {
      slug: 'vue-b',
      title: 'Vue Notes',
      summary: 'notes',
      tags: 'vue, typescript',
      author: 'lixq',
      created_at: 2,
      updated_at: 2,
    },
  ])

  const ranked = rankHubEntriesByWeightedTags(entries, { TypeScript: 25 }, 'vue', 5)
  assert.equal(ranked[0].id, 'post:vue-b')
  assert.equal((ranked[0].score ?? 0) > (ranked[1].score ?? 0), true)

  const noQueryRanked = rankHubEntriesByWeightedTags(entries, { typescript: 15 }, '', 1)
  assert.equal(noQueryRanked.length, 1)
  assert.equal(noQueryRanked[0].id, 'post:vue-b')
})

test('buildSearchHistorySuggestions ranks exact, prefix, substring, and subsequence matches with dedup', () => {
  const history = ['Vue', 'vue', 'vue router', 'my vue notes', 'vuer', 'cloudflare']
  const suggestions = buildSearchHistorySuggestions(history, 'vue', 4)
  assert.deepEqual(suggestions, ['Vue', 'vue router', 'vuer', 'my vue notes'])

  const blank = buildSearchHistorySuggestions(history, '   ', 3)
  assert.deepEqual(blank, ['Vue', 'vue router', 'my vue notes'])
})
