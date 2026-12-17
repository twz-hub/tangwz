import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as hubWidgetsConfig from '../src/lib/hubWidgetsConfig.ts'

import {
  DEFAULT_HUB_WIDGET_CARDS,
  moveHubWidgetCard,
  sanitizeFavoriteEntries,
  sanitizeHubWidgetCards,
  sortEntriesWithFavorites,
  toggleFavoriteEntry,
  toggleHubWidgetCard,
} from '../src/lib/hubWidgetsConfig.ts'

test('hub widgets config: sanitize, toggle visibility, and reorder', () => {
  const initial = sanitizeHubWidgetCards(null)
  assert.equal(initial.length, DEFAULT_HUB_WIDGET_CARDS.length)
  assert.ok(initial.every((c) => c.visible))

  const toggled = toggleHubWidgetCard(initial, 'data-cards')
  assert.equal(toggled.find((c) => c.id === 'data-cards')?.visible, false)

  const movedUp = moveHubWidgetCard(toggled, 'quick-links', 'up')
  assert.equal(movedUp[1].id, 'quick-links')
  assert.equal(movedUp[2].id, 'data-cards')

  const movedDown = moveHubWidgetCard(movedUp, 'widgets-bar', 'down')
  assert.equal(movedDown[0].id, 'quick-links')
  assert.equal(movedDown[1].id, 'widgets-bar')

  const sanitized = sanitizeHubWidgetCards([
    { id: 'command-bar', visible: false },
    { id: 'unknown-id', visible: true },
  ])
  assert.equal(sanitized.length, DEFAULT_HUB_WIDGET_CARDS.length)
  assert.equal(sanitized[0].id, 'command-bar')
  assert.equal(sanitized[0].visible, false)
})

test('hub favorite entries: sanitize, toggle, and prioritize sorting', () => {
  const cleaned = sanitizeFavoriteEntries(['/blog', '', '/blog', '/nest', 123])
  assert.deepEqual(cleaned, ['/blog', '/nest'])

  const added = toggleFavoriteEntry(cleaned, '/about')
  assert.deepEqual(added, ['/about', '/blog', '/nest'])

  const removed = toggleFavoriteEntry(added, '/blog')
  assert.deepEqual(removed, ['/about', '/nest'])

  const entries = [
    { label: 'Blog', to: '/blog' },
    { label: '小窝', to: '/nest' },
    { label: '关于', to: '/about' },
  ]
  const sorted = sortEntriesWithFavorites(entries, removed)
  assert.deepEqual(
    sorted.map((e) => e.to),
    ['/nest', '/about', '/blog'],
  )
})

test('authenticated management tools preserve local widget customization and favorites', () => {
  const hubSrc = readFileSync(new URL('../src/components/AdminHubTools.vue', import.meta.url), 'utf8')
  assert.match(hubSrc, /HUB_WIDGET_CARDS_STORAGE_KEY/)
  assert.match(hubSrc, /HUB_FAVORITE_ENTRIES_STORAGE_KEY/)
  assert.match(hubSrc, /toggleWidgetCardVisibility/)
  assert.match(hubSrc, /moveWidgetCardOrder/)
  assert.match(hubSrc, /toggleQuickLinkFavorite/)
  assert.match(hubSrc, /HubCommandBar/)
  assert.match(hubSrc, /safeStorage\.get\(HUB_WIDGET_CARDS_STORAGE_KEY\)/)
  assert.match(hubSrc, /safeStorage\.get\(HUB_FAVORITE_ENTRIES_STORAGE_KEY\)/)
  assert.match(hubSrc, /onMounted\(loadToolPreferences\)/)
  assert.doesNotMatch(hubSrc, /props\.active|settingsLoaded/)

  const adminSrc = readFileSync(new URL('../src/views/AdminView.vue', import.meta.url), 'utf8')
  assert.match(adminSrc, /<template v-else>[\s\S]*?<details class="admin-hub-tools-section glass enter"/)
  assert.match(adminSrc, /<AdminHubTools v-if="loggedIn && adminToolsOpen"/)
  assert.match(adminSrc, /:open="adminToolsOpen" @toggle="onAdminToolsToggle"/)

  const cmdSrc = readFileSync(new URL('../src/components/HubCommandBar.vue', import.meta.url), 'utf8')
  assert.match(cmdSrc, /PINNED_STORAGE_KEY/)
})

const toolsSource = readFileSync(new URL('../src/components/AdminHubTools.vue', import.meta.url), 'utf8')
const toolsScript = ts.transpileModule(compileScript(parse(toolsSource).descriptor, { id: 'admin-hub-tools' }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText

function toolsFixture(initial = [], storageBlocked = false) {
  const storage = new Map(initial)
  const props = vue.reactive({ token: 'admin-fixture-token' })
  const watchStops = []
  const reads = [], writes = [], lazyComponents = [], mounts = []
  const module = { exports: {} }
  const imports = {
    '@/config': { coupleConfig: { anniversary: '2020-01-01' } },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null) },
    '@/lib/hubWidgetsConfig': hubWidgetsConfig,
    '@/utils': { safeStorage: {
      get: key => {
        reads.push(key)
        if (storageBlocked) throw new Error('Storage unavailable')
        return storage.get(key) ?? null
      },
      set: (key, value) => { writes.push([key, value]); storage.set(key, value); return true },
    } },
  }
  vm.runInNewContext(toolsScript, {
    module, exports: module.exports, console, Date,
    require(id) {
      if (id === 'vue') return {
        ...vue,
        onMounted: callback => mounts.push(callback),
        watch: (source, callback, options) => {
          const stop = vue.watch(source, callback, options)
          watchStops.push(stop)
          return stop
        },
        defineAsyncComponent: options => { lazyComponents.push(options); return options },
      }
      assert.ok(Object.hasOwn(imports, id), `Unexpected eager tool import: ${id}`)
      return imports[id]
    },
  })
  const state = module.exports.default.setup(props, { expose() {} })
  const outer = { open: false }
  state.onVisitorToolsToggle({ currentTarget: outer })
  const toggleVisitorTools = open => { outer.open = open; state.onVisitorToolsToggle({ currentTarget: outer }) }
  const setToken = value => { props.token = value }
  return { state, reads, writes, lazyComponents, mount: () => mounts.forEach(callback => callback()), toggleVisitorTools, setToken }
}

const plain = value => JSON.parse(JSON.stringify(value))

test('management preferences and child tools stay idle until the disclosure mounts', () => {
  const cardsKey = hubWidgetsConfig.HUB_WIDGET_CARDS_STORAGE_KEY
  const favoritesKey = hubWidgetsConfig.HUB_FAVORITE_ENTRIES_STORAGE_KEY
  const { state, reads, writes, lazyComponents, mount } = toolsFixture([
    [cardsKey, JSON.stringify([{ id: 'command-bar', visible: true }, { id: 'data-cards', visible: false }])],
    [favoritesKey, JSON.stringify(['/about', '/blog', '/about', 123, ''])],
  ])
  assert.deepEqual(reads, [])
  assert.deepEqual(writes, [])
  assert.deepEqual(plain(state.widgetCards.value), [])
  assert.deepEqual(plain(state.favoriteEntries.value), [])
  assert.equal(lazyComponents.length, 4)
  for (const component of lazyComponents) assert.equal(typeof component.loader, 'function')
  assert.equal(state.visitorToolsMounted.value, false)
  assert.deepEqual(reads, [], 'the management disclosure is closed before any visitor data is read')
  mount()
  assert.deepEqual(reads, [cardsKey, favoritesKey])
  assert.equal(state.widgetCards.value[0].id, 'command-bar')
  assert.equal(state.widgetCards.value.find(card => card.id === 'data-cards').visible, false)
  assert.deepEqual(plain(state.favoriteEntries.value), ['/about', '/blog'])
  assert.deepEqual(plain(state.orderedQuickLinks.value.map(link => link.to)), ['/blog', '/about', '/nest', '/guestbook'])
  assert.deepEqual(writes, [], 'loading saved preferences must not overwrite them')
})

test('corrupt or unavailable local preferences fall back independently without writes', () => {
  const cardsKey = hubWidgetsConfig.HUB_WIDGET_CARDS_STORAGE_KEY
  const favoritesKey = hubWidgetsConfig.HUB_FAVORITE_ENTRIES_STORAGE_KEY
  for (const blocked of [false, true]) {
    const { state, mount, writes } = toolsFixture([
      [cardsKey, '{invalid'], [favoritesKey, JSON.stringify(['/nest'])],
    ], blocked)
    assert.doesNotThrow(mount)
    assert.deepEqual(plain(state.widgetCards.value), DEFAULT_HUB_WIDGET_CARDS)
    assert.deepEqual(plain(state.favoriteEntries.value), blocked ? [] : ['/nest'])
    assert.deepEqual(writes, [])
  }
  const invalidFavorites = toolsFixture([[favoritesKey, '{invalid']])
  invalidFavorites.mount()
  assert.deepEqual(plain(invalidFavorites.state.favoriteEntries.value), [])
})

test('visitor management panel mounts only on disclosure, unloads on collapse, and closes on token change', async () => {
  const { state, toggleVisitorTools, setToken } = toolsFixture()
  assert.equal(state.visitorToolsOpen.value, false)
  assert.equal(state.visitorToolsMounted.value, false)
  toggleVisitorTools(true)
  assert.equal(state.visitorToolsOpen.value, true)
  assert.equal(state.visitorToolsMounted.value, true)
  toggleVisitorTools(false)
  assert.equal(state.visitorToolsOpen.value, false)
  assert.equal(state.visitorToolsMounted.value, false)
  toggleVisitorTools(true)
  assert.equal(state.visitorToolsOpen.value, true)
  assert.equal(state.visitorToolsMounted.value, true)
  setToken('new-token')
  await Promise.resolve()
  assert.equal(state.visitorToolsOpen.value, false)
  assert.equal(state.visitorToolsMounted.value, false)
  toggleVisitorTools(false)
})

test('authenticated tool actions persist existing presets, visibility, order and favorites', () => {
  const { state, writes, mount } = toolsFixture()
  mount()
  state.applyLayoutPreset('minimal')
  assert.deepEqual(plain(state.widgetCards.value.filter(card => card.visible).map(card => card.id)), ['command-bar', 'quick-links'])
  state.toggleWidgetCardVisibility('data-cards')
  assert.equal(state.widgetCards.value.find(card => card.id === 'data-cards').visible, true)
  state.moveWidgetCardOrder('data-cards', 'up')
  assert.equal(state.widgetCards.value[2].id, 'data-cards')
  state.toggleQuickLinkFavorite('/nest')
  assert.equal(state.orderedQuickLinks.value[0].to, '/nest')
  state.refreshAllWidgets()
  assert.equal(state.refreshTick.value, 1)
  assert.notEqual(state.lastRefreshedAt.value, '')
  assert.equal(writes.length, 4)
  for (const [key, value] of writes) {
    assert.ok([hubWidgetsConfig.HUB_WIDGET_CARDS_STORAGE_KEY, hubWidgetsConfig.HUB_FAVORITE_ENTRIES_STORAGE_KEY].includes(key))
    assert.doesNotThrow(() => JSON.parse(value))
  }
})
