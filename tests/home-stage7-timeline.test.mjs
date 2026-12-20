import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const source = readFileSync(new URL('../src/components/HomeTimeline.vue', import.meta.url), 'utf8')
import { buildHomeActivityWall } from '../src/lib/home-activity-wall.ts'
const homeSource = readFileSync(new URL('../src/components/HomeManagementPanel.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
const script = compileScript(descriptor, { id: 'home-stage7-timeline' }).content
const code = ts.transpileModule(script.replaceAll('import.meta.env.VITE_API_BASE', 'undefined'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const flush = () => new Promise(resolve => setImmediate(resolve))

function mount({ active = true, profileKey = 'tangwz', posts = [], attempt = 0 } = {}) {
  const scope = vue.effectScope()
  const unmounted = []
  const props = vue.reactive({ profileKey, active, posts, postsStatus: 'ready', attempt })
  const calls = [], events = []
  const imports = {
    vue: { ...vue, onUnmounted: fn => unmounted.push(fn) },
    '@/components/HomeActivityWall.vue': { default: { name: 'Wall' } },
    '@/utils': { fetchJson: (_url, _timeout, options) => {
      const pending = Promise.withResolvers()
      calls.push({ signal: options.signal, ...pending })
      return pending.promise
    } },
  }
  const module = { exports: {} }
  vm.runInNewContext(code, {
    module, exports: module.exports, AbortController,
    require(id) {
      assert.ok(Object.hasOwn(imports, id), `Unexpected import: ${id}`)
      return imports[id]
    },
  })
  const component = module.exports.default
  const state = scope.run(() => component.setup(props, { expose() {}, emit: (...event) => events.push(event) }))
  return {
    state, props, calls, events,
    unmount() { scope.stop(); unmounted.forEach(fn => fn()) },
  }
}

const moment = (id, content = `moment ${id}`, extra = {}) => ({
  id, author: 'tangwz', content, images: ['data:image/jpeg;base64,should-not-be-kept'],
  created_at: 1797033600000 - id, ...extra,
})
const post = (slug, created_at) => ({
  slug, author: 'lixq', title: slug, summary: 'summary', tags: '', content_md: '', status: 'published', created_at, updated_at: created_at,
})

test('explicit loading requests one bounded public page, drops images, truncates text, and merges by time', async () => {
  const h = mount({ posts: [post('article', 1797033600010)] })
  try {
    assert.equal(h.calls.length, 0)
    const loading = h.state.loadPublicUpdates()
    assert.equal(h.calls.length, 1)
    assert.equal(h.calls[0].signal.aborted, false)
    assert.match(h.state.status.value, /^loading$/)
    h.calls[0].resolve({ moments: [moment(2, 'x'.repeat(300)), moment(1), moment(3)] })
    await loading
    await flush()
    assert.equal(h.state.status.value, 'ready')
    assert.deepEqual(h.events, [['settled', true]])
    assert.equal(h.state.moments.value.length, 2)
    assert.equal(h.state.moments.value[0].images, undefined)
    assert.equal(Array.from(h.state.moments.value[0].content).length, 281)
    assert.deepEqual(buildHomeActivityWall([post('article', 1797033600010)], h.state.moments.value).map(item => item.key), ['post:article', 'moment:1', 'moment:2'])
    assert.equal(h.calls.length, 1, 'a successful page is finite and is not fetched again')
  } finally { h.unmount() }
})

test('malformed public records fail closed without inventing a timeline item', async () => {
  const h = mount()
  try {
    const loading = h.state.loadPublicUpdates()
    h.calls[0].resolve({ moments: [moment(1, 'ok', { id: 0 })] })
    await loading
    await flush()
    assert.equal(h.state.status.value, 'error')
    assert.deepEqual(h.events, [['settled', false]])
    assert.equal(h.state.moments.value.length, 0)
    assert.deepEqual(buildHomeActivityWall([], h.state.moments.value), [])
  } finally { h.unmount() }
})

test('profile changes and disposal abort active work and discard transports that ignore cancellation', async () => {
  const h = mount()
  const firstLoading = h.state.loadPublicUpdates()
  const first = h.calls[0]
  h.props.profileKey = 'lixq'
  assert.equal(first.signal.aborted, true)
  assert.equal(h.state.status.value, 'idle')
  first.resolve({ moments: [moment(1, 'stale')] })
  await firstLoading
  await flush()
  assert.equal(h.state.moments.value.length, 0)

  const secondLoading = h.state.loadPublicUpdates()
  const second = h.calls[1]
  h.props.active = false
  assert.equal(second.signal.aborted, true)
  second.resolve({ moments: [moment(2, 'late')] })
  await secondLoading
  await flush()
  assert.equal(h.state.moments.value.length, 0)

  h.props.active = true
  const thirdLoading = h.state.loadPublicUpdates()
  const third = h.calls[2]
  h.unmount()
  assert.equal(third.signal.aborted, true)
  third.resolve({ moments: [moment(3, 'disposed')] })
  await thirdLoading
  await flush()
  assert.equal(h.state.moments.value.length, 0)
})

test('management timeline stays public, image-free in the template, and advertises its finite payload limitation', () => {
  assert.match(source, /\/api\/couple\/moments\?limit=\$\{MOMENT_LIMIT\}/)
  assert.match(source, /credentials: 'omit'/)
  assert.match(homeSource, /不展示动态照片，但接口仍传输图片数据/)
  assert.doesNotMatch(source, /<img|new Image|preload|localStorage|Authorization/)
  assert.doesNotMatch(readFileSync(new URL('../src/views/HomeView.vue', import.meta.url), 'utf8'), /HomeTimeline|HomeOptionalTools|fetchPosts|最近的片段/)
  assert.match(homeSource, /min-height: 44px/)
  assert.match(homeSource, /overflow-wrap: anywhere/)
  assert.match(homeSource, /import\('@\/components\/HomeTimeline\.vue'\)/)
  assert.doesNotMatch(readFileSync(new URL('../src/views/HomeView.vue', import.meta.url), 'utf8'), /HomeTimeline|fetchPosts|最近的片段/)
})
