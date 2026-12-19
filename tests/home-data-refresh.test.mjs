import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

function script(path) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8')
  const code = path.endsWith('.vue') ? compileScript(parse(source).descriptor, { id: path }).content : source
  return ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
}
const intervalScript = script('../src/composables/usePausableInterval.ts')
const deviceScript = script('../src/components/DevicePanel.vue')
const timeScript = script('../src/components/TimePanel.vue')
const flush = () => new Promise(resolve => setImmediate(resolve))

function load(code, imports, globals = {}) {
  const module = { exports: {} }
  vm.runInNewContext(code, { module, exports: module.exports, ...globals,
    require(id) {
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), id)
      return imports[id]
    } })
  return module.exports
}

function mount(code, { hidden = false, minimalMode = false } = {}) {
  const scope = vue.effectScope()
  const mounted = [], unmounted = [], timers = new Map(), storage = new Map(), calls = []
  const document = Object.assign(new EventTarget(), { hidden })
  const minimal = vue.ref(minimalMode), settings = vue.ref(null)
  const settingsRequest = Promise.withResolvers(), geoRequest = Promise.withResolvers()
  let timerId = 0
  const window = {
    setInterval(fn, ms) { timers.set(++timerId, { fn, ms }); return timerId },
    clearInterval(id) { timers.delete(id) },
  }
  const imports = {
    vue: { ...vue, inject: (_key, fallback) => fallback, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) },
    '@/composables/useSiteConfig': { useSiteConfig: () => ({ city: 'Default', devices: [] }) },
    '@/composables/useSiteSettings': { useSiteSettings: () => settings, loadSiteSettings: () => settingsRequest.promise },
    '@/composables/useMinimal': { useMinimal: () => ({ minimal }) },
    '@/lib/api': {
      fetchDeviceStatus: async () => { calls.push('status'); return [] },
      fetchIpGeo: signal => { calls.push({ ip: signal }); return geoRequest.promise },
    },
    '@/utils': { fetchJson: async url => {
      const u = new URL(url); calls.push(u)
      if (u.pathname.endsWith('search')) return { results: [{ name: 'Resolved', latitude: 25, longitude: 120 }] }
      return { current_weather: { temperature: 20, weathercode: 0 } }
    } },
  }
  const localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) }
  const globals = { document, window, localStorage, AbortController, console }
  imports['@/composables/usePausableInterval'] = load(intervalScript, imports, globals)
  const state = scope.run(() => load(code, imports, globals).default.setup({}, { expose() {} }))
  mounted.forEach(fn => fn())
  return { state, calls, timers, minimal, settings, settingsRequest, geoRequest,
    network: () => calls.filter(c => c instanceof URL),
    visible(value) { document.hidden = !value; document.dispatchEvent(new Event('visibilitychange')) },
    unmount() { scope.stop(); unmounted.forEach(fn => fn()) } }
}

test('minimal or hidden profiles do not poll invisible device rows; showing them resumes and unmount releases the timer', async () => {
  const panel = mount(deviceScript, { minimalMode: true })
  assert.deepEqual(panel.calls, []); assert.equal(panel.timers.size, 0)
  panel.visible(false); panel.minimal.value = false; await flush()
  assert.deepEqual(panel.calls, []); assert.equal(panel.timers.size, 0)
  panel.visible(true); await flush()
  assert.deepEqual(panel.calls, ['status']); assert.equal(panel.timers.size, 1)
  panel.minimal.value = true; await flush()
  assert.equal(panel.timers.size, 0)
  panel.minimal.value = false; await flush()
  assert.deepEqual(panel.calls, ['status', 'status']); assert.equal(panel.timers.size, 1)
  panel.unmount(); assert.equal(panel.timers.size, 0)
})

test('weather waits for settings and skips IP and fallback city requests when an explicit city arrives', async () => {
  const p = mount(timeScript)
  await flush(); assert.equal(p.calls.length, 0)
  p.settings.value = { tangwz_city: 'Configured' }; p.settingsRequest.resolve()
  await flush()
  assert.equal(p.calls.length, 2)
  assert.equal(p.network()[0].searchParams.get('name'), 'Configured')
  assert.equal(p.network()[1].pathname, '/v1/forecast')
  assert.equal(p.state.weather.value.temp, 20)
  p.unmount()
})

test('a background tab waits for visibility, shares its pending IP lookup, then forecasts the resolved coordinates once', async () => {
  const p = mount(timeScript, { hidden: true })
  p.settingsRequest.resolve(); await flush(); assert.deepEqual(p.calls, [])
  p.visible(true); await flush()
  await p.state.refreshWeather()
  assert.equal(p.calls.length, 1); assert.ok(p.calls[0].ip)
  p.geoRequest.resolve({ city: 'Edge', latitude: 25, longitude: 120 }); await flush()
  assert.equal(p.network().length, 2)
  assert.equal(p.network()[0].searchParams.get('name'), 'Edge')
  assert.equal(p.network()[1].searchParams.get('latitude'), '25')
  assert.equal(p.state.city.value, 'Resolved')
  assert.equal(p.state.weather.value.temp, 20)
  p.unmount()
})

test('unavailable IP falls back to the configured default city, while an overlapping settings change discards late IP data', async () => {
  const fallback = mount(timeScript)
  fallback.settingsRequest.resolve(); await flush()
  fallback.geoRequest.resolve({ city: '', latitude: null, longitude: null }); await flush()
  assert.equal(fallback.network()[0].searchParams.get('name'), 'Default')
  assert.equal(fallback.state.weather.value.temp, 20)
  fallback.unmount()

  const p = mount(timeScript)
  p.settingsRequest.resolve(); await flush()
  p.settings.value = { tangwz_city: 'Preferred' }; await flush()
  assert.equal(p.calls[0].ip.aborted, true)
  p.geoRequest.resolve({ city: 'Late', latitude: 10, longitude: 20 }); await flush()
  assert.equal(p.network().length, 2); assert.equal(p.state.city.value, 'Preferred')
  assert.equal(p.state.ipGeo.value, null)
  p.unmount()
})

test('a fresh guestbook visit skips shared profile requests; successive consumers reuse each in-flight and cached value', async () => {
  const scope = vue.effectScope()
  const mounted = [], unmounted = [], calls = []
  const settingsRequest = Promise.withResolvers(), profileRequest = Promise.withResolvers()
  const imports = {
    vue: { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) },
    'vue-router': { useRoute: () => ({ path: '/guestbook', query: {} }), onBeforeRouteLeave() {} },
    '@/router': {}, '@/utils': { safeStorage: { get() { return null }, set() {} } },
    '@/composables/usePausableInterval': { usePausableInterval() {} },
    '@/composables/useGuestbookReaderNavigation': {
      useGuestbookReaderNavigation: () => ({
        message: vue.ref(''), position: vue.ref(0), total: vue.ref(0), pending: vue.ref(false),
        step: async () => false, goTo: async () => false, cancel() {},
      }),
    },
    '@/composables/useGuestbookReaderPanel': {
      useGuestbookReaderPanel: () => ({
        open: vue.ref(false), stage: vue.ref('idle'), component: vue.shallowRef(),
        trigger: vue.ref(null), region: vue.ref(null), toggle() {}, close: async () => {},
        retry: async () => {}, onKeydown() {},
      }),
    },
    '@/lib/guestbook-hot': { countMessageReactions: () => 0, scoreGuestbookMessage: () => 0, rankHotGuestbookMessages: (m) => m },
    '@/lib/guestbook-replies': { groupGuestbookReplies: (m) => ({ topLevel: m, repliesByParent: new Map() }), getRepliesFor: () => [], countRepliesFor: () => 0, applyGuestbookFilters: (m) => m, hasGuestbookSticker: () => false },
    '@/lib/guestbook-filters': { filterGuestbookThreads: (m) => m, resolveGuestbookLocalDateRange: () => ({ valid: true, error: '', fromInclusive: null, toExclusive: null }), selectVisibleGuestbookThreads: (grouped) => ({ topLevel: grouped.topLevel, repliesByParent: grouped.repliesByParent, messages: grouped.topLevel }) },
    '@/lib/guestbook-moderation': { MODERATION_HIDE_WALL_STORAGE_KEY: 'tangwz:guestbook-hide-flagged', MODERATION_STATE_STORAGE_KEY: 'tangwz:guestbook-moderation', filterModeratedMessages: (m) => m },
    '@/lib/guestbook-stickers': { GUESTBOOK_STICKERS_V2: [], REACTION_PALETTE_V2: ['❤️'], parseGuestbookStickers: () => [], recordRecentSticker: (r) => r },
    '@/lib/guestbook-composer': {
      classifyGuestbookSubmitFailure: () => ({ kind: 'rejected', message: '发布失败' }),
      cloneGuestbookReplyTarget: target => target ? { ...target } : null,
      describeGuestbookPublishSuccess: () => '留言已发布。',
      insertGuestbookMention: (text) => ({ text, inserted: false, reason: 'already-present' }),
      prepareGuestbookDraft: (nickname, content) => ({ ok: true, draft: { nickname: nickname.trim() || '匿名', content: content.trim() } }),
      sameGuestbookDraft: () => true,
    },
    '@/lib/api': {
      fetchGuestbook: async () => { calls.push('guestbook'); return [] },
      fetchSiteSettings: () => { calls.push('settings'); return settingsRequest.promise },
      fetchCoupleProfile: () => { calls.push('profile'); return profileRequest.promise },
    },
  }
  const globals = { window: Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false }), confirm: () => true }), document: { querySelector: () => null } }
  const settings = load(script('../src/composables/useSiteSettings.ts'), imports)
  const profile = load(script('../src/composables/useCoupleProfile.ts'), imports)
  imports['@/composables/useSiteSettings'] = settings
  imports['@/composables/useCoupleProfile'] = profile
  scope.run(() => {
    load(script('../src/App.vue'), imports, globals).default.setup({}, { expose() {} })
    load(script('../src/views/GuestbookView.vue'), imports, globals).default.setup({}, { expose() {} })
  })
  mounted.forEach(fn => fn()); await flush()
  assert.deepEqual(calls, ['guestbook'])

  const ready = settings.useSiteSettingsReady()
  const first = settings.useSiteSettings(), second = settings.useSiteSettings()
  const pendingSettings = settings.loadSiteSettings()
  assert.equal(first, second); assert.equal(ready.value, false)
  assert.deepEqual(calls, ['guestbook', 'settings'])
  settingsRequest.resolve({ tangwz_city: 'Saved city' }); await pendingSettings
  assert.equal(ready.value, true); assert.equal(settings.useSiteSettings().value.tangwz_city, 'Saved city')

  const avatar = profile.useCoupleProfile()
  assert.equal(profile.useCoupleProfile(), avatar)
  const pendingProfile = profile.loadCoupleProfile()
  profile.applyCoupleProfile({ name1: 'Newer name' })
  profileRequest.resolve({ name1: 'Old name' }); await pendingProfile
  assert.equal(profile.useCoupleProfile().value.name1, 'Newer name')
  assert.deepEqual(calls, ['guestbook', 'settings', 'profile'])
  scope.stop(); unmounted.forEach(fn => fn())
})

test('guestbook send shortcut leaves composition and plain Enter alone, and submits a confirmed draft with Ctrl or Cmd', async t => {
  const scope = vue.effectScope()
  const posts = [], unmounted = []
  t.after(() => { scope.stop(); unmounted.forEach(fn => fn()) })
  const imports = {
    vue: { ...vue, onMounted() {}, onUnmounted: fn => unmounted.push(fn) },
    'vue-router': { useRoute: () => ({ query: {} }), onBeforeRouteLeave: () => {} },
    '@/composables/usePausableInterval': { usePausableInterval() {} },
    '@/composables/useGuestbookReaderNavigation': {
      useGuestbookReaderNavigation: () => ({
        message: vue.ref(''), position: vue.ref(0), total: vue.ref(0), pending: vue.ref(false),
        step: async () => false, goTo: async () => false, cancel() {},
      }),
    },
    '@/composables/useGuestbookReaderPanel': {
      useGuestbookReaderPanel: () => ({
        open: vue.ref(false), stage: vue.ref('idle'), component: vue.shallowRef(),
        trigger: vue.ref(null), region: vue.ref(null), toggle() {}, close: async () => {},
        retry: async () => {}, onKeydown() {},
      }),
    },
    '@/lib/guestbook-hot': { countMessageReactions: () => 0, scoreGuestbookMessage: () => 0, rankHotGuestbookMessages: (m) => m },
    '@/lib/guestbook-replies': { groupGuestbookReplies: (m) => ({ topLevel: m, repliesByParent: new Map() }), getRepliesFor: () => [], countRepliesFor: () => 0, applyGuestbookFilters: (m) => m, hasGuestbookSticker: () => false },
    '@/lib/guestbook-filters': { filterGuestbookThreads: (m) => m, resolveGuestbookLocalDateRange: () => ({ valid: true, error: '', fromInclusive: null, toExclusive: null }), selectVisibleGuestbookThreads: (grouped) => ({ topLevel: grouped.topLevel, repliesByParent: grouped.repliesByParent, messages: grouped.topLevel }) },
    '@/lib/guestbook-moderation': { MODERATION_HIDE_WALL_STORAGE_KEY: 'tangwz:guestbook-hide-flagged', MODERATION_STATE_STORAGE_KEY: 'tangwz:guestbook-moderation', filterModeratedMessages: (m) => m },
    '@/lib/guestbook-stickers': { GUESTBOOK_STICKERS_V2: [], REACTION_PALETTE_V2: ['❤️'], parseGuestbookStickers: () => [], recordRecentSticker: (r) => r },
    '@/lib/guestbook-composer': {
      classifyGuestbookSubmitFailure: () => ({ kind: 'rejected', message: '发布失败' }),
      cloneGuestbookReplyTarget: target => target ? { ...target } : null,
      describeGuestbookPublishSuccess: () => '留言已发布。',
      insertGuestbookMention: (text) => ({ text, inserted: false, reason: 'already-present' }),
      prepareGuestbookDraft: (nickname, content) => ({ ok: true, draft: { nickname: nickname.trim() || '匿名', content: content.trim() } }),
      sameGuestbookDraft: () => true,
    },
    '@/utils': { safeStorage: { get() { return null }, set() {} } },
    '@/lib/api': { fetchGuestbook: async () => [], postGuestbook: async (_nick, text) => posts.push(text) },
  }
  const globals = { window: new EventTarget() }
  const state = scope.run(() => load(script('../src/views/GuestbookView.vue'), imports, globals).default.setup({}, { expose() {} }))
  function enter(options) {
    let prevented = false
    state.onComposerKeydown({ key: 'Enter', ...options, preventDefault() { prevented = true } })
    return prevented
  }
  state.content.value = 'First draft'
  assert.equal(enter({ ctrlKey: true, isComposing: true }), false)
  assert.equal(enter({ metaKey: true, keyCode: 229 }), false)
  assert.equal(enter({}), false)
  assert.deepEqual(posts, []); assert.equal(state.content.value, 'First draft')
  assert.equal(enter({ ctrlKey: true }), true); await flush()
  state.content.value = 'Second draft'
  assert.equal(enter({ metaKey: true }), true); await flush()
  assert.deepEqual(posts, ['First draft', 'Second draft'])
})
