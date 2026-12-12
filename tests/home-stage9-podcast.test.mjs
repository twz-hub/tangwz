import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { renderToString } from '@vue/server-renderer'
import { safeMediaUrl } from '../src/lib/home-media.ts'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const source = read('src/components/HomePodcastPlayer.vue')
const descriptor = parse(source).descriptor
const template = compileTemplate({ source: descriptor.template.content, filename: 'HomePodcastPlayer.vue', id: 'home-stage9-podcast' })
const compiled = compileScript(descriptor, { id: 'home-stage9-podcast' }).content
const code = ts.transpileModule(compiled, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

function evaluate(config, { active = true, render = false } = {}) {
  const mounted = [], unmounted = []
  const listeners = new Map()
  const document = {
    hidden: false,
    addEventListener(name, handler) { listeners.set(name, handler) },
    removeEventListener(name, handler) { if (listeners.get(name) === handler) listeners.delete(name) },
  }
  const window = {
    addEventListener(name, handler) { listeners.set(`window:${name}`, handler) },
    removeEventListener(name, handler) { if (listeners.get(`window:${name}`) === handler) listeners.delete(`window:${name}`) },
  }
  const imports = {
    vue: { ...vue, onMounted: handler => mounted.push(handler), onBeforeUnmount: handler => unmounted.push(handler), useId: () => 'podcast-test' },
    '@/composables/useSiteConfig': { useSiteConfig: () => config },
    '@/lib/home-media': { safeMediaUrl },
  }
  const module = { exports: {} }
  const evaluatedCode = render ? ts.transpileModule(compileScript(descriptor, { id: 'podcast-render', inlineTemplate: true }).content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText : code
  vm.runInNewContext(evaluatedCode, {
    module, exports: module.exports, document, window, console,
    require(id) { assert.ok(Object.hasOwn(imports, id), `Unexpected dependency ${id}`); return imports[id] },
  })
  const component = module.exports.default
  if (render) return component
  const scope = vue.effectScope()
  let stopped = false
  const props = vue.reactive({ active })
  const state = scope.run(() => component.setup(props, { expose() {} }))
  mounted.forEach(handler => handler())
  return {
    state, props, document, listeners,
    stop() { if (stopped) return; stopped = true; unmounted.forEach(handler => handler()); scope.stop() },
  }
}

function fakeAudio() {
  const listeners = new Map()
  return {
    listeners,
    paused: true,
    currentTime: 0,
    src: '',
    loads: 0,
    plays: 0,
    pauses: 0,
    removed: [],
    addEventListener(name, handler) { listeners.set(name, handler) },
    removeEventListener(name, handler) { if (listeners.get(name) === handler) listeners.delete(name) },
    hasAttribute(name) { return name === 'src' && Boolean(this.src) },
    removeAttribute(name) { this.removed.push(name); if (name === 'src') this.src = '' },
    load() { this.loads++ },
    pause() { this.pauses++; this.paused = true; listeners.get('pause')?.() },
    play() { this.plays++; this.paused = false; listeners.get('play')?.(); return Promise.resolve() },
    emit(name) { listeners.get(name)?.() },
  }
}

assert.deepEqual(template.errors, [])

test('podcast component stays inert until deliberate selection and limits valid same-origin episodes', () => {
  const h = evaluate({ podcasts: [
    { title: 'one', src: '/audio/one.mp3' },
    { title: 'external', src: 'https://example.test/evil.mp3' },
    { title: '', src: '/audio/missing.mp3' },
    ...Array.from({ length: 20 }, (_, index) => ({ title: `episode ${index}`, src: `/audio/${index}.mp3` })),
  ] })
  const audio = fakeAudio()
  h.state.audio.value = audio
  try {
    assert.equal(h.state.episodes.value.length, 10, 'only the first twelve configured entries are considered; invalid entries are omitted')
    assert.equal(h.state.selectedIndex.value, null)
    assert.equal(audio.loads, 0)
    assert.equal(audio.plays, 0)
    h.state.selectEpisode(0)
    assert.equal(audio.src, '/audio/one.mp3')
    assert.equal(audio.loads, 1)
    assert.equal(audio.plays, 0)
    assert.equal(h.state.selectedIndex.value, 0)
  } finally { h.stop() }
})

test('selecting another episode pauses and releases the old source, while playback is explicit', async () => {
  const h = evaluate({ podcasts: [
    { title: 'one', src: '/one.mp3' },
    { title: 'two', src: '/two.mp3' },
  ] })
  const audio = fakeAudio()
  h.state.audio.value = audio
  try {
    h.state.selectEpisode(0)
    await h.state.playOrPause()
    assert.equal(audio.plays, 1)
    assert.equal(h.state.playing.value, true)
    h.state.selectEpisode(1)
    assert.equal(audio.pauses, 1)
    assert.deepEqual(audio.removed, ['src'])
    assert.equal(audio.src, '/two.mp3')
    assert.equal(audio.loads, 3, 'release load plus deliberate selection load')
    assert.equal(audio.plays, 1, 'switching never autoplayed the new episode')
    assert.equal(h.state.selectedIndex.value, 1)
  } finally { h.stop() }
})

test('audio failures expose retry feedback and stale events cannot revive playback', async () => {
  const h = evaluate({ podcasts: [{ title: 'one', src: '/one.mp3' }] })
  const audio = fakeAudio()
  h.state.audio.value = audio
  try {
    h.state.selectEpisode(0)
    audio.emit('error')
    assert.equal(h.state.failed.value, true)
    assert.match(h.state.notice.value, /失败/)
    const loads = audio.loads
    h.state.retry()
    assert.equal(audio.loads, loads + 2, 'retry releases the failed source then explicitly loads it again')
    assert.equal(h.state.failed.value, false)
    h.state.selectEpisode(0)
    const stalePlay = audio.listeners.get('play')
    const staleError = audio.listeners.get('error')
    h.stop()
    stalePlay()
    staleError()
    assert.equal(h.state.playing.value, false)
  } finally { h.stop() }
  await Promise.resolve()
})

test('inactive, hidden, and unmounted states pause and release without storage, tracking, or network APIs', () => {
  const h = evaluate({ podcasts: [{ title: 'one', src: '/one.mp3' }] })
  const audio = fakeAudio()
  h.state.audio.value = audio
  h.state.selectEpisode(0)
  h.state.playOrPause()
  h.props.active = false
  assert.equal(audio.pauses > 0, true)
  assert.equal(audio.src, '')
  assert.equal(h.state.selectedIndex.value, null)
  h.props.active = true
  h.state.audio.value = audio
  h.state.selectEpisode(0)
  h.document.hidden = true
  h.listeners.get('visibilitychange')()
  assert.equal(audio.src, '')
  assert.equal(h.state.selectedIndex.value, null)
  h.stop()
  assert.equal(h.listeners.has('window:pagehide'), false)
  assert.doesNotMatch(source, /fetch\(|localStorage|sessionStorage|XMLHttpRequest|autoplay|rss/i)
  assert.match(source, /preload="none"/)
  assert.match(source, /@media print/)
})

test('empty configuration is honest and initial rendering has no media source; descriptions are escaped', async () => {
  for (const config of [{}, { podcasts: 'invalid' }, { podcasts: [null, { title: 'external', src: '//other.test/a.mp3' }] }]) {
    const html = await renderToString(vue.createSSRApp(evaluate(config, { render: true })))
    assert.match(html, /还没有配置可播放的播客集数/)
    assert.match(html, /role="status"/)
    assert.doesNotMatch(html, /src=|autoplay/)
  }
  const html = await renderToString(vue.createSSRApp(evaluate({ podcasts: [{ title: '<title>', src: '/one.mp3', description: '<b>plain description</b>' }] }, { render: true })))
  assert.match(html, /aria-label="播客集数"/)
  assert.match(html, /aria-pressed="false"/)
  assert.match(html, /&lt;title&gt;/)
  assert.match(html, /&lt;b&gt;plain description&lt;\/b&gt;/)
  assert.doesNotMatch(html, /src=/)
  assert.match(source, /min-height:\s*44px/)
})

test('pagehide and profile changes release the source without restarting it', () => {
  const h = evaluate({ podcasts: [{ title: 'one', src: '/one.mp3' }] })
  const audio = fakeAudio()
  h.state.audio.value = audio
  try {
    h.state.selectEpisode(0)
    h.listeners.get('window:pagehide')()
    assert.equal(audio.src, '')
    assert.equal(h.state.selectedIndex.value, null)
    h.state.selectEpisode(0)
    audio.currentTime = 35
    h.props.profileKey = 'lixq'
    assert.equal(audio.src, '')
    assert.equal(audio.currentTime, 0)
    assert.equal(audio.plays, 0)
  } finally { h.stop() }
  assert.equal(audio.listeners.size, 0)
  assert.equal(h.listeners.size, 0)
})

test('play rejection reports feedback and late rejection cannot overwrite a replacement episode', async () => {
  const h = evaluate({ podcasts: [{ title: 'one', src: '/one.mp3' }, { title: 'two', src: '/two.mp3' }] })
  const audio = fakeAudio()
  h.state.audio.value = audio
  try {
    h.state.selectEpisode(0)
    audio.play = () => Promise.reject(new Error('blocked'))
    await h.state.playOrPause()
    assert.match(h.state.notice.value, /再次点击播放/)
    assert.equal(h.state.failed.value, false)
    let reject
    audio.play = () => new Promise((_, no) => { reject = no })
    const pending = h.state.playOrPause()
    h.state.selectEpisode(1)
    reject(new Error('stale rejection'))
    await pending
    assert.match(h.state.notice.value, /two/)
    assert.equal(h.state.failed.value, false)
    audio.emit('ended')
    assert.match(h.state.notice.value, /不会自动播放下一集/)
  } finally { h.stop() }
})
