import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as gardenTime from '../src/nest/garden-time.ts'

const source = readFileSync(new URL('../src/components/Backdrop.vue', import.meta.url), 'utf8')
const { content } = compileScript(parse(source).descriptor, { id: 'backdrop-test' })
const { outputText } = ts.transpileModule(content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
const config = { bgPosterDay: 'day.webp', bgPoster: 'night.webp', bgVideoDay: 'day.mp4', bgVideo: 'night.mp4' }
const flush = () => new Promise(resolve => setImmediate(resolve))

function mount({ reduced = false, hidden = false, onPlay, routeName = 'home' } = {}) {
  let now = new Date(2026, 5, 10, 18, 58).valueOf(), nextId = 0, mountHook, unmountHook
  const timers = new Map(), frames = new Map(), idles = new Map()
  const eventState = data => Object.assign(new EventTarget(), data)
  const document = eventState({ hidden }), motion = eventState({ matches: reduced }), connection = eventState({ saveData: false })
  const route = vue.reactive({ name: routeName })
  const window = {
    matchMedia: () => motion,
    setTimeout(callback, delay) { timers.set(++nextId, { callback, at: now + delay }); return nextId },
    clearTimeout: id => timers.delete(id),
    requestAnimationFrame(fn) { frames.set(++nextId, fn); return nextId },
    cancelAnimationFrame: id => frames.delete(id),
    requestIdleCallback(fn) { idles.set(++nextId, fn); return nextId },
    cancelIdleCallback: id => idles.delete(id),
  }
  const imports = {
    vue: { ...vue, onMounted: fn => { mountHook = fn }, onUnmounted: fn => { unmountHook = fn } },
    'vue-router': { useRoute: () => route }, '@/config': { backgroundConfig: config }, '@/nest/garden-time': gardenTime,
  }
  const module = { exports: {} }
  vm.runInNewContext(outputText, { module, exports: module.exports, require: id => imports[id], window, document,
    navigator: { connection }, Date: class extends Date { constructor() { super(now) } } })
  const state = module.exports.default.setup({}, { expose() {} })
  const plays = [], resets = []
  const video = slot => vue.markRaw({
    isConnected: true, paused: true, muted: false,
    async play() {
      const source = state.slotSrcs.value[slot]
      plays.push(source)
      if (onPlay) await onPlay(source, plays.length)
      this.paused = false
    },
    pause() { this.paused = true },
    load() { resets.push(slot) },
  })
  state.videoA.value = video(0); state.videoB.value = video(1)
  mountHook()
  return {
    state, plays, resets, timers, frames, idles, route,
    async ready() {
      for (const queue of [frames, idles]) for (const [id, fn] of queue) { queue.delete(id); fn() }
      await flush()
    },
    async advance(ms) {
      const target = now + ms
      for (;;) {
        const first = [...timers].sort((a,b) => a[1].at - b[1].at)[0]
        if (!first || first[1].at > target) break
        timers.delete(first[0]); now = first[1].at; first[1].callback()
        await flush()
      }
      now = target
    },
    visible(value) { document.hidden = !value; document.dispatchEvent(new Event('visibilitychange')) },
    gesture(type, key = 'Enter', trusted = true) {
      const event = new Event(type)
      Object.defineProperties(event, { key: { value: key }, isTrusted: { value: trusted } })
      document.dispatchEvent(event)
    },
    restrict(value, kind) {
      const target = kind === 'saveData' ? connection : motion
      target[kind === 'saveData' ? 'saveData' : 'matches'] = value
      target.dispatchEvent(new Event('change'))
    },
    unmount: () => unmountHook(),
  }
}

test('ordinary routes darken the bright night wallpaper while Nest retains its original background', async () => {
  const { descriptor } = parse(source)
  const root = descriptor.template.content
  assert.match(root, /'is-readable': readable/)
  const style = descriptor.styles.find(item => item.scoped)?.content ?? ''
  assert.match(style, /\.backdrop\.is-readable:not\(\.is-day\)::after/)
  assert.match(style, /background:\s*rgb\(5 8 20 \/ \.36\)/)
  assert.match(style, /\.backdrop\s*\{[^}]*z-index:\s*0/s)
  const regular = mount({ routeName: 'blog' })
  try {
    assert.equal(regular.state.readable.value, true)
    for (const name of ['home', 'love', 'about', 'guestbook']) {
      regular.route.name = name
      assert.equal(regular.state.readable.value, true, `${name} keeps night contrast`)
    }
    regular.route.name = 'nest'
    assert.equal(regular.state.readable.value, false)
    regular.route.name = 'blog'
    assert.equal(regular.state.readable.value, true, 'SPA return restores contrast')
    await regular.advance(120_000)
    assert.equal(regular.state.phase.value, 'night')
  } finally { regular.unmount() }
})

test('wallpaper starts at its poster; passing a minute does not restart playback; the dusk crossfade retains both films and posters', async () => {
  const p = mount()
  assert.equal(p.state.poster(0), 'day.webp')
  assert.equal(p.state.poster(1), undefined)
  assert.deepEqual([...p.state.slotSrcs.value], [undefined, undefined])
  await p.ready(); await p.advance(60_000)
  assert.deepEqual(p.plays, ['day.mp4'])
  await p.advance(60_000)
  assert.deepEqual(p.plays, ['day.mp4', 'night.mp4'])
  assert.deepEqual([p.state.poster(0), p.state.poster(1)], ['day.webp', 'night.webp'])
  assert.equal(p.state.layerClass(0)['day-film'], true)
  assert.equal(p.state.layerClass(1)['day-film'], false)
  assert.equal(p.state.layerClass(1)['is-fading'], true)
  await p.advance(1500)
  assert.deepEqual([...p.state.slotSrcs.value], [undefined, 'night.mp4'])
  assert.deepEqual(p.resets, [0])
  assert.equal(p.state.layerClass(1)['is-idle'], false)
  p.unmount(); assert.equal(p.timers.size, 0)
})

for (const preference of ['reduced-motion', 'saveData']) {
  test(`${preference} after playback returns to posters; dusk assigns no MP4 until explicitly re-enabled`, async () => {
    const p = mount(); await p.ready()
    p.restrict(true, preference); await p.ready()
    assert.deepEqual(p.resets, [0])
    await p.advance(120_000); await p.ready()
    assert.equal(p.state.poster(p.state.frontSlot.value), 'night.webp')
    assert.deepEqual([...p.state.slotSrcs.value], [undefined, undefined])
    assert.deepEqual(p.plays, ['day.mp4'])
    p.restrict(false, preference); await p.ready()
    assert.deepEqual(p.plays, ['day.mp4', 'night.mp4'])
    p.unmount()
  })
}

test('hidden tabs cancel startup and all clocks, wake on the correct poster and never queue video after unmount', async () => {
  const p = mount()
  p.visible(false)
  assert.equal(p.timers.size + p.frames.size + p.idles.size, 0)
  await p.advance(120_000); await p.ready()
  assert.deepEqual(p.plays, [])
  p.visible(true); assert.equal(p.state.poster(0), 'night.webp')
  await p.ready(); assert.deepEqual(p.plays, ['night.mp4'])
  p.visible(false); p.visible(true); p.unmount(); await p.ready()
  assert.deepEqual(p.plays, ['night.mp4']); assert.equal(p.timers.size, 0)
})

test('a rejected wallpaper play recovers on a trusted click or key and retries at most once', async () => {
  for (const [type, failAgain] of [['click', false], ['keydown', true]]) {
    const p = mount({ onPlay(_source, count) { if (count === 1 || failAgain) throw Error('autoplay denied') } })
    await p.ready()
    await p.advance(60_000)
    p.gesture('click', '', false); p.gesture('keydown', 'Escape')
    assert.equal(p.plays.length, 1)
    p.gesture(type); await flush()
    p.gesture('keydown'); p.gesture('click'); await flush()
    assert.deepEqual(p.plays, ['day.mp4', 'day.mp4'])
    assert.equal(p.state.videoA.value.paused, failAgain)
    p.unmount()
  }
})

test('modifier-only keys leave the wallpaper retry available for an activating gesture', async () => {
  const p = mount({ onPlay(_source, count) { if (count === 1) throw Error('autoplay denied') } })
  await p.ready()
  for (const key of ['Shift', 'Control', 'Alt', 'Meta', 'AltGraph']) p.gesture('keydown', key)
  await flush()
  assert.equal(p.plays.length, 1)
  p.gesture('keydown', 'Enter'); await flush()
  assert.deepEqual(p.plays, ['day.mp4', 'day.mp4'])
  assert.equal(p.state.videoA.value.paused, false)
  p.unmount()
})

test('restrictions, hiding, and unmount discard a pending gesture retry', async () => {
  for (const stop of [p => p.visible(false), p => p.restrict(true, 'reduced-motion'),
    p => p.restrict(true, 'saveData'), p => p.unmount()]) {
    const p = mount({ onPlay() { throw Error('playback denied') } })
    await p.ready()
    stop(p); p.gesture('click'); await flush()
    assert.equal(p.plays.length, 1)
  }
})

test('late rejection from yesterday’s slot does not replace the new source’s gesture retry', async () => {
  let rejectDay
  const p = mount({ onPlay(source, count) {
    if (source === 'day.mp4') return new Promise((_resolve, reject) => { rejectDay = reject })
    if (count === 2) throw Error('autoplay denied')
  } })
  await p.ready()
  await p.advance(120_000 + 1500)
  rejectDay(Error('old source replaced')); await flush()
  p.gesture('click'); await flush()
  assert.deepEqual(p.plays, ['day.mp4', 'night.mp4', 'night.mp4'])
  assert.equal(p.state.videoB.value.paused, false)
  p.unmount()
})
