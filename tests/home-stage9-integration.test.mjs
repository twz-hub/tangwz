import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const home = read('src/components/HomeManagementPanel.vue')
const publicHome = read('src/views/HomeView.vue')
const optional = read('src/components/HomeOptionalTools.vue')
const descriptor = parse(optional).descriptor
const script = compileScript(descriptor, { id: 'home-stage9-optional' })
const source = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const flush = () => new Promise(resolve => setImmediate(resolve))

function setup({ active = true } = {}) {
  const scope = vue.effectScope(), unmounted = [], requests = []
  const props = vue.reactive({ active, profileKey: 'tangwz' })
  const imports = {
    vue: { ...vue, useId: () => 'stage9-optional', onUnmounted: fn => unmounted.push(fn) },
    '@/lib/home-widget-market': { loadHomeWidgetPreferences: () => ['music', 'podcast', 'countdown'] },
  }
  const code = ts.transpileModule(script.content.replace("import('@/lib/home-media-tools')", '__loadMediaTools()'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const compiled = { exports: {} }
  vm.runInNewContext(code, { module: compiled, exports: compiled.exports, AbortController,
    __loadMediaTools() { const promise = Promise.withResolvers(); requests.push(promise); return promise.promise },
    require(id) { assert.ok(Object.hasOwn(imports, id), id); return imports[id] },
  })
  const state = scope.run(() => compiled.exports.default.setup(props, { expose() {} }))
  return { state, props, requests, unmount() { scope.stop(); unmounted.forEach(fn => fn()) } }
}

test('optional Home modules stay behind the authenticated manager; media remains click-loaded and player-free when closed', () => {
  assert.doesNotMatch(publicHome, /HomeOptionalTools|HomeFootprints|home-media-tools|HomeTimeline|fetchPosts/)
  const entry = read('src/components/HomeManagementEntry.vue')
  assert.match(entry, /await import\('@\/components\/HomeManagementPanel\.vue'\)/)
  assert.match(read('src/views/AdminView.vue'), /<HomeManagementEntry v-if="myAuthor !== 'unknown'/)
  const homeCompiled = compileScript(parse(home).descriptor, { id: 'stage9-home' }).content
  assert.match(homeCompiled, /import\('@\/components\/HomeOptionalTools\.vue'\)/)
  assert.doesNotMatch(homeCompiled, /HomeFootprints|home-media-tools|Home(?:MusicStatus|PodcastPlayer|Countdown|WidgetMarket)/)
  assert.match(home, /optionalOpen \? closeOptionalTools\(\) : openOptionalTools\(\)/)
  assert.match(home, /:aria-expanded="optionalOpen"/)
  assert.match(optional, /import\('@\/components\/HomeFootprints\.vue'\)/)
  assert.match(optional, /import\('\@\/lib\/home-media-tools'\)/)
  assert.doesNotMatch(optional, /<audio|new Audio|autoplay|modulepreload|prefetch/)
  assert.deepEqual(compileTemplate({ source: parse(home).descriptor.template.content, filename: 'HomeManagementPanel.vue', id: 'stage9-home' }).errors, [])
  assert.deepEqual(compileTemplate({ source: descriptor.template.content, filename: 'HomeOptionalTools.vue', id: 'stage9-optional' }).errors, [])
})

test('media loader retries explicitly, deduplicates pending work and ignores stale component completion', async () => {
  const h = setup()
  try {
    assert.equal(h.requests.length, 0)
    h.state.toggleHomeTool('music')
    assert.equal(h.requests.length, 1)
    assert.equal(h.state.homeToolLoading.value, true)
    h.requests[0].reject(new Error('offline'))
    await flush()
    assert.equal(h.state.homeToolError.value, true)
    const retry = h.state.loadHomeTool('music')
    assert.equal(h.requests.length, 2)
    h.state.toggleHomeTool('music')
    h.requests[1].resolve({ music: { name: 'stale' } })
    await retry
    await flush()
    assert.equal(h.state.homeToolComponent.value, undefined)
  } finally { h.unmount() }
})

test('profile, inactive state and disposal clear selected tools and discard late imports', async () => {
  for (const transition of ['profile', 'inactive', 'unmount']) {
    const h = setup()
    h.state.toggleHomeTool('podcast')
    if (transition === 'profile') h.props.profileKey = 'lixq'
    if (transition === 'inactive') h.props.active = false
    if (transition === 'unmount') h.unmount()
    assert.equal(h.state.selectedHomeTool.value, undefined)
    h.requests[0].resolve({ podcast: { name: 'late' } })
    await flush()
    assert.equal(h.state.homeToolComponent.value, undefined)
    if (transition !== 'unmount') h.unmount()
  }
})
