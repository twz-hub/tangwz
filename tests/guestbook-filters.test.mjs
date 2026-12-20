import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { compileTemplate, parse } from '@vue/compiler-sfc'
import * as vue from 'vue'

const helperSource = readFileSync(new URL('../src/lib/guestbook-filters.ts', import.meta.url), 'utf8')
const helperScript = ts.transpileModule(helperSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const helperModule = { exports: {} }
vm.runInNewContext(helperScript, { module: helperModule, exports: helperModule.exports })
const {
  filterGuestbookThreads,
  formatGuestbookDateKey,
  matchesGuestbookLinkage,
  resolveGuestbookLocalDateRange,
  selectVisibleGuestbookThreads,
} = helperModule.exports

const message = (id, createdAt, options = {}) => ({
  id,
  nickname: options.nickname ?? `author-${id}`,
  content: options.content ?? `content-${id}`,
  created_at: createdAt,
  parent_id: options.parent_id ?? null,
})

test('guestbook cross-page date links and date-only highlights share the visitor local calendar day', () => {
  const originalTimezone = process.env.TZ
  process.env.TZ = 'America/Los_Angeles'
  try {
    const timestamp = Date.parse('2026-12-20T00:30:00.000Z')
    const localDate = '2026-12-19'
    const date = formatGuestbookDateKey(timestamp)
    const linkedMessage = message(1, timestamp, { nickname: '', content: 'A same-day note' })
    assert.equal(date, localDate)
    assert.equal(matchesGuestbookLinkage(linkedMessage, { date }), true)
    assert.equal(matchesGuestbookLinkage(linkedMessage, { date: '2026-12-20' }), false)
    assert.equal(matchesGuestbookLinkage(linkedMessage, { date }, true), false)
    assert.equal(formatGuestbookDateKey(0), '1969-12-31')
    assert.equal(formatGuestbookDateKey(Number.NaN), '')
    assert.equal(formatGuestbookDateKey(Number.POSITIVE_INFINITY), '')
  } finally {
    if (originalTimezone === undefined) delete process.env.TZ
    else process.env.TZ = originalTimezone
  }
})

test('guestbook cross-page linkage retains place and text matches with date matching kept exact', () => {
  const timestamp = new Date(2026, 11, 20, 12).getTime()
  const target = message(1, timestamp, { nickname: 'Visitor', content: 'Notes from Paris' })
  assert.equal(matchesGuestbookLinkage(target, { place: 'Paris' }), true)
  assert.equal(matchesGuestbookLinkage(target, { highlight: 'visitor' }), true)
  assert.equal(matchesGuestbookLinkage(target, { date: '2026-12-2' }), false)
})

test('local date range includes both calendar dates and excludes adjacent instants', () => {
  const originalTimezone = process.env.TZ
  process.env.TZ = 'America/Los_Angeles'
  try {
    const range = resolveGuestbookLocalDateRange('2025-01-15', '2025-01-16')
    const start = new Date(2025, 0, 15).getTime()
    const nextStart = new Date(2025, 0, 17).getTime()
    assert.equal(range.valid, true)
    assert.equal(range.fromInclusive, start)
    assert.equal(range.toExclusive, nextStart)
    assert.deepEqual(
      Array.from(filterGuestbookThreads([
        message(1, start - 1),
        message(2, start),
        message(3, nextStart - 1),
        message(4, nextStart),
      ], { dateFrom: '2025-01-15', dateTo: '2025-01-16' }), (item) => item.id),
      [2, 3],
    )
  } finally {
    if (originalTimezone === undefined) delete process.env.TZ
    else process.env.TZ = originalTimezone
  }
})

test('local calendar bounds follow DST transitions instead of adding fixed 24-hour days', () => {
  const originalTimezone = process.env.TZ
  process.env.TZ = 'America/New_York'
  try {
    const springForward = resolveGuestbookLocalDateRange('2025-03-09', '2025-03-09')
    const springStart = new Date(2025, 2, 9).getTime()
    const nextDayStart = new Date(2025, 2, 10).getTime()
    assert.equal(springForward.fromInclusive, springStart)
    assert.equal(springForward.toExclusive, nextDayStart)
    assert.equal(nextDayStart - springStart, 23 * 60 * 60 * 1000)
    assert.deepEqual(
      Array.from(filterGuestbookThreads([message(1, springStart), message(2, nextDayStart - 1), message(3, nextDayStart)], {
        dateFrom: '2025-03-09',
        dateTo: '2025-03-09',
      }), (item) => item.id),
      [1, 2],
    )
  } finally {
    if (originalTimezone === undefined) delete process.env.TZ
    else process.env.TZ = originalTimezone
  }
})

test('empty dates remain unbounded while impossible and reversed ranges are invalid', () => {
  const empty = resolveGuestbookLocalDateRange()
  assert.equal(empty.valid, true)
  assert.equal(empty.error, '')
  assert.equal(empty.fromInclusive, null)
  assert.equal(empty.toExclusive, null)
  for (const [from, to] of [['2025-02-30', ''], ['2025-01-03', '2025-01-02']]) {
    const range = resolveGuestbookLocalDateRange(from, to)
    assert.equal(range.valid, false)
    assert.notEqual(range.error, '')
    assert.equal(filterGuestbookThreads([message(1, 0)], { dateFrom: from, dateTo: to }).length, 0)
  }
})

test('blank nicknames search as the displayed anonymous author label', () => {
  const root = message(1, 1, { nickname: '', content: 'hello' })
  assert.deepEqual(Array.from(filterGuestbookThreads([root], { query: '匿名', searchScope: 'author' }), (item) => item.id), [1])
})

test('author, search scope, date, and reply-state facets are conjunctive', () => {
  const start = new Date(2025, 0, 1).getTime()
  const roots = [
    message(1, start + 1000, { nickname: 'Alice', content: 'root note' }),
    message(2, start + 2000, { nickname: 'Alice', content: 'other root' }),
    message(3, start - 1, { nickname: 'Alice', content: 'old root' }),
  ]
  const replies = {
    1: [message(11, start + 3000, { nickname: 'Bob', content: 'needle reply', parent_id: 1 })],
    2: [],
    3: [message(31, start + 1000, { nickname: 'Bob', content: 'needle old', parent_id: 3 })],
  }
  const result = filterGuestbookThreads(roots, {
    author: 'Alice',
    dateFrom: '2025-01-01',
    dateTo: '2025-01-01',
    replyFacet: 'with-replies',
    query: 'needle',
    searchScope: 'reply',
    repliesFor: (rootId) => replies[rootId] ?? [],
  })
  assert.deepEqual(Array.from(result, (item) => item.id), [1])
  assert.deepEqual(Array.from(filterGuestbookThreads(roots, { replyFacet: 'without-replies', repliesFor: (id) => replies[id] ?? [] }), (item) => item.id), [2])
})

test('moderated replies do not match facets or search, and visible descendants keep their root branch', () => {
  const root = message(1, 1, { content: 'visible root' })
  const hiddenReply = message(2, 2, { content: 'secret phrase', parent_id: 1 })
  const descendantOfHidden = message(3, 3, { content: 'visible child', parent_id: 2 })
  const visibleReply = message(4, 4, { content: 'ordinary response', parent_id: 1 })
  const hiddenRoot = message(5, 5, { parent_id: null })
  const replyToHiddenRoot = message(6, 6, { parent_id: 5 })
  const grouped = {
    topLevel: [root, hiddenRoot],
    repliesByParent: { 1: [hiddenReply, descendantOfHidden, visibleReply], 5: [replyToHiddenRoot] },
  }
  const visible = selectVisibleGuestbookThreads(grouped, (item) => ![2, 3, 5, 6].includes(item.id))
  const repliesFor = (id) => visible.repliesByParent[id] ?? []

  assert.deepEqual(Array.from(visible.topLevel, (item) => item.id), [1])
  assert.deepEqual(Array.from(visible.messages, (item) => item.id), [1, 4])
  assert.deepEqual(Array.from(filterGuestbookThreads(visible.topLevel, { replyFacet: 'with-replies', repliesFor }), (item) => item.id), [1])
  assert.equal(filterGuestbookThreads(visible.topLevel, { query: 'secret phrase', repliesFor }).length, 0)
  assert.equal(filterGuestbookThreads(visible.topLevel, { replyFacet: 'without-replies', repliesFor }).length, 0)
})

test('GuestbookView wires local date pickers, visible threads, removable facet chips, and complete reset', () => {
  const source = readFileSync(new URL('../src/views/GuestbookView.vue', import.meta.url), 'utf8')
  const options = readFileSync(new URL('../src/components/guestbook/GuestbookReaderOptions.vue', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /import DatePicker/)
  assert.match(source, /useGuestbookReaderPanel\(\(\) => import\('@\/components\/guestbook\/GuestbookReaderOptions\.vue'\)/)
  assert.match(options, /import DatePicker from '@\/components\/DatePicker\.vue'/)
  assert.match(options, /<DatePicker\s+:id="`\$\{prefix\}-from`" v-model="dateFrom"/)
  assert.match(options, /<DatePicker\s+:id="`\$\{prefix\}-to`" v-model="dateTo"/)
  assert.match(options, /const prefix = `guestbook-reader-\$\{useId\(\)\}`/)
  assert.match(source, /v-model:date-from="dateFrom"/)
  assert.match(source, /v-model:date-to="dateTo"/)
  assert.match(source, /起止日均包含/)
  assert.match(source, /v-if="!dateRange\.valid" class="error" role="alert">\{\{ dateRange\.error \}\}/)
  assert.match(source, /replyFacet\.value = 'all'/)
  assert.doesNotMatch(source, /GuestbookModerationPanel|wallTab[^\n]*'moderation'|留言审核/)
  assert.match(source, /:history="searchHistory"/)
  assert.match(options, /v-if="history\.length" class="wall-search-history"/)
  assert.match(source, /@click="removeFilterChip\(chip\.key\)"/)
  assert.match(source, /@click="clearAllFilters">清除全部筛选/)
  assert.match(source, /searchScope\.value = 'all'/)
  assert.match(source, /\.wall-filters\{display:grid/)
  assert.match(options, /\.wall-date-range\s*\{/)
  assert.match(source, /dateFrom\.value = ''/)
  assert.match(source, /dateTo\.value = ''/)
  assert.match(source, /onlyFeatured\.value = false/)
  assert.match(source, /activeReactionFilter\.value = null/)
  assert.match(source, /:all-messages="visibleThreadMessages"/)
  assert.match(source, /:replies-by-parent="visibleThreads\.repliesByParent"/)
  assert.match(source, /countUnreadGuestbookReplies\(visibleThreadMessages\.value/)
  assert.match(source, /markAllGuestbookRepliesRead\(visibleThreadMessages\.value/)
  assert.match(source, /const visibleThreadMessages = computed\(\(\) => visibleThreads\.value\.messages\)/)
  assert.match(source, /async function loadMessages\(\): Promise<boolean>/)
  assert.match(source, /loading\.value = messages\.value\.length === 0\s+loadFailed\.value = false\s+refreshing\.value = true/)
  assert.match(source, /for \(const m of visibleThreadMessages\.value\)/)
  assert.match(source, /本浏览器显示范围内有 \{\{ visibleThreads\.topLevel\.length \}\}/)
  assert.doesNotMatch(source, /审核筛选后|当前审核显示范围/)
  assert.match(source, /class="guestbook-page-loading" role="status" aria-label="留言加载中" aria-live="polite" aria-atomic="true"/)
  assert.match(source, /正在读取公开留言，请稍候…/)
  assert.match(source, /class="sk-card" aria-hidden="true"/)
  assert.match(source, /\.guestbook-page-loading\{[^}]*color:var\(--text-strong\)/)
  assert.match(source, /<section ref="wallSection" class="wall glass" aria-label="公开留言" :aria-busy="refreshing">/)
  assert.match(source, /<div v-if="loading" class="sk-list" aria-hidden="true">/)
  assert.doesNotMatch(source, /class="wall glass"[^>]*v-reveal/)
  assert.doesNotMatch(source, /\.guestbook-page-loading\{[^}]*background:/)
  assert.match(source, /\.sk-list\{display:grid;gap:10px\}/)
})

const viewSource = readFileSync(new URL('../src/views/GuestbookView.vue', import.meta.url), 'utf8')
const { descriptor: viewDescriptor } = parse(viewSource)
const viewTemplate = compileTemplate({
  source: viewDescriptor.template.content,
  filename: 'GuestbookView.vue',
  id: 'guestbook-wall-view-toggle',
})
assert.deepEqual(viewTemplate.errors, [])
const viewTemplateModule = { exports: {} }
vm.runInNewContext(ts.transpileModule(viewTemplate.code, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, {
  module: viewTemplateModule, exports: viewTemplateModule.exports,
  require(id) {
    assert.equal(id, 'vue')
    return { ...vue, resolveComponent: name => name, resolveDirective: () => ({}), withDirectives: node => node }
  },
})

// Exercise the actual full template with synthetic state; this is VNode/Node
// coverage, not a browser, native keyboard, focus, or screen-reader result.
function wallViewFixture({ count = 2, tab = 'all' } = {}) {
  const context = {
    messages: Array.from({ length: count }, (_, id) => ({ id })), wallTab: tab,
    hasLinkageQuery: false, linkageDismissed: false, loading: false, loadFailed: false, refreshing: false,
    avatarWallAuthors: [], filteredMessages: [], groupedMessages: { topLevel: [] },
    visibleThreads: { topLevel: [], repliesByParent: {} }, hotLimit: 5,
    readerOptionsOpen: false, readerJumpPending: false, filterQuery: '', activeFilterChips: [],
    readerNavigationMessage: '', readerOptionSummary: '', readerMatchPosition: 0, readerMatchTotal: 0,
    dateRange: { valid: true }, reactionSummary: { total: 0 },
    replyNotifyEnabled: false, unreadReplyCount: 0, pinnedMessages: [], unpinnedMessages: [],
  }
  const nodes = () => {
    const found = []
    const visit = node => {
      if (Array.isArray(node)) return node.forEach(visit)
      if (!node || typeof node !== 'object') return
      found.push(node)
      if (Array.isArray(node.children)) node.children.forEach(visit)
    }
    visit(viewTemplateModule.exports.render(context, []))
    return found
  }
  const group = () => nodes().find(node => node.props?.['aria-label'] === '留言视图切换')
  const buttons = () => group()?.children.filter(node => node.type === 'button') ?? []
  const text = node => typeof node.children === 'string' ? node.children.trim() : ''
  return { context, nodes, group, buttons, text }
}

function assertWallViewSelection(fixture, selected) {
  const group = fixture.group()
  assert.equal(group.type, 'div')
  assert.equal(group.props.role, 'group')
  assert.deepEqual(Array.from(fixture.buttons(), fixture.text), ['全部留言', '留言热榜'])
  assert.equal(fixture.buttons().filter(button => button.props['aria-pressed'] === true).length, 1)
  for (const button of fixture.buttons()) {
    const active = fixture.text(button) === selected
    assert.equal(button.props.type, 'button')
    assert.equal(button.props['aria-pressed'], active)
    assert.equal(String(button.props.class).split(/\s+/).includes('is-active'), active)
    for (const attribute of ['role', 'aria-selected', 'tabindex', 'aria-controls', 'onKeydown', 'onKeyup']) {
      assert.equal(button.props[attribute], undefined, `keep ${attribute} native`)
    }
  }
  assert.ok(fixture.nodes().every(node => !['tablist', 'tab', 'tabpanel'].includes(node.props?.role)))
}

test('public Guestbook view toggle exposes a named native button group and truthful initial selection', () => {
  const fixture = wallViewFixture()
  assertWallViewSelection(fixture, '全部留言')
  assert.ok(fixture.nodes().some(node => node.type === 'h2' && fixture.text(node) === '最近留言'))
})

test('actual all/hot click bindings keep pressed state, active styling, heading and rendered mode aligned', () => {
  const fixture = wallViewFixture()
  for (const [index, selected, heading, mode] of [
    [1, '留言热榜', '留言热榜', 'hot'], [1, '留言热榜', '留言热榜', 'hot'],
    [0, '全部留言', '最近留言', 'all'], [0, '全部留言', '最近留言', 'all'],
  ]) {
    fixture.buttons()[index].props.onClick()
    assert.equal(fixture.context.wallTab, mode)
    assertWallViewSelection(fixture, selected)
    assert.ok(fixture.nodes().some(node => node.type === 'h2' && fixture.text(node) === heading))
    assert.equal(fixture.nodes().some(node => node.type === 'GuestbookHotBoard'), mode === 'hot')
  }
})

test('wall view controls remain absent without loaded messages and selections stay instance-local', () => {
  for (const overrides of [
    { loading: true }, { loadFailed: true }, { loading: false, loadFailed: false },
  ]) {
    const empty = wallViewFixture({ count: 0 })
    Object.assign(empty.context, overrides)
    assert.equal(empty.group(), undefined)
  }
  const first = wallViewFixture(), second = wallViewFixture()
  first.buttons()[1].props.onClick()
  assertWallViewSelection(first, '留言热榜')
  assertWallViewSelection(second, '全部留言')
})
