import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const helperSource = read('src/lib/home-footprints.ts')
const helperCode = ts.transpileModule(helperSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const homeSource = read('src/components/HomeManagementPanel.vue')
const publicHomeSource = read('src/views/HomeView.vue')
const homeDescriptor = parse(homeSource).descriptor
const publicHomeDescriptor = parse(publicHomeSource).descriptor
const homeTemplate = compileTemplate({ source: homeDescriptor.template.content, filename: 'HomeManagementPanel.vue', id: 'home-stage8-home' })
const publicHomeTemplate = compileTemplate({ source: publicHomeDescriptor.template.content, filename: 'HomeView.vue', id: 'home-stage8-public-home' })
const componentSource = read('src/components/HomeFootprints.vue')
const componentDescriptor = parse(componentSource).descriptor
const componentTemplate = compileTemplate({ source: componentDescriptor.template.content, filename: 'HomeFootprints.vue', id: 'home-stage8-component' })
const componentScript = compileScript(componentDescriptor, { id: 'home-stage8-footprints' }).content
const componentCode = ts.transpileModule(componentScript, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const flush = () => new Promise(resolve => setImmediate(resolve))

function loadHelper() {
  const module = { exports: {} }
  vm.runInNewContext(helperCode, { module, exports: module.exports })
  return module.exports
}

function memoryStorage(initial = null, { failGet = false, failSet = false, failRemove = false } = {}) {
  const values = new Map(initial === null ? [] : [['tangwz:home-footprints:v1', initial]])
  const calls = []
  return {
    calls,
    values,
    getItem(key) {
      calls.push(['get', key])
      if (failGet) throw new Error('storage read denied')
      return values.get(key) ?? null
    },
    setItem(key, value) {
      calls.push(['set', key])
      if (failSet) throw new Error('storage write denied')
      values.set(key, String(value))
    },
    removeItem(key) {
      calls.push(['remove', key])
      if (failRemove) throw new Error('storage delete denied')
      values.delete(key)
    },
  }
}

function mountComponent({ storage = memoryStorage(), profileKey = 'tangwz', active = true, managementEntry = false } = {}) {
  const scope = vue.effectScope()
  const props = vue.reactive({ profileKey, active, initialHomePath: `/${profileKey}` })
  const mounted = []
  const unmounted = []
  const handlers = new Set()
  const route = { value: managementEntry
    ? { path: '/admin', meta: {}, name: 'admin' }
    : { path: `/${profileKey}`, meta: { profile: profileKey }, name: 'home' } }
  const router = {
    currentRoute: route,
    afterEach(handler) {
      handlers.add(handler)
      return () => handlers.delete(handler)
    },
  }
  const imports = {
    vue: {
      ...vue,
      useId: () => `test-id-${mounted.length}`,
      onMounted: fn => mounted.push(fn),
      onUnmounted: fn => unmounted.push(fn),
    },
    'vue-router': { useRouter: () => router },
    '@/lib/home-footprints': loadHelper(),
  }
  const module = { exports: {} }
  vm.runInNewContext(componentCode, {
    module, exports: module.exports, window: { sessionStorage: storage }, Date,
    require(id) {
      assert.ok(Object.hasOwn(imports, id), `Unexpected import ${id}`)
      return imports[id]
    },
  })
  const component = module.exports.default
  const state = scope.run(() => component.setup(props, { expose() {} }))
  for (const hook of mounted) hook()
  return {
    state, props, route, router, handlers, storage,
    navigate(path, name = path === '/not-found' ? 'not-found' : 'public') {
      route.value = { path, name, meta: {} }
      for (const handler of [...handlers]) handler(route.value, {}, undefined)
    },
    unmount() {
      scope.stop()
      for (const hook of unmounted) hook()
    },
  }
}

test('history stays off before consent; the component loads no network and only records opted-in public route changes', async () => {
  const storage = memoryStorage()
  const h = mountComponent({ storage })
  try {
    assert.equal(h.state.enabled.value, false)
    assert.deepEqual(storage.calls.map(call => call[0]), ['get'])
    assert.equal(h.handlers.size, 0)
    h.state.enable()
    assert.equal(h.state.enabled.value, true)
    assert.equal(h.state.visits.value[0].path, '/tangwz')
    assert.ok(storage.calls.some(([kind]) => kind === 'set'))

    h.navigate('/blog/hello-world')
    assert.equal(h.state.visits.value[0].path, '/blog/hello-world')
    const beforePrivate = h.state.visits.value.length
    h.navigate('/trips')
    h.navigate('/not-found', 'not-found')
    assert.equal(h.state.visits.value.length, beforePrivate)
    assert.equal(h.handlers.size, 1)
  } finally { h.unmount() }
})

test('authenticated manager consent seeds only the originating profile home, never /admin', () => {
  const h = mountComponent({ profileKey: 'lixq', managementEntry: true })
  try {
    assert.equal(h.route.value.path, '/admin')
    h.state.enable()
    assert.equal(h.state.visits.value[0]?.path, '/lixq')
    assert.equal(h.state.visits.value.some(visit => visit.path === '/admin'), false)
    h.navigate('/blog/hello-world')
    assert.equal(h.state.visits.value[0]?.path, '/blog/hello-world')
    assert.equal(h.state.visits.value.some(visit => visit.path === '/admin'), false)
  } finally { h.unmount() }
})

test('route/profile pause and component disposal remove listeners and prevent late writes', () => {
  const storage = memoryStorage()
  const h = mountComponent({ storage })
  h.state.enable()
  h.route.value = { path: '/lixq', name: 'lixq-home', meta: { profile: 'lixq' } }
  h.props.profileKey = 'lixq'
  assert.equal(h.handlers.size, 1)
  assert.equal(h.state.visits.value[0].path, '/lixq')
  const writesBeforePause = storage.calls.filter(([kind]) => kind === 'set').length
  h.props.active = false
  assert.equal(h.handlers.size, 0)
  h.navigate('/blog/paused')
  assert.equal(storage.calls.filter(([kind]) => kind === 'set').length, writesBeforePause)
  h.props.active = true
  assert.equal(h.handlers.size, 1)
  h.unmount()
  assert.equal(h.handlers.size, 0)
  const writesAtUnmount = storage.calls.filter(([kind]) => kind === 'set').length
  assert.equal(h.handlers.size, 0)
  assert.equal(storage.calls.filter(([kind]) => kind === 'set').length, writesAtUnmount)
})

test('component delete control clears session data and disables its router recorder', () => {
  const storage = memoryStorage()
  const h = mountComponent({ storage })
  h.state.enable()
  h.navigate('/blog/example')
  assert.ok(h.state.visits.value.length)
  assert.equal(h.handlers.size, 1)
  h.state.deleteAndDisable()
  assert.equal(h.state.enabled.value, false)
  assert.equal(h.state.visits.value.length, 0)
  assert.equal(h.handlers.size, 0)
  assert.equal(storage.values.has('tangwz:home-footprints:v1'), false)
  h.navigate('/blog/after-delete')
  assert.equal(h.state.visits.value.length, 0)
  h.unmount()
})

test('helper caps at twelve distinct paths, rejects malformed timestamps/slugs, and de-duplicates restored records', () => {
  const { createHomeFootprintStore, HOME_FOOTPRINT_MAX, HOME_FOOTPRINT_STORAGE_KEY } = loadHelper()
  const storage = memoryStorage()
  const store = createHomeFootprintStore(storage)
  store.restore(2_000_000_000_000)
  assert.equal(storage.calls.filter(([kind]) => kind === 'set').length, 0)
  const baseTime = Date.now() - 1000
  store.record('/blog/bad%2fslug', baseTime)
  store.record('/love?private=query', baseTime)
  store.record('/love', Number.NaN)
  assert.equal(store.snapshot().visits.length, 0)

  store.enable()
  store.record('/love', Date.now() + 60_000)
  assert.equal(store.snapshot().visits.length, 0, 'future timestamps are rejected')
  for (let index = 0; index < HOME_FOOTPRINT_MAX + 3; index += 1) {
    store.record(`/blog/article-${index}`, baseTime + index)
  }
  assert.equal(store.snapshot().visits.length, HOME_FOOTPRINT_MAX)
  assert.equal(new Set(store.snapshot().visits.map(item => item.path)).size, HOME_FOOTPRINT_MAX)
  store.record('/blog/article-1', Date.now() - 1)
  assert.equal(store.snapshot().visits.length, HOME_FOOTPRINT_MAX)
  assert.equal(store.snapshot().visits[0].path, '/blog/article-1')

  const ordered = createHomeFootprintStore(memoryStorage())
  ordered.restore(2_000_000_000_000)
  ordered.enable()
  const orderedTime = Date.now() - 5000
  ordered.record('/love', orderedTime)
  ordered.record('/about', orderedTime + 1000)
  ordered.record('/love', orderedTime + 2000)
  assert.deepEqual(Array.from(ordered.snapshot().visits, item => item.path), ['/love', '/about'])
  assert.equal(ordered.snapshot().visits[0].at, orderedTime + 2000)

  storage.values.set(HOME_FOOTPRINT_STORAGE_KEY, JSON.stringify({ version: 1, enabled: true, visits: [
    { path: '/love', at: Date.now() - 1000 },
    { path: '/love', at: Date.now() - 500 },
  ] }))
  const restored = createHomeFootprintStore(storage)
  restored.restore(2_000_000_000_000)
  assert.deepEqual(Array.from(restored.snapshot().visits, item => item.path), ['/love'])
})

test('corrupt, oversized, invalid-time, and over-cap storage never enables consent or rewrites history', () => {
  const { createHomeFootprintStore, HOME_FOOTPRINT_STORAGE_KEY, HOME_FOOTPRINT_MAX } = loadHelper()
  const invalidPayloads = [
    '{broken json', 'x'.repeat(8193),
    JSON.stringify({ version: 1, enabled: false, visits: [{ path: '/love', at: Date.now() }] }),
    JSON.stringify({ version: 1, enabled: true, visits: [{ path: '/love', at: Date.now() + 60_000 }] }),
    JSON.stringify({ version: 1, enabled: true, visits: [{ path: '/love', at: 1 }] }),
    JSON.stringify({ version: 1, enabled: true, visits: [{ path: '/blog/%2F', at: Date.now() }] }),
    JSON.stringify({ version: 1, enabled: true, visits: Array.from({ length: HOME_FOOTPRINT_MAX + 1 }, (_, i) => ({ path: `/blog/a-${i}`, at: Date.now() })) }),
  ]
  for (const payload of invalidPayloads) {
    const storage = memoryStorage(payload)
    const store = createHomeFootprintStore(storage)
    store.restore()
    assert.equal(store.snapshot().enabled, false)
    assert.equal(store.snapshot().visits.length, 0)
    assert.equal(storage.calls.some(([kind]) => kind === 'set' || kind === 'remove'), false)
    assert.equal(storage.values.get(HOME_FOOTPRINT_STORAGE_KEY), payload)
  }
})

test('storage failures degrade to volatile memory; delete clears data and disables, reporting a denied erase', () => {
  const { createHomeFootprintStore } = loadHelper()
  const unavailable = createHomeFootprintStore(undefined)
  unavailable.restore()
  unavailable.enable()
  unavailable.record('/love', Date.now())
  assert.equal(unavailable.snapshot().enabled, true)
  assert.equal(unavailable.snapshot().volatile, true)
  assert.deepEqual(Array.from(unavailable.snapshot().visits, item => item.path), ['/love'])

  const denied = memoryStorage(JSON.stringify({ version: 1, enabled: true, visits: [] }), { failRemove: true })
  const store = createHomeFootprintStore(denied)
  store.restore()
  store.record('/love', Date.now())
  store.deleteAndDisable()
  assert.equal(store.snapshot().enabled, false)
  assert.equal(store.snapshot().visits.length, 0)
  assert.equal(store.snapshot().eraseFailed, true)
})

test('delete-and-disable removes persisted data and prevents further writes until a new opt-in', () => {
  const { createHomeFootprintStore, HOME_FOOTPRINT_STORAGE_KEY } = loadHelper()
  const storage = memoryStorage()
  const store = createHomeFootprintStore(storage)
  store.restore()
  store.enable()
  store.record('/love', 1_800_000_000_000)
  assert.ok(storage.values.has(HOME_FOOTPRINT_STORAGE_KEY))
  store.deleteAndDisable()
  const writeCount = storage.calls.filter(([kind]) => kind === 'set').length
  assert.equal(storage.values.has(HOME_FOOTPRINT_STORAGE_KEY), false)
  store.record('/about', 1_800_000_000_001)
  assert.equal(storage.calls.filter(([kind]) => kind === 'set').length, writeCount)
  assert.equal(store.snapshot().enabled, false)
})

test('owner tools keep footprint code behind authenticated lazy imports and no longer expose it on Home', async () => {
  assert.deepEqual(homeTemplate.errors, [])
  assert.deepEqual(publicHomeTemplate.errors, [])
  assert.doesNotMatch(publicHomeSource, /HomeOptionalTools|HomeFootprints|fetchPosts|timeline|可选工具|足迹/)
  assert.deepEqual(componentTemplate.errors, [])
  const optionalSource = read('src/components/HomeOptionalTools.vue')
  assert.match(optionalSource, /import\('\@\/components\/HomeFootprints\.vue'\)/)
  assert.match(homeSource, /import\('\@\/components\/HomeOptionalTools\.vue'\)/)
  assert.match(homeSource, /import\('\@\/components\/HomeTimeline\.vue'\)/)
  assert.match(homeSource, /timelineStage/)
  assert.doesNotMatch(homeSource, /^\s*import\s+HomeTimeline\s+from/m)
  assert.doesNotMatch(publicHomeSource, /^\s*import\s+(?:HomeTimeline|HomeOptionalTools|HomeFootprints)/m)
  assert.match(optionalSource, /watch\(\(\) => props\.active, value => \{ if \(!value\) footprintsOpen\.value = false \}/)
  assert.match(optionalSource, /class="home-footprints-host/)
  assert.match(homeSource, /:active="homeToolsActive"/)
  assert.match(homeSource, /homeDisposed = true/)
  assert.match(homeSource, /watch\(\[profileKey, homeToolsActive\]/)
  assert.match(homeSource, /import\('\@\/components\/HomeTimeline\.vue'\)/)
  const managementEntry = read('src/components/HomeManagementEntry.vue')
  assert.match(managementEntry, /await import\('\@\/components\/HomeManagementPanel\.vue'/)
  assert.match(managementEntry, /author === 'all'/)
  assert.match(read('src/views/AdminView.vue'), /<HomeManagementEntry v-if="myAuthor !== 'unknown'/)
  assert.match(componentSource, /sessionStorage/)
  assert.doesNotMatch(componentSource, /fetchJson|fetch\(|Authorization|localStorage/)
  assert.match(componentSource, /最多保存 12 个不同的公开地址/)
  assert.match(componentSource, /props\.initialHomePath === `\/\$\{props\.profileKey\}`/)
  assert.match(optionalSource, /:initial-home-path="initialHomePath"/)
  assert.match(componentSource, /删除全部足迹并关闭记录/)
  assert.match(componentSource, /未保存查询词|不保存查询词/)
  assert.match(componentSource, /aria-describedby="scopeId"/)
  await flush()
})
