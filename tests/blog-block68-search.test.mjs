import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import * as vue from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { parse } from '@vue/compiler-sfc'
import { harness } from './blog-stage6-search.test.mjs'

const settle = async () => { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
const key = (key, extra = {}) => ({ key, preventDefault() { this.prevented = true }, ...extra })
const historyKey = 'tangwz:blog-search-history'
function hits(h, onOpen = () => {}) {
  const opened = [], scrolled = []
  const nodes = ['标题', '摘要', '标签'].map((location, index) => {
    const attributes = new Map()
    const card = { dataset: { searchTitle: `Article ${index}`, searchSlug: `exact-series-slug-${index}` }, querySelector: () => ({ click() { opened.push(index); onOpen(index) } }) }
    const node = { dataset: {}, isConnected: true,
      closest: selector => selector === '[data-search-location]' ? { dataset: { searchLocation: location } } : selector === '[data-search-hit]' ? node : card,
      setAttribute: (name, value) => attributes.set(name, value), removeAttribute: name => attributes.delete(name),
      focus() { h.document.activeElement = node }, scrollIntoView() { scrolled.push(index) }, attributes,
    }
    return node
  })
  h.state.postList.value = { querySelectorAll: () => nodes, contains: node => nodes.includes(node) }
  return { nodes, opened, scrolled }
}

test('Block68 navigates actual highlighted locations with wraparound, labels and exact-card opening without discovery', async () => {
  const h = harness()
  try {
    h.state.search.value = 'Alpha'
    const { nodes, opened, scrolled } = hits(h)
    await settle()
    h.state.refreshSearchLocations()
    assert.equal(h.state.searchLocationCount.value, 3)
    await h.state.navigateSearchLocation(1)
    assert.equal(h.document.activeElement, nodes[0])
    assert.equal(h.state.searchLocationLabel.value, '标题 · Article 0')
    assert.equal(nodes[0].attributes.get('aria-current'), 'true')
    await h.state.navigateSearchLocation(-1)
    assert.equal(h.document.activeElement, nodes[2])
    assert.equal(nodes[0].attributes.has('aria-current'), false)
    h.state.openSearchLocation()
    assert.deepEqual(opened, [2])
    assert.deepEqual(scrolled, [0, 2])
    assert.deepEqual(h.calls, [])
    assert.equal(h.state.search.value, 'Alpha')
    assert.equal(h.state.searchArticleTarget('exact-series-slug-2').name, 'blog-post')
    assert.equal(h.state.searchArticleTarget('exact-series-slug-2').params.slug, 'exact-series-slug-2')
    assert.equal(h.state.searchArticleTarget('exact-series-slug-2').query.find, 'Alpha')
    h.state.search.value = ''
    assert.equal(h.state.searchArticleTarget('exact-series-slug-2').params.slug, 'exact-series-slug-2')
    assert.equal(h.state.searchArticleTarget('exact-series-slug-2').query, undefined)
  } finally { h.stop() }
})

test('Block68 F3 / Shift+F3 navigate highlights, Enter opens only the focused hit, and IME/modifiers/repeat stay inert', async () => {
  const h = harness()
  try {
    h.state.search.value = 'Alpha'
    const { nodes, opened } = hits(h)
    await settle()
    h.state.refreshSearchLocations()
    const first = key('F3')
    h.state.onSearchLocationKeydown(first)
    await settle()
    assert.equal(first.prevented, true)
    assert.equal(h.document.activeElement, nodes[0])
    h.state.onSearchLocationKeydown(key('F3', { shiftKey: true })); await settle()
    assert.equal(h.document.activeElement, nodes[2])
    for (const extra of [{ isComposing: true }, { keyCode: 229 }, { ctrlKey: true }, { altKey: true }, { metaKey: true }, { repeat: true }]) {
      const event = key('F3', extra)
      h.state.onSearchLocationKeydown(event)
      assert.equal(event.prevented, undefined)
    }
    h.state.onSearchLocationKeydown(key('Enter', { target: nodes[1] }))
    assert.deepEqual(opened, [1])
    assert.deepEqual(h.calls, [])
  } finally { h.stop() }
})

test('Block68 query edits and disposal cancel queued navigation and clear active hit state', async () => {
  const h = harness()
  h.state.search.value = 'Alpha'
  const { nodes } = hits(h)
  await settle()
  h.state.refreshSearchLocations()
  await h.state.navigateSearchLocation(1)
  h.state.navigateSearchLocation(1)
  h.state.search.value = 'other'
  await settle()
  assert.equal(h.state.activeSearchLocation.value, -1)
  assert.equal(nodes[0].attributes.has('aria-current'), false)
  assert.notEqual(h.document.activeElement, nodes[1])
  h.state.navigateSearchLocation(1)
  h.stop()
  await settle()
  assert.notEqual(h.document.activeElement, nodes[1])
})

test('Block68 delete and clear history can be undone, while new searches merge ahead of restored entries within six', async () => {
  const h = harness()
  try {
    h.state.search.value = 'draft'
    await h.state.removeHistory('Beta')
    assert.deepEqual(JSON.parse(h.storage.get(historyKey)), ['Alpha', 'Gamma'])
    h.state.undoHistoryRemoval()
    assert.deepEqual(JSON.parse(h.storage.get(historyKey)), ['Alpha', 'Beta', 'Gamma'])
    await h.state.removeHistory()
    assert.equal(h.storage.has(historyKey), false)
    h.state.selectHistory('New')
    h.state.undoHistoryRemoval()
    assert.deepEqual(JSON.parse(h.storage.get(historyKey)), ['New', 'Alpha', 'Beta', 'Gamma'])
    assert.equal(h.state.search.value, 'New')
    assert.deepEqual(h.calls, [])
  } finally { h.stop() }
})

test('Block73 batch history removal restores original order or merges behind newer searches up to the limit', async () => {
  const h = harness()
  try {
    const history = () => JSON.parse(h.storage.get(historyKey))
    await h.state.removeHistory(['Alpha', 'Gamma'])
    assert.deepEqual(history(), ['Beta'])
    h.state.undoHistoryRemoval()
    assert.deepEqual(history(), ['Alpha', 'Beta', 'Gamma'])
    await h.state.removeHistory(['Alpha', 'Beta'])
    for (const term of ['One', 'Two', 'Three', 'Four']) h.state.selectHistory(term)
    h.state.undoHistoryRemoval()
    assert.deepEqual(history(), ['Four', 'Three', 'Two', 'One', 'Gamma', 'Alpha'])
    assert.equal(h.state.search.value, 'Four')
    assert.deepEqual(h.calls, [])
  } finally { h.stop() }
})

test('Block68 selective empty recovery clears only conflicting facets, keeps query and saved scope, and never fetches', async () => {
  const h = harness({ query: { q: 'Alpha' } })
  try {
    h.state.activeTag.value = 'Missing'
    h.state.selectedCollection.value = '系列:Missing'
    await settle() // existing explicit facet changes may discover; recovery itself must not
    const before = h.calls.length
    h.state.savedOnly.value = true
    h.savedSlugs.value = new Set(['one'])
    h.state.archiveFilter.value = { year: 2024, month: 2 }
    h.state.relaxSearchFacets()
    await settle()
    assert.equal(h.state.search.value, 'Alpha')
    assert.equal(h.state.activeTag.value, '')
    assert.equal(h.state.selectedCollection.value, '')
    assert.equal(h.state.archiveFiltering.value, false)
    assert.equal(h.state.savedOnly.value, true)
    assert.equal(h.state.filteredPosts.value.length, 1)
    assert.equal(h.calls.length, before)
  } finally { h.stop() }
})

test('Block68 article handoff uses find only for valid active searches and preserves legacy simple hrefs otherwise', () => {
  const h = harness(), router = articleRouter()
  try {
    const href = () => router.resolve(h.state.searchArticleTarget('exact-series-slug')).href
    assert.equal(href(), '/blog/exact-series-slug')
    h.state.search.value = '  Café  '
    const withQuery = h.state.searchArticleTarget('exact-series-slug')
    assert.equal(withQuery.params.slug, 'exact-series-slug')
    assert.equal(withQuery.query.find, 'Café')
    h.state.search.value = 'x'.repeat(81)
    assert.equal(href(), '/blog/exact-series-slug')
    h.state.search.value = '\ud83d'
    assert.equal(href(), '/blog/exact-series-slug')
    h.state.search.value = '中文'
    const unicode = h.state.searchArticleTarget('exact-series-slug')
    assert.equal(unicode.params.slug, 'exact-series-slug')
    assert.equal(unicode.query.find, '中文')
  } finally { h.stop(); router.options.history.destroy() }
})

// Resolve the real title-link binding against the production article route shape.
// In-memory routing checks URL encoding/decoding, not browser layout or server reads.
const listSource = readFileSync(new URL('../src/views/BlogListView.vue', import.meta.url), 'utf8')
const titleLink = parse(listSource).descriptor.template.content.match(/<RouterLink class="read-post"[\s\S]*?<\/RouterLink>/)[0]
const renderTitleLink = vue.compile(titleLink, { isCustomElement: tag => ['RouterLink', 'BlogSearchHighlight'].includes(tag) })
function titleTarget(h, slug) {
  return renderTitleLink({ post: { slug, title: 'Alpha' }, search: h.state.search.value,
    searchArticleTarget: h.state.searchArticleTarget, scheduleSearchLocations() {} }, []).props.to
}
function articleRouter() {
  const source = readFileSync(new URL('../src/router/index.ts', import.meta.url), 'utf8')
  const path = source.match(/\{ path: '([^']+)', name: 'blog-post'/)[1]
  return createRouter({ history: createMemoryHistory(), routes: [
    { path: '/blog', name: 'blog', component: {} },
    { path, name: 'blog-post', component: {} },
    { path: '/:pathMatch(.*)*', name: 'not-found', component: {} },
  ] })
}
function assertArticleRoute(route, slug, find) {
  assert.equal(route.name, 'blog-post', `article route for ${JSON.stringify(slug)}`)
  assert.deepEqual({ ...route.params }, { slug }, 'the URL must preserve the complete literal slug')
  assert.equal(route.hash, '', 'slug characters must not create an anchor')
  assert.deepEqual({ ...route.query }, find ? { find } : {}, 'only an eligible find query is carried over')
}

test('Block103 rendered result links preserve reserved slugs and only eligible find queries through URL round trips', t => {
  const h = harness(), router = articleRouter()
  t.after(() => { h.stop(); router.options.history.destroy() })
  const slugs = ['plain-slug', 'next?draft=1', 'older#part', 'folder/chapter%20', 'percent%2F', '中文 空格', 'a+b&c=d']
  const searches = [
    { query: '', mode: 'phrase' }, { query: '   ', mode: 'phrase' },
    { query: '  Café  ', mode: 'phrase', find: 'Café' }, { query: '中文', mode: 'phrase', find: '中文' },
    { query: 'x'.repeat(81), mode: 'phrase' }, { query: '\ud83d', mode: 'phrase' },
    ...['all', 'any', 'advanced'].map(mode => ({ query: 'Alpha Beta', mode })),
  ]
  for (const { query, mode, find } of searches) {
    h.state.search.value = query
    h.state.searchMode.value = mode
    for (const slug of slugs) {
      const resolved = router.resolve(titleTarget(h, slug))
      assertArticleRoute(resolved, slug, find)
      // Covers opening/copying an actual href, including percent escapes and encoded '/'.
      assertArticleRoute(router.resolve(resolved.href), slug, find)
    }
  }
  assert.deepEqual(h.calls, [], 'forming links never discovers or fetches articles')
})

test('Block103 F3 then Enter follows the same exact encoded title target as a direct link', async t => {
  const h = harness(), router = articleRouter()
  t.after(() => { h.stop(); router.options.history.destroy() })
  await router.push('/blog?q=Alpha&tag=Notes#keep')
  h.state.search.value = 'Alpha'
  const slugs = ['older#part', 'next?draft=1', 'folder/chapter%20']
  let navigation
  const { nodes, opened } = hits(h, index => { navigation = router.push(titleTarget(h, slugs[index])) })
  await settle()
  h.state.refreshSearchLocations()
  for (let index = 0; index < slugs.length; index++) {
    h.state.onSearchLocationKeydown(key('F3'))
    await settle()
    assert.equal(h.document.activeElement, nodes[index])
    const event = key('Enter', { target: nodes[index] })
    h.state.onSearchLocationKeydown(event)
    assert.equal(event.prevented, true)
    await navigation
    assertArticleRoute(router.currentRoute.value, slugs[index], 'Alpha')
    assert.equal(router.currentRoute.value.fullPath, router.resolve(titleTarget(h, slugs[index])).fullPath)
  }
  assert.deepEqual(opened, [0, 1, 2])
  assert.deepEqual(h.calls, [], 'opening a hit adds no list discovery request')
})

test('Block68 actual templates expose location controls, tag highlights, undo and contextual empty guidance without eager dependencies', () => {
  const source = readFileSync(new URL('../src/views/BlogListView.vue', import.meta.url), 'utf8')
  const highlight = readFileSync(new URL('../src/components/BlogSearchHighlight.vue', import.meta.url), 'utf8')
  assert.match(source, /上一处/)
  assert.match(source, /下一处/)
  assert.match(source, /@click="undoHistoryRemoval"/)
  assert.match(source, /@relax="relaxSearchFacets"/)
  const empty = readFileSync(new URL('../src/components/BlogListEmpty.vue', import.meta.url), 'utf8')
  assert.match(empty, /@click="emit\('relax'\)"/)
  assert.match(empty, /@click="emit\('showAll'\)"/)
  assert.match(empty, /@click="emit\('edit'\)"/)
  assert.match(source, /matchingSearchTags\(post.tags\)/)
  assert.match(source, /F3/)
  assert.match(highlight, /data-search-hit/)
  assert.doesNotMatch(source, /import \{[^\n]*highlightSearchText/)
})
