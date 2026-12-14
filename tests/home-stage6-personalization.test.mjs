import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const source = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')
const homeSource = source('src/views/HomeView.vue')
const greetingSource = source('src/components/HomeGreeting.vue')
const compile = text => ts.transpileModule(compileScript(parse(text).descriptor, { id: 'home-stage6' }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const homeCode = compile(homeSource)
const greetingCode = compile(greetingSource)
const flush = () => new Promise(resolve => setImmediate(resolve))

function evaluate(code, imports, globals = {}) {
  const module = { exports: {} }
  vm.runInNewContext(code, {
    module, exports: module.exports, AbortController, ...globals,
    fetch() { assert.fail('Personalization must not make a network request') },
    get localStorage() { assert.fail('Personalization must not read visit history or persist preferences') },
    require(id) {
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Unexpected import: ${id}`)
      return imports[id]
    },
  })
  return module.exports.default
}

function greetingHarness({ hour = 10, minute = 59, second = 58, millisecond = 500, hidden = false } = {}) {
  let now = new Date(2026, 11, 12, hour, minute, second, millisecond).getTime()
  const mounted = [], unmounted = [], timers = new Map(), listeners = new Set()
  const scope = vue.effectScope()
  let timerId = 0
  const document = {
    hidden,
    addEventListener(type, fn) { assert.equal(type, 'visibilitychange'); listeners.add(fn) },
    removeEventListener(type, fn) { assert.equal(type, 'visibilitychange'); listeners.delete(fn) },
  }
  const window = {
    setTimeout(fn, delay) { timers.set(++timerId, { fn, delay }); return timerId },
    clearTimeout(id) { timers.delete(id) },
    get localStorage() { assert.fail('Greeting must not use storage') },
  }
  class LocalDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])) }
  }
  const component = evaluate(greetingCode, {
    vue: { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) },
  }, { window, document, Date: LocalDate })
  const state = scope.run(() => component.setup({}, { expose() {} }))
  mounted.forEach(fn => fn())
  return {
    state, timers, listeners,
    setTime(hour, minute = 0, second = 0, millisecond = 0) {
      now = new Date(2026, 11, 12, hour, minute, second, millisecond).getTime()
    },
    visible(value) { document.hidden = !value; for (const fn of listeners) fn() },
    tick() {
      assert.equal(timers.size, 1)
      const [id, timer] = [...timers][0]
      timers.delete(id)
      timer.fn()
      return timer.fn
    },
    unmount() { scope.stop(); unmounted.forEach(fn => fn()) },
  }
}

function homeHarness({ minimalMode = false } = {}) {
  const unmounted = [], calls = []
  const route = vue.reactive({ meta: { profile: 'tangwz' } })
  const minimal = vue.ref(minimalMode)
  const scope = vue.effectScope()
  const component = evaluate(homeCode, {
    vue: { ...vue, onUnmounted: fn => unmounted.push(fn) },
    'vue-router': { useRoute: () => route },
    '@/composables/useSiteConfig': { resolveProfile: key => ({ name: `Configured ${key}` }) },
    '@/composables/useMinimal': { useMinimal: () => ({ minimal, toggle() { minimal.value = !minimal.value } }) },
    '@/lib/home-appearance': {},
    '@/lib/home-widget-market': { loadHomeWidgetPreferences: () => ['music', 'podcast', 'countdown'] },
    '@/lib/api': { fetchPosts(limit, offset, signal) {
      const pending = Promise.withResolvers()
      calls.push({ limit, offset, signal, ...pending })
      return pending.promise
    } },
  })
  const state = scope.run(() => component.setup({}, { expose() {} }))
  return { state, calls, route, minimal,
    unmount() { scope.stop(); unmounted.forEach(fn => fn()) },
  }
}
const post = (slug, author = 'tangwz') => ({ slug, author, title: slug, summary: '', tags: '', created_at: 1, updated_at: 1 })
const slugs = posts => Array.from(posts, post => post.slug)

test('greetings follow every local-hour period boundary without claiming personal knowledge', () => {
  const periods = [
    [0, '夜深了'], [4, '夜深了'], [5, '早上好'], [10, '早上好'],
    [11, '中午好'], [13, '中午好'], [14, '下午好'], [17, '下午好'],
    [18, '晚上好'], [23, '晚上好'],
  ]
  for (const [hour, expected] of periods) {
    const h = greetingHarness({ hour })
    assert.equal(h.state.greeting.value, `${expected}，欢迎来坐坐。`)
    assert.equal(h.timers.size, 1)
    h.unmount()
    assert.equal(h.timers.size, 0)
    assert.equal(h.listeners.size, 0)
  }
})

test('greeting wakes on the exact next local hour and always keeps only one timer', () => {
  const h = greetingHarness()
  try {
    assert.equal(h.state.greeting.value, '早上好，欢迎来坐坐。')
    assert.equal([...h.timers.values()][0].delay, 1500)
    h.setTime(11)
    h.tick()
    assert.equal(h.state.greeting.value, '中午好，欢迎来坐坐。')
    assert.equal(h.timers.size, 1)
    assert.equal([...h.timers.values()][0].delay, 3_600_000)
    h.setTime(14)
    h.tick()
    assert.equal(h.state.greeting.value, '下午好，欢迎来坐坐。')
    assert.equal(h.timers.size, 1)
    h.setTime(0)
    h.tick()
    assert.equal(h.state.greeting.value, '夜深了，欢迎来坐坐。')
  } finally { h.unmount() }
})

test('hidden tabs stop greeting timers; visibility rereads local clock and unmount releases listener and timer', () => {
  const h = greetingHarness({ hour: 4, hidden: true })
  assert.equal(h.timers.size, 0)
  h.setTime(18, 15)
  h.visible(true)
  assert.equal(h.state.greeting.value, '晚上好，欢迎来坐坐。')
  assert.equal([...h.timers.values()][0].delay, 45 * 60_000)
  h.visible(true)
  assert.equal(h.timers.size, 1, 'duplicate visible events replace rather than accumulate timers')
  const queued = [...h.timers.values()][0].fn
  h.visible(false)
  assert.equal(h.timers.size, 0)
  h.setTime(5)
  h.visible(true)
  assert.equal(h.state.greeting.value, '早上好，欢迎来坐坐。')
  h.unmount()
  assert.equal(h.timers.size, 0)
  assert.equal(h.listeners.size, 0)
  queued()
  assert.equal(h.timers.size, 0, 'an already queued callback must not restart after disposal')
})

test('sorting defaults to API latest order and only stable-partitions the fetched three without mutation or more requests', async () => {
  const h = homeHarness()
  try {
    assert.equal(h.state.recommendationSort.value, 'latest')
    assert.deepEqual(h.calls.map(({ limit, offset }) => [limit, offset]), [[3, 0]])
    const posts = [post('other-new', 'lixq'), post('own'), post('other-old', 'legacy'), post('extra')]
    h.calls[0].resolve({ posts, hasMore: true })
    await flush()
    assert.deepEqual(slugs(h.state.recommendedPosts.value), ['other-new', 'own', 'other-old'])
    h.state.recommendationSort.value = 'profile'
    assert.deepEqual(slugs(h.state.recommendedPosts.value), ['own', 'other-new', 'other-old'])
    assert.deepEqual(slugs(h.state.latestPosts.value), ['other-new', 'own', 'other-old'])
    assert.deepEqual(slugs(posts), ['other-new', 'own', 'other-old', 'extra'])
    assert.equal(h.state.articleAuthor('lixq'), 'Configured lixq')
    assert.equal(h.state.articleAuthor('legacy'), '博客作者')
    h.state.recommendationSort.value = 'latest'
    assert.deepEqual(slugs(h.state.recommendedPosts.value), ['other-new', 'own', 'other-old'])
    h.state.recommendationSort.value = 'profile'
    h.state.latestPosts.value = [post('own-new'), post('other', 'lixq'), post('own-old')]
    assert.deepEqual(slugs(h.state.recommendedPosts.value), ['own-new', 'own-old', 'other'])
    h.state.latestPosts.value = [post('other-new', 'lixq'), post('legacy', 'unknown')]
    assert.deepEqual(slugs(h.state.recommendedPosts.value), ['other-new', 'legacy'])
    assert.equal(h.calls.length, 1)
  } finally { h.unmount() }
})

test('current-profile ranking follows switched config identity and stale summary responses remain discarded', async () => {
  const h = homeHarness()
  try {
    h.state.recommendationSort.value = 'profile'
    h.route.meta.profile = 'lixq'
    await flush()
    assert.equal(h.calls[0].signal.aborted, true)
    h.calls[1].resolve({ posts: [post('tangwz'), post('lixq-new', 'lixq'), post('lixq-old', 'lixq')], hasMore: false })
    await flush()
    h.calls[0].resolve({ posts: [post('late')], hasMore: true })
    await flush()
    assert.deepEqual(slugs(h.state.recommendedPosts.value), ['lixq-new', 'lixq-old', 'tangwz'])
    assert.equal(h.state.latestStatus.value, 'ready')
    assert.equal(h.calls.length, 2)
  } finally { h.unmount() }
})

test('sort selection does not defeat minimal-mode skips, cancellation, errors, or disposal; a fresh mount defaults latest', async () => {
  const h = homeHarness({ minimalMode: true })
  h.state.recommendationSort.value = 'profile'
  h.route.meta.profile = 'lixq'
  await flush()
  assert.equal(h.calls.length, 0)
  h.minimal.value = false
  await flush()
  assert.equal(h.calls.length, 1)
  h.minimal.value = true
  assert.equal(h.calls[0].signal.aborted, true)
  h.calls[0].resolve({ posts: [post('hidden')], hasMore: false })
  await flush()
  assert.deepEqual(slugs(h.state.recommendedPosts.value), [])
  h.minimal.value = false
  await flush()
  h.calls[1].reject(new Error('offline'))
  await flush()
  assert.equal(h.state.latestStatus.value, 'error')
  assert.deepEqual(slugs(h.state.recommendedPosts.value), [])
  h.route.meta.profile = 'tangwz'
  await flush()
  h.unmount()
  assert.equal(h.calls[2].signal.aborted, true)
  h.calls[2].resolve({ posts: [post('disposed')], hasMore: false })
  await flush()
  assert.deepEqual(slugs(h.state.recommendedPosts.value), [])
  const fresh = homeHarness({ minimalMode: true })
  assert.equal(fresh.state.recommendationSort.value, 'latest')
  fresh.unmount()
})

test('secondary greeting and native sort control compile with honest bounded scope, labels and no identity entrance gate', () => {
  for (const text of [homeSource, greetingSource]) {
    const { descriptor, errors } = parse(text)
    assert.deepEqual(errors, [])
    assert.deepEqual(compileTemplate({ source: descriptor.template.content, filename: 'home-stage6.vue', id: 'home-stage6' }).errors, [])
  }
  assert.match(homeSource, /<HomeGreeting \/>\s*<HeroCard \/>/)
  assert.match(homeSource, /<label class="latest-sort">\s*<span>文章排序<\/span>\s*<select v-model="recommendationSort" aria-describedby="home-latest-scope">/)
  assert.match(homeSource, /<option value="latest">最新发布<\/option>/)
  assert.match(homeSource, /<option value="profile">当前主页作者优先<\/option>/)
  assert.match(homeSource, /id="home-latest-scope"[^>]*>仅排列本次读取的最新公开文章（最多 3 篇），不筛选或补取。/)
  assert.match(homeSource, /v-for="\(post, index\) in recommendedPosts"/)
  assert.match(homeSource, /\.latest-sort select:focus-visible,[\s\S]*outline: 2px solid/)
  assert.match(greetingSource, /title="问候按访客设备的本地时间显示"/)
  assert.doesNotMatch(greetingSource, /aria-live|role="status"|animation:|opacity:|Hello World|欢迎回来/)
})
