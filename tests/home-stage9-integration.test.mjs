import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const transpile = source => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const source = read('src/views/HomeView.vue')
const descriptor = parse(source).descriptor
const script = compileScript(descriptor, { id: 'home-stage9-integration' })
// Replace only import() transport, not the loader functions or any production guards.
const transportScript = script.content
  .replace("import('@/lib/home-media-tools')", '__loadMediaTools()')
  .replace(/import\('(@\/components\/HomeFootprints\.vue)'\)/g, (_, path) => `__loadTool('${path}')`)
const code = transpile(transportScript)
const template = compileTemplate({
  source: descriptor.template.content, filename: 'HomeView.vue', id: 'home-stage9-integration',
  compilerOptions: { bindingMetadata: script.bindings },
})
const flush = async () => { await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
const paths = {
  music: '@/lib/home-media-tools',
  podcast: '@/lib/home-media-tools',
  countdown: '@/lib/home-media-tools',
  market: '@/lib/home-media-tools',
}
const configKey = Symbol('test-site-config')
const profileKey = Symbol('test-profile')

function evaluate(text, imports, extra = {}) {
  const module = { exports: {} }
  vm.runInNewContext(text, {
    module, exports: module.exports, ...extra,
    require(id) { assert.ok(Object.hasOwn(imports, id), `Unexpected import: ${id}`); return imports[id] },
  })
  return module.exports
}

function harness({ minimalMode = false, rendered = false, preferences = {} } = {}) {
  const values = new Map(Object.entries(preferences).map(([profile, enabled]) => [`tangwz:home-widgets:${profile}`, JSON.stringify(enabled)]))
  const storageCalls = []
  const storage = {
    getItem(key) { storageCalls.push(['get', key]); return values.get(key) ?? null },
    setItem(key, value) { storageCalls.push(['set', key]); values.set(key, value) },
  }
  const widgetPreferences = evaluate(transpile(read('src/lib/home-widget-market.ts')), {}, { window: { localStorage: storage } })
  const route = vue.reactive({ meta: { profile: 'tangwz' } })
  const minimal = vue.ref(minimalMode)
  const requests = [], unmounted = []
  const configs = { tangwz: { name: 'Tangwz', status: { text: 'first fixture' } }, lixq: { name: 'Lixq', status: { text: 'second fixture' } } }
  const siteConfig = { SITE_CONFIG_KEY: configKey, PROFILE_KEY: profileKey, resolveProfile: key => configs[key] }
  const ProfileScope = evaluate(transpile(compileScript(parse(read('src/components/ProfileScope.vue')).descriptor,
    { id: 'stage9-profile-scope', inlineTemplate: true }).content), { vue, '@/composables/useSiteConfig': siteConfig }).default
  const Blank = { render: () => null }
  const imports = {
    vue: rendered ? vue : { ...vue, useId: () => 'home-test', onUnmounted: fn => unmounted.push(fn) },
    'vue-router': { useRoute: () => route },
    '@/composables/useSiteConfig': siteConfig,
    '@/composables/useMinimal': { useMinimal: () => ({ minimal, toggle: () => { minimal.value = !minimal.value } }) },
    '@/lib/api': { fetchPosts: async () => ({ posts: [], hasMore: false }) },
    '@/lib/home-widget-market': widgetPreferences,
  }
  for (const name of ['DevicePanel', 'HeroCard', 'HomeGreeting', 'HomeTimeline', 'PageFooter', 'SiteList', 'TimePanel']) {
    imports[`@/components/${name}.vue`] = { default: Blank }
  }
  imports['@/components/ProfileScope.vue'] = { default: ProfileScope }
  const component = evaluate(code, imports, {
    AbortController,
    window: { matchMedia: () => ({ matches: true }) },
    __loadTool(path) { const pending = Promise.withResolvers(); requests.push({ path, ...pending }); return pending.promise },
    __loadMediaTools() {
      const pending = Promise.withResolvers()
      requests.push({ path: '@/lib/home-media-tools', ...pending })
      return pending.promise
    },
  }).default
  if (!rendered) {
    const scope = vue.effectScope()
    const state = scope.run(() => component.setup({}, { expose() {} }))
    return { state, route, minimal, requests, storageCalls, values, unmount() { scope.stop(); unmounted.forEach(fn => fn()) } }
  }
  // A tiny host renderer exercises real Vue provide/inject, keyed mounts and click bindings.
  const node = (type, text = '') => ({ type, text, children: [], props: {}, style: {}, parent: null })
  const renderer = vue.createRenderer({
    createElement: type => node(type), createText: text => node('#text', text), createComment: text => node('#comment', text),
    setText: (el, text) => { el.text = text },
    setElementText: (el, text) => { el.text = text; el.children = [] },
    parentNode: el => el.parent,
    nextSibling: el => el.parent?.children[el.parent.children.indexOf(el) + 1] ?? null,
    patchProp: (el, key, previous, next) => { el.props[key] = next },
    insert(el, parent, anchor = null) {
      if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1)
      el.parent = parent
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, el)
    },
    remove(el) { if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1); el.parent = null },
  })
  // Disable DOM-only transition hooks; production watcher and keyed ProfileScope remain real.
  const renderVue = {
    ...vue, vModelSelect: {},
    Transition: { inheritAttrs: false, emits: ['after-enter'], setup: (_, { slots }) => () => slots.default?.() },
  }
  component.render = evaluate(transpile(template.code), { vue: renderVue }).render
  const app = renderer.createApp(component)
  app.component('RouterLink', { setup: (_, { slots }) => () => vue.h('a', {}, slots.default?.()) })
  const root = node('root')
  app.mount(root)
  const find = (predicate, current = root) => predicate(current) ? current : current.children.map(child => find(predicate, child)).find(Boolean)
  const buttons = label => find(el => el.type === 'button' && el.text === label)
  return { state: app._instance.setupState, route, minimal, requests, configs, root, buttons, storageCalls, values, widgetPreferences, find, unmount: () => app.unmount() }
}

for (const key of Object.keys(paths)) {
  test(`actual ${key} loader is cold, explicit, deduplicated and closes without loading another tool`, async () => {
    const h = harness()
    try {
      assert.equal(h.requests.length, 0)
      assert.equal(h.state.homeToolComponent.value, undefined)
      h.state.toggleHomeTool(key)
      assert.equal(h.requests.length, 1)
      assert.equal(h.requests[0].path, paths[key])
      assert.equal(h.state.homeToolLoading.value, true)
      await h.state.loadHomeTool(key)
      assert.equal(h.requests.length, 1, 'retry while pending cannot start another import')
      const component = { name: `fixture-${key}` }
      h.requests[0].resolve({ [key]: component })
      await flush()
      assert.equal(h.state.homeToolComponent.value, component)
      assert.equal(h.state.homeToolLoading.value, false)
      h.state.toggleHomeTool(key)
      assert.equal(h.state.selectedHomeTool.value, undefined)
      assert.equal(h.state.homeToolComponent.value, undefined)
      assert.equal(h.requests.length, 1)
    } finally { h.unmount() }
  })
}

for (const key of ['podcast', 'market']) test(`${key} failed imports expose retry state, and an explicit retry loads the selected tool`, async () => {
  const h = harness()
  try {
    h.state.toggleHomeTool(key)
    h.requests[0].reject(new Error('offline chunk'))
    await flush()
    assert.equal(h.state.homeToolError.value, true)
    assert.equal(h.state.homeToolLoading.value, false)
    assert.equal(h.state.homeToolComponent.value, undefined)
    const retry = h.state.loadHomeTool(key)
    assert.equal(h.state.homeToolError.value, false)
    assert.equal(h.requests.length, 2)
    h.requests[1].resolve({ [key]: { name: 'retry-result' } })
    await retry
    assert.equal(h.state.homeToolComponent.value.name, 'retry-result')
  } finally { h.unmount() }
})

test('close and tool replacement discard late imports without overwriting current loading or error state', async () => {
  const h = harness()
  try {
    h.state.toggleHomeTool('music')
    h.state.toggleHomeTool('music')
    h.requests[0].resolve({ default: { name: 'closed' } })
    await flush()
    assert.equal(h.state.homeToolComponent.value, undefined)
    h.state.toggleHomeTool('music')
    h.state.toggleHomeTool('countdown')
    h.requests[1].reject(new Error('obsolete'))
    await flush()
    assert.equal(h.state.selectedHomeTool.value, 'countdown')
    assert.equal(h.state.homeToolLoading.value, true)
    assert.equal(h.state.homeToolError.value, false)
    h.requests[2].resolve({ countdown: { name: 'current' } })
    await flush()
    assert.equal(h.state.homeToolComponent.value.name, 'current')
  } finally { h.unmount() }
})

for (const mode of ['minimal', 'profile', 'changingProfile', 'unmount']) {
  for (const key of ['music', 'market']) test(`${mode} cancels late ${key} success/failure and cannot auto-open after restoration`, async () => {
    for (const outcome of ['resolve', 'reject']) {
      const h = harness()
      h.state.toggleHomeTool(key)
      if (mode === 'minimal') h.minimal.value = true
      if (mode === 'profile') h.route.meta.profile = 'lixq'
      if (mode === 'changingProfile') h.state.changingProfile.value = true
      if (mode === 'unmount') h.unmount()
      assert.equal(h.state.selectedHomeTool.value, undefined)
      h.requests[0][outcome](outcome === 'resolve' ? { [key]: { name: 'obsolete' } } : new Error('obsolete'))
      await flush()
      assert.equal(h.state.homeToolComponent.value, undefined)
      assert.equal(h.state.homeToolError.value, false)
      assert.equal(h.state.homeToolLoading.value, false)
      h.minimal.value = false
      h.state.changingProfile.value = false
      await flush()
      assert.equal(h.requests.length, 1)
      assert.equal(h.state.selectedHomeTool.value, undefined)
      if (mode === 'unmount') {
        h.state.toggleHomeTool('podcast')
        assert.equal(h.requests.length, 1, 'a disposed handler cannot issue a new import')
      } else h.unmount()
    }
  })
}

test('minimal and profile-transition guards reject explicit stale opens without any import', () => {
  const h = harness({ minimalMode: true })
  try {
    h.state.toggleHomeTool('podcast')
    assert.equal(h.requests.length, 0)
    h.minimal.value = false
    h.state.changingProfile.value = true
    h.state.toggleHomeTool('music')
    assert.equal(h.requests.length, 0)
  } finally { h.unmount() }
})

test('rendered tools inherit the keyed ProfileScope config and unmount on close, minimal, profile switch and leave', async () => {
  const h = harness({ rendered: true })
  const mounted = [], released = []
  const Tool = {
    props: ['active', 'profileKey'],
    setup(props) {
      const config = vue.inject(configKey)
      const profile = vue.inject(profileKey)
      mounted.push({ config, profile, active: props.active, propProfile: props.profileKey })
      vue.onBeforeUnmount(() => released.push(profile))
      return () => vue.h('div', config.status.text)
    },
  }
  const open = async label => {
    h.buttons(label).props.onClick()
    h.requests.at(-1).resolve({ music: Tool, podcast: Tool, countdown: Tool })
    await flush()
  }
  try {
    assert.equal(h.requests.length, 0)
    await open('音乐与状态')
    assert.equal(mounted[0].config, h.configs.tangwz)
    assert.equal(mounted[0].profile, 'tangwz')
    assert.equal(mounted[0].propProfile, 'tangwz')
    assert.equal(mounted[0].active, true)
    h.buttons('音乐与状态').props.onClick()
    await flush()
    assert.deepEqual(released, ['tangwz'])
    await open('播客')
    h.minimal.value = true
    await flush()
    assert.equal(released.length, 2)
    h.minimal.value = false
    await flush()
    assert.equal(mounted.length, 2, 'restoring full view does not remount a player')
    await open('倒计时')
    h.route.meta.profile = 'lixq'
    await flush()
    assert.equal(released.length, 3)
    h.state.changingProfile = false
    await flush()
    await open('音乐与状态')
    assert.equal(mounted[3].config, h.configs.lixq)
    assert.equal(mounted[3].profile, 'lixq')
    assert.equal(mounted[3].propProfile, 'lixq')
  } finally { h.unmount() }
  assert.deepEqual(released, ['tangwz', 'tangwz', 'tangwz', 'lixq'])
})

test('stored preferences hide tools independently for both profiles without loading hidden modules', async () => {
  const h = harness({ rendered: true, preferences: { tangwz: ['music'], lixq: ['countdown'] } })
  try {
    assert.ok(h.buttons('音乐与状态'))
    assert.equal(h.buttons('播客'), undefined)
    assert.equal(h.buttons('倒计时'), undefined)
    assert.ok(h.buttons('小组件市场'))
    h.state.toggleHomeTool('podcast')
    assert.equal(h.requests.length, 0, 'a stale hidden-tool callback must not import the family')
    h.route.meta.profile = 'lixq'
    await flush()
    h.state.changingProfile = false
    await flush()
    assert.equal(h.buttons('音乐与状态'), undefined)
    assert.equal(h.buttons('播客'), undefined)
    assert.ok(h.buttons('倒计时'))
    assert.ok(h.buttons('小组件市场'))
    assert.equal(h.requests.length, 0)
    assert.deepEqual(h.storageCalls, [['get', 'tangwz:home-widgets:tangwz'], ['get', 'tangwz:home-widgets:lixq']])
  } finally { h.unmount() }
})

test('real market update event immediately changes visible buttons and restores saved per-profile choices', async () => {
  const h = harness({ rendered: true, preferences: { tangwz: [], lixq: ['countdown'] } })
  const market = parse(read('src/components/HomeWidgetMarket.vue')).descriptor
  const marketScript = compileScript(market, { id: 'stage10-market-integration' })
  const Market = evaluate(transpile(marketScript.content), { vue, '@/lib/home-widget-market': h.widgetPreferences }).default
  const marketTemplate = compileTemplate({ source: market.template.content, filename: 'HomeWidgetMarket.vue', id: 'stage10-market-integration', compilerOptions: { bindingMetadata: marketScript.bindings } })
  assert.deepEqual(marketTemplate.errors, [])
  Market.render = evaluate(transpile(marketTemplate.code), { vue }).render
  const open = async () => {
    h.buttons('小组件市场').props.onClick()
    h.requests.at(-1).resolve({ market: Market })
    await flush()
  }
  const toggle = label => h.find(el => el.type === 'button' && el.props['aria-label'] === `显示${label}`)
  try {
    assert.equal(h.requests.length, 0)
    assert.equal(h.buttons('音乐与状态'), undefined)
    assert.equal(h.buttons('播客'), undefined)
    assert.equal(h.buttons('倒计时'), undefined)
    await open()
    assert.equal(h.requests.length, 1)
    assert.equal(toggle('播客').props['aria-pressed'], false)
    toggle('播客').props.onClick()
    await flush()
    assert.ok(h.buttons('播客'))
    assert.equal(toggle('播客').props['aria-pressed'], true)
    assert.equal(h.values.get('tangwz:home-widgets:tangwz'), '["podcast"]')
    assert.equal(h.values.get('tangwz:home-widgets:lixq'), '["countdown"]')
    assert.equal(h.requests.length, 1, 'enabling a media tool only reveals its button')
    h.buttons('恢复默认显示').props.onClick()
    await flush()
    for (const label of ['音乐与状态', '播客', '倒计时']) assert.ok(h.buttons(label))
    assert.equal(h.values.get('tangwz:home-widgets:tangwz'), '["music","podcast","countdown"]')
    h.route.meta.profile = 'lixq'
    await flush()
    h.state.changingProfile = false
    await flush()
    assert.equal(h.buttons('音乐与状态'), undefined)
    assert.ok(h.buttons('倒计时'))
    await open()
    toggle('倒计时').props.onClick()
    await flush()
    assert.equal(h.buttons('倒计时'), undefined)
    assert.equal(h.values.get('tangwz:home-widgets:lixq'), '[]')
    assert.ok(h.buttons('小组件市场'))
    h.route.meta.profile = 'tangwz'
    await flush()
    h.state.changingProfile = false
    await flush()
    for (const label of ['音乐与状态', '播客', '倒计时']) assert.ok(h.buttons(label))
    assert.equal(h.requests.length, 2, 'profile restoration does not reopen the market or media')
  } finally { h.unmount() }
})

test('optional config stays unconfigured and template retains lazy footprints, accessible retry and no cold media', () => {
  assert.deepEqual(template.errors, [])
  const configs = evaluate(transpile(read('src/config.ts')), {})
  for (const config of [configs.tangwzConfig, configs.lixqConfig]) {
    for (const key of ['music', 'status', 'podcasts', 'countdown']) assert.equal(Object.hasOwn(config, key), false)
  }
  assert.match(read('src/config.ts'), /自托管音频的根相对路径/)
  assert.match(source, /import\('@\/lib\/home-media-tools'\)/)
  assert.doesNotMatch(source, /import\s+(?:HomeMusicStatus|HomePodcastPlayer|HomeCountdown)\s+from/)
  const mediaTools = read('src/lib/home-media-tools.ts')
  for (const name of ['HomeMusicStatus', 'HomePodcastPlayer', 'HomeCountdown', 'HomeWidgetMarket']) {
    assert.match(mediaTools, new RegExp(`from '@/components/${name}\\.vue'`))
  }
  assert.match(source, /import\('@\/components\/HomeFootprints\.vue'\)/)
  assert.match(source, /@click="loadHomeTool\(selectedHomeTool\)"/)
  assert.match(source, /:aria-expanded="selectedHomeTool === tool.key"/)
  assert.doesNotMatch(source, /<audio|new Audio|autoplay|modulepreload|prefetch/)
  assert.match(source, /visibleHomeTools/)
})
