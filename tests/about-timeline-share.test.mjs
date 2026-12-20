import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

import * as timeline from '../src/lib/aboutTimeline.ts'
import * as share from '../src/lib/aboutTimelineShare.ts'
import { DEFAULT_TIMELINE_MILESTONES } from '../src/lib/aboutTimeline.ts'
import {
  ABOUT_TIMELINE_SHARE_MAX_PAYLOAD_BYTES,
  ABOUT_TIMELINE_SHARE_MAX_TOKEN_CHARS,
  ABOUT_TIMELINE_SHARE_MAX_URL_CHARS,
  ABOUT_TIMELINE_SHARE_QUERY,
  buildAboutTimelineShareUrl,
  decodeAboutTimelineShareToken,
  describeAboutTimelineShareFailure,
  describeAboutTimelineShareState,
  encodeAboutTimelineShareState,
  readAboutTimelineShareQuery,
  removeAboutTimelineShareQuery,
  validateAboutTimelineShareState,
} from '../src/lib/aboutTimelineShare.ts'

const componentSource = readFileSync(
  new URL('../src/components/about/AboutTimelineSharePanel.vue', import.meta.url),
  'utf8',
)
const timelineSource = readFileSync(
  new URL('../src/components/about/AboutTimelineSection.vue', import.meta.url),
  'utf8',
)

const state = {
  category: '全部',
  period: '全部',
  highlightTag: '全部',
  sortOrder: 'asc',
  onlyMajor: false,
  viewMode: 'timeline',
  selectedMilestoneId: 'origin',
  compareLeftId: 'origin',
  compareRightId: 'hardening',
}

function tokenFor(payload) {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
}

function payloadFor(overrides = {}) {
  return {
    version: 1,
    state: { ...state, ...overrides },
  }
}

test('versioned share state round-trips a strict allowlisted view without query text', () => {
  const token = encodeAboutTimelineShareState(state, DEFAULT_TIMELINE_MILESTONES)
  assert.ok(token)
  assert.ok(token.length <= ABOUT_TIMELINE_SHARE_MAX_TOKEN_CHARS)
  assert.deepEqual(
    decodeAboutTimelineShareToken(token, DEFAULT_TIMELINE_MILESTONES),
    { ok: true, state },
  )
  assert.equal(ABOUT_TIMELINE_SHARE_QUERY, 'timelineView')
  assert.doesNotMatch(token, /search|query|Three\.js|正文/)
  assert.equal(validateAboutTimelineShareState(state, DEFAULT_TIMELINE_MILESTONES), true)
})

test('share links preserve only canonical source tags and omit hashes and local search input', () => {
  const url = buildAboutTimelineShareUrl(
    'https://www.tangwz.cn/about?from=footer&campaign=site-navigation&query=private&x=secret#timeline',
    state,
    DEFAULT_TIMELINE_MILESTONES,
  )
  assert.ok(url)
  const parsed = new URL(url)
  assert.equal(parsed.origin, 'https://www.tangwz.cn')
  assert.equal(parsed.pathname, '/about')
  assert.equal(parsed.searchParams.get('from'), 'footer')
  assert.equal(parsed.searchParams.get('campaign'), 'site-navigation')
  assert.equal(parsed.searchParams.has('query'), false)
  assert.equal(parsed.searchParams.has('x'), false)
  assert.equal(parsed.hash, '')
  assert.equal(parsed.searchParams.getAll(ABOUT_TIMELINE_SHARE_QUERY).length, 1)
  assert.deepEqual(readAboutTimelineShareQuery(parsed.search, DEFAULT_TIMELINE_MILESTONES), {
    ok: true,
    state,
  })
  assert.equal(
    removeAboutTimelineShareQuery(url),
    'https://www.tangwz.cn/about?from=footer&campaign=site-navigation',
  )
})

test('unknown IDs, unsupported filters, and a selected item outside the filter fail closed', () => {
  assert.equal(
    encodeAboutTimelineShareState({ ...state, selectedMilestoneId: 'deleted' }, DEFAULT_TIMELINE_MILESTONES),
    null,
  )
  assert.equal(encodeAboutTimelineShareState({ ...state, category: 'unknown' }, DEFAULT_TIMELINE_MILESTONES), null)
  assert.equal(encodeAboutTimelineShareState({ ...state, period: '1900-01' }, DEFAULT_TIMELINE_MILESTONES), null)
  assert.equal(
    encodeAboutTimelineShareState({ ...state, highlightTag: 'not-a-tag' }, DEFAULT_TIMELINE_MILESTONES),
    null,
  )
  assert.equal(
    encodeAboutTimelineShareState(
      { ...state, category: '工程', selectedMilestoneId: 'origin' },
      DEFAULT_TIMELINE_MILESTONES,
    ),
    null,
  )
})

test('malformed, oversized, unsupported, duplicate and unknown-reference tokens are rejected', () => {
  assert.deepEqual(decodeAboutTimelineShareToken('', DEFAULT_TIMELINE_MILESTONES), {
    ok: false,
    reason: 'missing',
  })
  assert.deepEqual(decodeAboutTimelineShareToken('%%%bad', DEFAULT_TIMELINE_MILESTONES), {
    ok: false,
    reason: 'malformed',
  })
  assert.deepEqual(
    decodeAboutTimelineShareToken(
      'A'.repeat(ABOUT_TIMELINE_SHARE_MAX_TOKEN_CHARS + 1),
      DEFAULT_TIMELINE_MILESTONES,
    ),
    { ok: false, reason: 'too-large' },
  )
  assert.equal(ABOUT_TIMELINE_SHARE_MAX_PAYLOAD_BYTES, 1_024)
  const unsupported = tokenFor({ ...payloadFor(), version: 2 })
  assert.deepEqual(decodeAboutTimelineShareToken(unsupported, DEFAULT_TIMELINE_MILESTONES), {
    ok: false,
    reason: 'unsupported-version',
  })
  const unknown = tokenFor(payloadFor({ compareRightId: 'removed-milestone' }))
  assert.deepEqual(decodeAboutTimelineShareToken(unknown, DEFAULT_TIMELINE_MILESTONES), {
    ok: false,
    reason: 'unknown-reference',
  })
  assert.deepEqual(
    readAboutTimelineShareQuery(
      `?${ABOUT_TIMELINE_SHARE_QUERY}=x&${ABOUT_TIMELINE_SHARE_QUERY}=y`,
      DEFAULT_TIMELINE_MILESTONES,
    ),
    { ok: false, reason: 'duplicate' },
  )
  assert.match(describeAboutTimelineShareFailure('unknown-reference'), /已不存在/)
})

test('extra keys, invalid UTF-8, and non-canonical JSON are rejected', () => {
  const extra = tokenFor({ ...payloadFor(), query: 'do not serialize' })
  assert.deepEqual(decodeAboutTimelineShareToken(extra, DEFAULT_TIMELINE_MILESTONES), {
    ok: false,
    reason: 'invalid-state',
  })
  const nonCanonical = Buffer.from(JSON.stringify({ state, version: 1 }), 'utf8').toString('base64url')
  assert.deepEqual(decodeAboutTimelineShareToken(nonCanonical, DEFAULT_TIMELINE_MILESTONES), {
    ok: false,
    reason: 'non-canonical',
  })
  assert.deepEqual(decodeAboutTimelineShareToken('_w', DEFAULT_TIMELINE_MILESTONES), {
    ok: false,
    reason: 'malformed',
  })
})

test('preview is a fixed-text projection of current milestones and does not serialize summaries', () => {
  const preview = describeAboutTimelineShareState(state, DEFAULT_TIMELINE_MILESTONES)
  assert.ok(preview.some((line) => line.includes('小站启程')))
  assert.ok(preview.some((line) => line.includes('匹配节点：6 项')))
  assert.doesNotMatch(JSON.stringify(preview), /确立 Tangwz|Worker \+ D1/)
})

test('share URLs bound entry tags and accepted state round-trips canonically', () => {
  const url = buildAboutTimelineShareUrl(
    `https://www.tangwz.cn/about?from=${'a'.repeat(200)}&campaign=site-about-share`,
    state,
    DEFAULT_TIMELINE_MILESTONES,
  )
  assert.ok(url)
  const parsed = new URL(url)
  assert.equal(parsed.searchParams.has('from'), false)
  assert.equal(parsed.searchParams.get('campaign'), 'site-about-share')
  assert.equal(
    buildAboutTimelineShareUrl(
      'https://www.tangwz.cn/not-about?campaign=site-about-share&campaign=unknown',
      state,
      DEFAULT_TIMELINE_MILESTONES,
    ),
    null,
  )
  assert.equal(
    buildAboutTimelineShareUrl(
      'https://www.tangwz.cn/about?campaign=site-about-share&campaign=unknown',
      state,
      DEFAULT_TIMELINE_MILESTONES,
    )?.includes('&campaign=unknown'),
    false,
  )
  const duplicatedTags = new URL(buildAboutTimelineShareUrl(
    'https://www.tangwz.cn/about?from=hub&from=footer&campaign=site-about-share&campaign=unknown',
    state, DEFAULT_TIMELINE_MILESTONES,
  ))
  assert.equal(duplicatedTags.searchParams.has('from'), false)
  assert.equal(duplicatedTags.searchParams.has('campaign'), false)
  for (const href of [
    'javascript:alert(1)', 'file:///about',
    'https://name:password@www.tangwz.cn/about',
    'https://www.tangwz.cn/tangwz/about', 'https://www.tangwz.cn/lixq/about',
  ]) assert.equal(buildAboutTimelineShareUrl(href, state, DEFAULT_TIMELINE_MILESTONES), null)
  assert.equal(ABOUT_TIMELINE_SHARE_MAX_URL_CHARS, 4_096)
  assert.ok(url.length <= ABOUT_TIMELINE_SHARE_MAX_URL_CHARS)
  const token = parsed.searchParams.get(ABOUT_TIMELINE_SHARE_QUERY)
  assert.ok(token)
  assert.equal(encodeAboutTimelineShareState(state, DEFAULT_TIMELINE_MILESTONES), token)
})

test('query and decoded byte limits reject oversized input before it becomes a preview', () => {
  assert.deepEqual(readAboutTimelineShareQuery(
    `?timelineView=${'A'.repeat(ABOUT_TIMELINE_SHARE_MAX_URL_CHARS)}`,
    DEFAULT_TIMELINE_MILESTONES,
  ), { ok: false, reason: 'too-large' })
  const oversizedBytes = Buffer.alloc(ABOUT_TIMELINE_SHARE_MAX_PAYLOAD_BYTES + 1, 0x20).toString('base64url')
  assert.ok(oversizedBytes.length < ABOUT_TIMELINE_SHARE_MAX_TOKEN_CHARS)
  assert.deepEqual(decodeAboutTimelineShareToken(oversizedBytes, DEFAULT_TIMELINE_MILESTONES), {
    ok: false, reason: 'too-large',
  })
  assert.deepEqual(decodeAboutTimelineShareToken(`${tokenFor(payloadFor())}=`, DEFAULT_TIMELINE_MILESTONES), {
    ok: false, reason: 'malformed',
  })
  for (const patch of [
    { onlyMajor: 'false' }, { viewMode: 'external' }, { sortOrder: 'random' },
    { compareLeftId: null }, { query: 'private' }, { period: [] },
  ]) assert.equal(validateAboutTimelineShareState({ ...state, ...patch }, DEFAULT_TIMELINE_MILESTONES), false)
})

const trustedClick = { isTrusted: true }
const turn = () => vue.nextTick()

function compileComponent(source, id) {
  const descriptor = parse(source).descriptor
  const script = compileScript(descriptor, { id })
  const template = compileTemplate({
    source: descriptor.template.content, filename: `${id}.vue`, id,
    compilerOptions: { bindingMetadata: script.bindings },
  })
  assert.deepEqual(template.errors, [])
  const compiled = ts.transpileModule(script.content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  return compiled
}

const panelScript = compileComponent(componentSource, 'about-timeline-share')
const timelineScript = compileComponent(timelineSource, 'about-timeline-section')

function setupPanel(t, options = {}) {
  const scope = vue.effectScope()
  const route = vue.reactive({ fullPath: '/about' })
  const document = { hidden: false }
  const listeners = new Map()
  const routeStops = []
  const timers = new Map()
  const emitted = []
  const writes = []
  let address = new URL(options.href ?? buildAboutTimelineShareUrl(
    'https://www.tangwz.cn/about', state, DEFAULT_TIMELINE_MILESTONES,
  ))
  let timerId = 0
  let unmount
  const props = vue.reactive({
    state: { ...state },
    milestones: DEFAULT_TIMELINE_MILESTONES.map(item => ({ ...item, highlights: [...item.highlights] })),
  })
  const window = {
    location: {
      get href() { return address.href },
      get search() { return address.search },
    },
    history: {
      state: { current: '/about', position: 1 },
      replaceState(historyState, _title, href) {
        if (options.historyFails) throw new Error('history unavailable')
        writes.push(href)
        this.state = historyState
        address = new URL(href)
      },
    },
    addEventListener(name, callback) { listeners.set(name, callback) },
    removeEventListener(name, callback) {
      if (listeners.get(name) === callback) listeners.delete(name)
    },
  }
  const module = { exports: {} }
  vm.runInNewContext(panelScript, {
    module, exports: module.exports, window, document, URL, URLSearchParams,
    navigator: { clipboard: options.clipboard },
    setTimeout(callback) { timers.set(++timerId, callback); return timerId },
    clearTimeout(id) { timers.delete(id) },
    require(id) {
      if (id === 'vue') return { ...vue, onBeforeUnmount(callback) { unmount = callback } }
      if (id === 'vue-router') return {
        useRoute: () => route,
        onBeforeRouteLeave(callback) { routeStops.push(callback) },
      }
      if (id === '@/lib/aboutTimelineShare') return share
      throw new Error(`Unexpected panel dependency: ${id}`)
    },
  })
  const panel = scope.run(() => module.exports.default.setup(props, {
    expose() {}, emit(name, value) { emitted.push({ name, value, href: address.href }) },
  }))
  let closed = false
  function close() {
    if (closed) return
    closed = true
    unmount()
    scope.stop()
  }
  t.after(close)
  return {
    panel, props, route, document, emitted, listeners, routeStops, timers, writes, close,
    get href() { return address.href },
    navigate(href, event = 'popstate') {
      address = new URL(href)
      if (event === 'router') route.fullPath = address.pathname + address.search + address.hash
      else listeners.get(event)?.()
    },
  }
}

function deferred() {
  let resolve
  let reject
  const promise = new Promise((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

// Executed component scripts, reactive watchers and history/clipboard ports;
// not a browser, real trusted-click dispatch or a system clipboard test.
test('incoming views stay inert and trusted confirmation cleans history before emission', (t) => {
  const h = setupPanel(t)
  assert.equal(h.panel.incoming.value.ok, true)
  assert.equal(h.emitted.length, 0)
  assert.equal(h.panel.generatedUrl.value, '')
  h.panel.applyIncoming({ isTrusted: false })
  h.document.hidden = true
  h.panel.applyIncoming(trustedClick)
  assert.equal(h.emitted.length, 0)
  h.document.hidden = false
  h.panel.applyIncoming(trustedClick)
  assert.equal(h.emitted.length, 1)
  assert.equal(h.emitted[0].name, 'apply')
  assert.deepEqual(h.emitted[0].value, state)
  assert.equal(new URL(h.emitted[0].href).searchParams.has(ABOUT_TIMELINE_SHARE_QUERY), false)
  assert.equal(h.panel.incoming.value, null)
  h.panel.applyIncoming(trustedClick)
  assert.equal(h.emitted.length, 1)
})

test('history failure never emits a partial application and leaves preview retryable', (t) => {
  const h = setupPanel(t, { historyFails: true })
  const original = h.href
  h.panel.applyIncoming(trustedClick)
  assert.equal(h.emitted.length, 0)
  assert.equal(h.href, original)
  assert.equal(h.panel.incoming.value.ok, true)
  assert.match(h.panel.feedback.value, /无法安全清理/)
})

test('generating a separate link cannot hide incoming controls; dismiss does not apply or edit history', (t) => {
  const h = setupPanel(t)
  h.panel.createLink(trustedClick)
  assert.ok(h.panel.generatedUrl.value)
  assert.equal(h.panel.incoming.value.ok, true)
  h.panel.discardIncoming(trustedClick)
  assert.equal(h.panel.incoming.value, null)
  assert.equal(h.emitted.length, 0)
  assert.equal(h.writes.length, 0)
  h.listeners.get('popstate')()
  assert.equal(h.panel.incoming.value, null)
})

test('same-route SPA navigation refreshes previews; stale addresses cannot apply or remove newer links', async (t) => {
  const h = setupPanel(t)
  const otherState = { ...state, selectedMilestoneId: 'hardening', sortOrder: 'desc' }
  const other = buildAboutTimelineShareUrl('https://www.tangwz.cn/about', otherState, DEFAULT_TIMELINE_MILESTONES)
  h.navigate(other, 'none')
  h.panel.applyIncoming(trustedClick)
  assert.equal(h.emitted.length, 0)
  assert.equal(h.panel.incoming.value.state.selectedMilestoneId, 'hardening')
  h.navigate(`${other}#changed`, 'none')
  h.panel.removeIncomingFromAddress(trustedClick)
  assert.equal(h.writes.length, 0)
  h.navigate('https://www.tangwz.cn/about?timelineView=bad', 'router')
  await turn()
  assert.equal(h.panel.incoming.value.ok, false)
  assert.equal(h.emitted.length, 0)
  h.panel.removeIncomingFromAddress(trustedClick)
  assert.equal(h.panel.incoming.value, null)
  assert.equal(new URL(h.href).searchParams.has(ABOUT_TIMELINE_SHARE_QUERY), false)
})

test('catalogue changes invalidate unknown references without applying or broadening filters', (t) => {
  const h = setupPanel(t)
  h.props.milestones = h.props.milestones.filter(item => item.id !== 'origin')
  assert.equal(h.panel.incoming.value.ok, false)
  h.panel.applyIncoming(trustedClick)
  assert.equal(h.emitted.length, 0)
  assert.deepEqual(Array.from(h.panel.incomingPreview.value), [])
})

test('clipboard absence or rejection is explicit and copy requires a generated current link', async (t) => {
  const missing = setupPanel(t)
  await missing.panel.copyLink(trustedClick)
  assert.match(missing.panel.feedback.value, /重新生成/)
  missing.panel.createLink(trustedClick)
  await missing.panel.copyLink(trustedClick)
  assert.match(missing.panel.feedback.value, /手动复制/)
  const denied = setupPanel(t, { clipboard: { writeText: async () => { throw new Error('denied') } } })
  denied.panel.createLink(trustedClick)
  await denied.panel.copyLink(trustedClick)
  assert.match(denied.panel.feedback.value, /复制失败/)
  assert.equal(denied.panel.processing.value, false)
})

test('filter edits synchronously invalidate generated links and late clipboard success', async (t) => {
  const copy = deferred()
  const h = setupPanel(t, { clipboard: { writeText: () => copy.promise } })
  h.panel.createLink(trustedClick)
  const pending = h.panel.copyLink(trustedClick)
  assert.equal(h.panel.processing.value, true)
  h.props.state.sortOrder = 'desc'
  assert.equal(h.panel.generatedUrl.value, '')
  assert.equal(h.panel.processing.value, false)
  copy.resolve()
  await pending
  assert.doesNotMatch(h.panel.feedback.value, /链接已复制/)
  assert.equal(h.panel.incoming.value.ok, true)
})

test('unmount removes listeners, clears feedback and ignores a late rejected copy', async (t) => {
  const copy = deferred()
  const h = setupPanel(t, { clipboard: { writeText: () => copy.promise } })
  h.panel.createLink(trustedClick)
  const pending = h.panel.copyLink(trustedClick)
  assert.ok(h.timers.size)
  h.close()
  assert.equal(h.listeners.size, 0)
  assert.equal(h.timers.size, 0)
  assert.equal(h.panel.generatedUrl.value, '')
  copy.reject(new Error('late rejection'))
  await pending
  assert.equal(h.panel.feedback.value, '')
  h.panel.createLink(trustedClick)
  assert.equal(h.panel.generatedUrl.value, '')
})

const copyActionScript = ts.transpileModule(readFileSync(
  new URL('../src/composables/useCopyActionFeedback.ts', import.meta.url), 'utf8',
), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

function setupTimeline(t, clipboard) {
  const scope = vue.effectScope()
  const cleanups = []
  const timers = new Map()
  const intervals = new Map()
  let timerId = 0
  let intervalId = 0
  let cancelled = 0
  const lifecycleVue = { ...vue, onBeforeUnmount(callback) { cleanups.push(callback) } }
  const copyModule = { exports: {} }
  vm.runInNewContext(copyActionScript, {
    module: copyModule, exports: copyModule.exports,
    navigator: { clipboard },
    setTimeout(callback) { timers.set(++timerId, callback); return timerId },
    clearTimeout(id) { timers.delete(id) },
    require(id) { assert.equal(id, 'vue'); return lifecycleVue },
  })
  const module = { exports: {} }
  vm.runInNewContext(timelineScript, {
    module, exports: module.exports,
    setInterval(callback, delay) { intervals.set(++intervalId, { callback, delay }); return intervalId },
    clearInterval(id) { if (intervals.delete(id)) cancelled += 1 },
    require(id) {
      if (id === 'vue') return lifecycleVue
      if (id === '@/lib/aboutTimeline') return timeline
      if (id === '@/composables/useCopyActionFeedback') return copyModule.exports
      throw new Error(`Unexpected timeline dependency: ${id}`)
    },
  })
  const parent = scope.run(() => module.exports.default.setup({}, { expose() {} }))
  let closed = false
  function close() {
    if (closed) return
    closed = true
    cleanups.forEach(callback => callback())
    scope.stop()
  }
  t.after(close)
  return { parent, timers, intervals, close, get cancelled() { return cancelled } }
}

test('parent applies exactly the shared filters and selection, clears local search, and stops its tour', (t) => {
  const h = setupTimeline(t)
  const { parent } = h
  parent.toggleAutoTour()
  parent.searchQuery.value = 'local-only query'
  parent.applySharedTimelineState({ ...state, category: '工程', selectedMilestoneId: 'hardening', viewMode: 'compare' })
  assert.equal(parent.activeTimelineCategory.value, '工程')
  assert.equal(parent.searchQuery.value, '')
  assert.equal(parent.selectedMilestoneId.value, 'hardening')
  assert.equal(parent.viewMode.value, 'compare')
  assert.equal(parent.autoTourActive.value, false)
  assert.equal(h.cancelled, 1)
  assert.deepEqual(Array.from(parent.expandedMilestoneIds.value), ['hardening'])
  assert.match(timelineSource, /defineAsyncComponent\([\s\S]*import\('\.\/AboutTimelineSharePanel\.vue'\)/)
  assert.match(timelineSource, /<AboutTimelineSharePanel[\s\S]*@apply="applySharedTimelineState"/)
})

test('timeline summary keeps the canonical current version when cards reverse for display', (t) => {
  const { parent } = setupTimeline(t)
  assert.equal(parent.timelineStats.value.latestVersion, 'v2.4')
  parent.toggleSortOrder()
  assert.equal(parent.sortOrder.value, 'desc')
  assert.equal(parent.filteredMilestones.value[0].id, 'hardening')
  assert.equal(parent.timelineStats.value.latestVersion, 'v2.4')
})

test('explicit milestone selection uses a concise atomic status instead of making the full detail live', (t) => {
  const { parent } = setupTimeline(t)
  assert.equal(parent.milestoneSelectionAnnouncement.value, '')
  parent.selectMilestone('hardening')
  assert.equal(parent.milestoneSelectionAnnouncement.value, '已选择里程碑：性能预算与自动化回归。')
  const previousId = parent.prevMilestoneId.value
  assert.ok(previousId)
  parent.stepMilestone('prev')
  assert.equal(parent.selectedMilestoneId.value, previousId)
  assert.equal(parent.milestoneSelectionAnnouncement.value, `已选择里程碑：${parent.milestoneMap.value.get(previousId).title}。`)
  parent.jumpToRelatedMilestone('origin')
  assert.equal(parent.selectedMilestoneId.value, 'origin')
  assert.equal(parent.milestoneSelectionAnnouncement.value, `已选择里程碑：${parent.milestoneMap.value.get('origin').title}。`)
  const statusIndex = timelineSource.indexOf('<p class="sr-only" role="status" aria-live="polite" aria-atomic="true">{{ milestoneSelectionAnnouncement }}</p>')
  const detailIndex = timelineSource.indexOf('<div v-if="activeMilestone" class="timeline-detail glass-chip">')
  assert.ok(statusIndex >= 0 && statusIndex < detailIndex, 'the status stays mounted outside the conditional detail panel')
  assert.equal((timelineSource.match(/role="status" aria-live="polite" aria-atomic="true"/g) ?? []).length, 1)
  assert.doesNotMatch(timelineSource, /class="timeline-detail glass-chip" aria-live=/)
  assert.match(timelineSource, /function selectMilestone\(id: string, announce = true\)/)
})

test('filter reconciliation and automatic tour selection do not produce selection announcements', (t) => {
  const h = setupTimeline(t)
  const { parent } = h
  parent.selectTimelineCategory('功能')
  assert.equal(parent.selectedMilestoneId.value, 'couple-space')
  assert.equal(parent.milestoneSelectionAnnouncement.value, '')
  parent.selectMilestone('hardening')
  const previousAnnouncement = parent.milestoneSelectionAnnouncement.value
  parent.selectTimelineCategory('功能')
  assert.equal(parent.selectedMilestoneId.value, 'couple-space')
  assert.equal(parent.milestoneSelectionAnnouncement.value, previousAnnouncement)

  parent.searchQuery.value = 'no matching public timeline milestone'
  parent.onSearchInput()
  assert.equal(parent.activeMilestone.value, null)
  assert.equal(parent.milestoneSelectionAnnouncement.value, previousAnnouncement)
  parent.searchQuery.value = ''
  parent.onSearchInput()
  assert.ok(parent.activeMilestone.value)
  assert.equal(parent.milestoneSelectionAnnouncement.value, previousAnnouncement)

  parent.selectTimelineCategory('全部')
  const nextId = parent.nextMilestoneId.value
  assert.ok(nextId)
  assert.notEqual(nextId, parent.selectedMilestoneId.value)
  parent.toggleAutoTour()
  assert.equal(parent.autoTourActive.value, true)
  assert.equal(h.intervals.size, 1)
  h.intervals.values().next().value.callback()
  assert.equal(parent.selectedMilestoneId.value, nextId)
  assert.equal(parent.milestoneSelectionAnnouncement.value, previousAnnouncement)
  parent.toggleAutoTour()
  assert.equal(h.intervals.size, 0)
})

test('timeline report uses the exact current projection for manual copy and dismiss clears it', async (t) => {
  const { parent } = setupTimeline(t)
  parent.selectTimelineCategory('工程')
  const expected = timeline.formatTimelineMarkdown(parent.filteredMilestones.value, parent.timelineStats.value)
  await parent.copyTimelineReport()
  assert.equal(parent.copyState.value, 'manual')
  assert.equal(parent.copyManualText.value, expected)
  assert.match(parent.copyMessage.value, /无法自动复制，请手动复制/)
  assert.doesNotMatch(parent.copyMessage.value, /已复制/)
  parent.resetCopy()
  assert.equal(parent.copyState.value, 'idle')
  assert.equal(parent.copyManualText.value, '')
  assert.match(timelineSource, /<CopyActionFeedback v-if="copyState !== 'idle'"[^>]*@dismiss="resetCopy"/)
})

test('timeline filtering invalidates an in-flight copy synchronously before a late success', async (t) => {
  const copy = deferred()
  const writes = []
  const { parent, timers } = setupTimeline(t, { writeText(text) { writes.push(text); return copy.promise } })
  const pending = parent.copyTimelineReport()
  assert.equal(parent.copyState.value, 'copying')
  assert.equal(writes.length, 1)
  parent.searchQuery.value = 'no matching public timeline item'
  assert.equal(parent.copyState.value, 'idle')
  assert.equal(parent.copyManualText.value, '')
  copy.resolve()
  await pending
  assert.equal(parent.copyState.value, 'idle')
  assert.equal(parent.copyMessage.value, '')
  assert.equal(timers.size, 0)
})

test('timeline unmount clears success timers and discards late permission rejection', async (t) => {
  const completed = setupTimeline(t, { writeText: async () => {} })
  await completed.parent.copyTimelineReport()
  assert.equal(completed.parent.copyState.value, 'copied')
  assert.equal(completed.timers.size, 1)
  completed.close()
  assert.equal(completed.timers.size, 0)
  assert.equal(completed.parent.copyState.value, 'idle')

  const copy = deferred()
  const pending = setupTimeline(t, { writeText: () => copy.promise })
  const action = pending.parent.copyTimelineReport()
  pending.close()
  copy.reject(new Error('permission rejected after leaving'))
  await action
  assert.equal(pending.parent.copyManualText.value, '')
  assert.equal(pending.parent.copyState.value, 'idle')
  assert.equal(pending.parent.copyMessage.value, '')
})
