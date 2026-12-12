import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import { createNestAudioController } from '../src/nest/nest-audio.ts'

class FakeParam {
  constructor() { this.value = 0 }
  setValueAtTime(value) { this.value = value }
  exponentialRampToValueAtTime(value) { this.value = value }
  linearRampToValueAtTime(value) { this.value = value }
}
class FakeNode {
  constructor() { this.connections = []; this.disconnected = false }
  connect(node) { this.connections.push(node); return node }
  disconnect() { this.disconnected = true }
}
class FakeSource extends FakeNode {
  constructor(context) { super(); this.context = context; this.onended = null; this.started = 0; this.stopped = 0; this.frequency = new FakeParam(); this.gain = new FakeParam() }
  start() { this.started++ }
  stop() { this.stopped++ }
}
class FakeOscillator extends FakeSource { constructor(context) { super(context); this.type = 'sine' } }
class FakeGain extends FakeNode { constructor() { super(); this.gain = new FakeParam() } }
class FakeFilter extends FakeNode { constructor() { super(); this.frequency = new FakeParam(); this.type = 'lowpass' } }
class FakeContext {
  constructor(resume = async () => {}) { this.state = 'suspended'; this.currentTime = 0; this.destination = new FakeNode(); this.closed = false; this.resumeCalls = 0; this.closeCalls = 0; this.resumeImpl = resume }
  sources = []
  createOscillator() { return this.trackSource(new FakeOscillator(this)) }
  createBufferSource() { return this.trackSource(new FakeSource(this)) }
  createBuffer(channels, frames, rate) {
    assert.equal(channels, 1); assert.equal(rate, 16_000)
    const samples = new Float32Array(frames)
    return { getChannelData: () => samples }
  }
  trackSource(source) { this.sources.push(source); return source }
  createGain() { return new FakeGain() }
  createBiquadFilter() { return new FakeFilter() }
  async resume() { this.resumeCalls++; await this.resumeImpl(); this.state = 'running' }
  async suspend() { this.state = 'suspended' }
  async close() { this.closed = true; this.closeCalls++ }
}

function controllerWith(context, extra = {}) {
  return createNestAudioController({ createContext: () => context, supported: () => true, now: () => extra.now ?? 1000 })
}

test('starts silent and needs an explicit trusted gesture', async () => {
  const context = new FakeContext()
  const audio = controllerWith(context)
  assert.deepEqual(audio.getState(), { enabled: false, ambientEnabled: false, environment: 'room', status: 'silent' })
  assert.equal(await audio.enableFromGesture({ isTrusted: false }), false)
  assert.equal(context.resumeCalls, 0)
  assert.equal(await audio.enableFromGesture({ isTrusted: true }), true)
  assert.equal(audio.getState().status, 'running')
  audio.dispose()
})

test('unsupported browsers fail truthfully without constructing a context', async () => {
  let constructed = false
  const audio = createNestAudioController({ supported: () => false, createContext: () => { constructed = true; throw new Error('must not construct') } })
  assert.equal(await audio.enableFromGesture({ isTrusted: true }), false)
  assert.equal(audio.getState().status, 'unsupported')
  assert.equal(constructed, false)
  audio.dispose()
})

test('cat voices have a cooldown and bounded concurrency', () => {
  let time = 1000
  const context = new FakeContext()
  const audio = createNestAudioController({ createContext: () => context, supported: () => true, now: () => time })
  return audio.enableFromGesture({ isTrusted: true }).then(() => {
    assert.equal(audio.playCat('meow'), true)
    assert.equal(audio.playCat('toy'), false)
    time += 501
    assert.equal(audio.playCat('toy'), true)
    time += 501
    assert.equal(audio.playCat('meow'), false, 'two active voices are the hard limit')
    audio.dispose()
  })
})

test('environment voice is optional and never starts before its toggle', async () => {
  const context = new FakeContext()
  const audio = controllerWith(context)
  await audio.enableFromGesture({ isTrusted: true })
  assert.equal(audio.getState().ambientEnabled, false)
  audio.setEnvironment('fire')
  assert.equal(context.sources.length, 0)
  audio.setAmbientEnabled(true)
  assert.equal(audio.getState().ambientEnabled, true)
  const first = context.sources[0]
  assert.equal(first.started, 1)
  assert.equal(first.loop, true)
  const samples = first.buffer.getChannelData(0)
  assert.equal(samples.length, 48000)
  assert.equal(Math.abs(samples[0]) + Math.abs(samples.at(-1)), 0)
  assert.ok(samples.some(value => Math.abs(value) > 0.1))
  audio.setEnvironment('wind')
  assert.equal(first.stopped, 1)
  assert.equal(first.disconnected, true)
  const wind = context.sources[1]
  assert.notDeepEqual(wind.buffer.getChannelData(0), samples)
  audio.setAmbientEnabled(false)
  assert.equal(wind.stopped, 1)
  assert.equal(audio.getState().ambientEnabled, false)
  audio.dispose()
})

test('hiding stops voices, requires a new trusted resume, and does not resurrect ambient sound', async () => {
  const context = new FakeContext()
  const replacement = new FakeContext()
  const contexts = [context, replacement]
  const audio = createNestAudioController({ createContext: () => contexts.shift() })
  await audio.enableFromGesture({ isTrusted: true })
  audio.setAmbientEnabled(true)
  assert.equal(audio.playCat(), true)
  audio.setVisible(false)
  assert.equal(context.closed, true)
  assert.ok(context.sources.every(source => source.stopped && source.disconnected))
  assert.equal(audio.playCat(), false)
  assert.equal(audio.getState().status, 'paused')
  audio.setPaused(true)
  audio.setVisible(true)
  assert.equal(audio.getState().status, 'paused')
  audio.setPaused(false)
  assert.equal(audio.getState().status, 'needs-gesture')
  assert.equal(audio.playCat(), false)
  assert.equal(await audio.enableFromGesture({ isTrusted: false }), false)
  assert.equal(replacement.resumeCalls, 0)
  assert.equal(await audio.enableFromGesture({ isTrusted: true }), true)
  assert.equal(audio.getState().status, 'running')
  assert.equal(replacement.sources.length, 1)
  audio.dispose()
})

test('disable and dispose invalidate an in-flight resume', async () => {
  let resolveResume
  const resume = new Promise(resolve => { resolveResume = resolve })
  const context = new FakeContext(() => resume)
  const audio = controllerWith(context)
  const pending = audio.enableFromGesture({ isTrusted: true })
  audio.disable()
  resolveResume()
  assert.equal(await pending, false)
  assert.equal(context.closed, true)
  assert.equal(audio.getState().status, 'silent')

  let resolveSecond
  const second = new Promise(resolve => { resolveSecond = resolve })
  const context2 = new FakeContext(() => second)
  const audio2 = controllerWith(context2)
  const pending2 = audio2.enableFromGesture({ isTrusted: true })
  audio2.dispose()
  resolveSecond()
  assert.equal(await pending2, false)
  assert.equal(context2.closed, true)
  assert.equal(audio2.getState().status, 'disposed')
})

test('a pending resume cannot revive a hidden or modal-paused controller', async () => {
  for (const block of [audio => audio.setVisible(false), audio => audio.setPaused(true)]) {
    let release
    const context = new FakeContext(() => new Promise(resolve => { release = resolve }))
    const audio = controllerWith(context)
    const pending = audio.enableFromGesture({ isTrusted: true })
    audio.setAmbientEnabled(true)
    block(audio)
    assert.equal(context.closeCalls, 1)
    release()
    assert.equal(await pending, false)
    assert.equal(context.sources.length, 0)
    assert.equal(audio.getState().status, 'paused')
    assert.equal(audio.playCat(), false)
    audio.dispose()
  }
})

test('failed activation or ambient synthesis closes the graph and reports an error', async () => {
  const rejected = new FakeContext(() => Promise.reject(new Error('blocked')))
  const audio = controllerWith(rejected)
  assert.equal(await audio.enableFromGesture({ isTrusted: true }), false)
  assert.equal(audio.getState().status, 'error')
  assert.equal(rejected.closeCalls, 1)

  const broken = new FakeContext()
  broken.createBuffer = () => { throw new Error('unavailable') }
  const audio2 = controllerWith(broken)
  assert.equal(await audio2.enableFromGesture({ isTrusted: true }), true)
  audio2.setAmbientEnabled(true)
  assert.equal(audio2.getState().status, 'error')
  assert.equal(audio2.getState().enabled, false)
  assert.equal(audio2.getState().ambientEnabled, false)
  assert.equal(broken.closeCalls, 1)
  assert.equal(broken.sources[0].disconnected, true)
})

test('audio control component compiles and contains no persistence, network, or auto-play hooks', () => {
  const filename = new URL('../src/components/NestAudioControls.vue', import.meta.url)
  const source = readFileSync(filename, 'utf8')
  const { descriptor } = parse(source)
  const script = compileScript(descriptor, { id: 'nest-audio-controls-test' })
  const template = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'nest-audio-controls-test', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(template.errors, [])
  const compiled = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
  assert.match(compiled, /enableFromGesture/)
  assert.match(source, /min-height: 44px/)
  assert.doesNotMatch(source, /localStorage|sessionStorage|fetch\(|setInterval|setTimeout|\.play\(/)
  assert.match(source, /document\.addEventListener\('visibilitychange'/)
})
