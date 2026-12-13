import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createNestDayNightMusicController } from '../src/nest/day-night-music.ts'

const trusted = { isTrusted: true }

class FakeNode {
  connections = []
  disconnectCalls = 0

  connect(node) { this.connections.push(node); return node }
  disconnect() { this.connections = []; this.disconnectCalls++ }
}

class FakeSource extends FakeNode {
  startCalls = 0
  stopCalls = 0

  constructor(context) { super(); this.context = context }

  start() {
    assert.equal(this.context.state, 'running')
    assert.equal(this.context.sources.filter(source => source.startCalls > 0 && !source.stopCalls).length, 0)
    this.startCalls++
  }

  stop() { this.stopCalls++ }
}

class FakeContext {
  state = 'suspended'
  onstatechange = null
  destination = new FakeNode()
  gains = []
  sources = []
  buffers = []
  resumeCalls = 0
  closeCalls = 0

  constructor(resume = async () => {}) { this.resumeImpl = resume }

  createGain() {
    const node = Object.assign(new FakeNode(), { gain: { value: 1 } })
    this.gains.push(node)
    return node
  }

  createBufferSource() {
    const source = new FakeSource(this)
    this.sources.push(source)
    return source
  }

  createBuffer(channels, frames, rate) {
    const samples = new Float32Array(frames)
    const buffer = { channels, frames, rate, samples, getChannelData: () => samples }
    this.buffers.push(buffer)
    return buffer
  }

  async resume() {
    this.resumeCalls++
    await this.resumeImpl()
    // Deliberately allow an old resume to settle after close to exercise stale completions.
    this.state = 'running'
  }

  async close() {
    this.closeCalls++
    this.state = 'closed'
  }

  changeState(state) { this.state = state; this.onstatechange?.() }
}

function stopAssert(source) {
  assert.equal(source.stopCalls, 1)
  assert.equal(source.disconnectCalls, 1)
  assert.deepEqual(source.connections, [])
}

function deferred() {
  let resolve, reject
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail })
  return { promise, resolve, reject }
}

test('no implicit activation; resume is invoked synchronously for a trusted gesture only', async () => {
  const context = new FakeContext()
  let created = 0
  const music = createNestDayNightMusicController({ createContext: () => { created++; return context } })
  assert.deepEqual(music.getState(), { enabled: false, environment: 'day', status: 'silent' })
  music.setEnvironment('night')
  music.setVisible(false)
  assert.equal(await music.enableFromGesture(trusted), false)
  music.setVisible(true)
  music.setPaused(true)
  assert.equal(await music.enableFromGesture(trusted), false)
  music.setPaused(false)
  for (const event of [undefined, {}, { isTrusted: false }, { isTrusted: 1 }, { isTrusted: 'true' }]) {
    assert.equal(await music.enableFromGesture(event), false)
  }
  assert.equal(created, 0)
  assert.equal(context.resumeCalls, 0)
  assert.equal(context.sources.length, 0)

  const activating = music.enableFromGesture(trusted)
  assert.equal(created, 1)
  assert.equal(context.resumeCalls, 1)
  assert.equal(context.sources.length, 0)
  assert.equal(music.getState().status, 'enabling')
  assert.equal(await activating, true)
  assert.deepEqual(music.getState(), { enabled: true, environment: 'night', status: 'running' })
  assert.equal(await music.enableFromGesture(trusted), true)
  assert.equal(created, 1)
  assert.equal(context.sources.length, 1)
  music.dispose()
})

test('day and night use different authored phrases, one active loop and quiet bounded gain', async () => {
  const context = new FakeContext()
  const music = createNestDayNightMusicController({ createContext: () => context })
  await music.enableFromGesture(trusted)
  const [master] = context.gains
  const [day] = context.sources
  assert.ok(master.gain.value > 0 && master.gain.value <= 0.06)
  assert.deepEqual(master.connections, [context.destination])
  assert.deepEqual(day.connections, [master])
  assert.equal(day.loop, true)
  assert.equal(day.startCalls, 1)
  music.setEnvironment('day')
  assert.equal(context.sources.length, 1, 'same mode is a no-op')

  music.setEnvironment('night')
  stopAssert(day)
  const night = context.sources[1]
  assert.equal(night.loop, true)
  assert.equal(night.startCalls, 1)
  assert.deepEqual(night.connections, [master])
  assert.equal(context.gains.length, 1)
  assert.equal(context.resumeCalls, 1)
  assert.ok(day.buffer.frames < night.buffer.frames)
  assert.notDeepEqual(day.buffer.samples.slice(8000, 9000), night.buffer.samples.slice(8000, 9000))
  for (const { channels, rate, frames, samples } of context.buffers) {
    assert.equal(channels, 1)
    assert.equal(rate, 16_000)
    assert.ok(frames <= rate * 16)
    assert.ok(samples.some(value => Math.abs(value) > 0.1))
    assert.ok(samples.every(value => Number.isFinite(value) && Math.abs(value) <= 0.55))
    const chordFrames = frames / 4
    for (let i = 0; i < frames; i += chordFrames) {
      assert.equal(samples[i], 0)
      assert.equal(samples[i + chordFrames - 1], 0)
    }
  }
  music.setEnvironment('day')
  stopAssert(night)
  assert.equal(context.sources[2].buffer, day.buffer, 'repeat mode reuses its bounded buffer')
  assert.equal(context.buffers.length, 2)
  music.dispose()
  stopAssert(context.sources[2])
  assert.equal(master.disconnectCalls, 1)
})

test('visibility and modal blockers are independent and never autoplay on release', async () => {
  const [first, second] = [new FakeContext(), new FakeContext()]
  const contexts = [first, second]
  const music = createNestDayNightMusicController({ createContext: () => contexts.shift() })
  await music.enableFromGesture(trusted)
  music.setVisible(false)
  stopAssert(first.sources[0])
  assert.equal(first.gains[0].disconnectCalls, 1)
  assert.equal(first.closeCalls, 1)
  assert.equal(music.getState().status, 'paused')
  assert.equal(music.getState().enabled, true)

  music.setPaused(true)
  music.setVisible(true)
  music.setEnvironment('night')
  assert.equal(music.getState().status, 'paused')
  assert.equal(await music.enableFromGesture(trusted), false)
  music.setPaused(false)
  assert.equal(music.getState().status, 'needs-gesture')
  assert.equal(second.resumeCalls, 0)
  assert.equal(first.sources.length, 1)
  assert.equal(await music.enableFromGesture(trusted), true)
  assert.equal(second.sources[0].buffer.frames, 16 * 16_000, 'restart uses the last explicit environment')
  music.setPaused(true)
  stopAssert(second.sources[0])
  assert.equal(second.closeCalls, 1)
  music.setVisible(false)
  music.setPaused(false)
  assert.equal(music.getState().status, 'paused')
  music.setVisible(true)
  assert.equal(music.getState().status, 'needs-gesture')
  music.dispose()
})

test('disable and dispose synchronously silence an active loop and keep inactive controls inert', async () => {
  const first = new FakeContext()
  const second = new FakeContext()
  const contexts = [first, second]
  const music = createNestDayNightMusicController({ createContext: () => contexts.shift() })
  await music.enableFromGesture(trusted)
  music.disable()
  stopAssert(first.sources[0])
  assert.equal(first.closeCalls, 1)
  music.setEnvironment('night')
  assert.deepEqual(music.getState(), { enabled: false, environment: 'night', status: 'silent' })
  assert.equal(second.resumeCalls, 0)
  await music.enableFromGesture(trusted)
  music.dispose()
  stopAssert(second.sources[0])
  assert.equal(second.closeCalls, 1)
  music.disable()
  music.setVisible(false)
  music.setPaused(true)
  music.setEnvironment('day')
  music.dispose()
  assert.equal(await music.enableFromGesture(trusted), false)
  assert.equal(second.closeCalls, 1)
  assert.deepEqual(music.getState(), { enabled: false, environment: 'night', status: 'disposed' })
})

for (const [label, interrupt, status] of [
  ['hidden', music => music.setVisible(false), 'paused'],
  ['modal', music => music.setPaused(true), 'paused'],
  ['disabled', music => music.disable(), 'silent'],
  ['disposed', music => music.dispose(), 'disposed'],
]) {
  test(`${label} invalidates a pending resume before any audio can start`, async () => {
    const resume = deferred()
    const context = new FakeContext(() => resume.promise)
    const music = createNestDayNightMusicController({ createContext: () => context })
    const pending = music.enableFromGesture(trusted)
    assert.equal(await music.enableFromGesture(trusted), false, 'no second simultaneous resume')
    interrupt(music)
    assert.equal(context.closeCalls, 1)
    assert.equal(context.gains[0].disconnectCalls, 1)
    assert.equal(music.getState().status, status)
    resume.resolve()
    assert.equal(await pending, false)
    assert.equal(context.sources.length, 0)
    assert.equal(context.onstatechange, null)
    assert.equal(music.getState().status, status)
    music.dispose()
  })
}

test('an old resume rejection cannot stop a newer successful attempt', async () => {
  const resume = deferred()
  const first = new FakeContext(() => resume.promise)
  const second = new FakeContext()
  const contexts = [first, second]
  const music = createNestDayNightMusicController({ createContext: () => contexts.shift() })
  const pending = music.enableFromGesture(trusted)
  music.setPaused(true)
  music.setPaused(false)
  assert.equal(await music.enableFromGesture(trusted), true)
  resume.reject(new Error('old resume rejected due to close'))
  assert.equal(await pending, false)
  assert.equal(first.sources.length, 0)
  assert.equal(second.closeCalls, 0)
  assert.equal(second.sources[0].stopCalls, 0)
  assert.equal(music.getState().status, 'running')
  music.dispose()
})

test('environment changed during activation is used without a second resume', async () => {
  const resume = deferred()
  const context = new FakeContext(() => resume.promise)
  const music = createNestDayNightMusicController({ createContext: () => context })
  const pending = music.enableFromGesture(trusted)
  music.setEnvironment('night')
  assert.equal(context.sources.length, 0)
  resume.resolve()
  assert.equal(await pending, true)
  assert.equal(context.resumeCalls, 1)
  assert.equal(context.sources[0].buffer.frames, 16 * 16_000)
  music.dispose()
})

test('a context interruption tears down the loop and does not auto-resume', async () => {
  const context = new FakeContext()
  const music = createNestDayNightMusicController({ createContext: () => context })
  await music.enableFromGesture(trusted)
  context.changeState('suspended')
  stopAssert(context.sources[0])
  assert.equal(context.closeCalls, 1)
  assert.equal(context.onstatechange, null)
  assert.equal(music.getState().status, 'needs-gesture')
  context.changeState('running')
  music.setEnvironment('night')
  assert.equal(context.sources.length, 1)
  assert.equal(music.getState().status, 'needs-gesture')
  music.dispose()
})

test('reports unsupported, resume failure, and synthesis failure without leaving a graph', async () => {
  const unsupported = createNestDayNightMusicController({
    supported: () => false,
    createContext: () => assert.fail('an unsupported context must not be constructed'),
  })
  assert.equal(await unsupported.enableFromGesture(trusted), false)
  assert.equal(unsupported.getState().status, 'unsupported')
  assert.equal(unsupported.getState().enabled, false)
  unsupported.dispose()

  const rejected = new FakeContext(async () => { throw new Error('resume denied') })
  const music = createNestDayNightMusicController({ createContext: () => rejected })
  assert.equal(await music.enableFromGesture(trusted), false)
  assert.equal(music.getState().status, 'error')
  assert.equal(rejected.gains[0].disconnectCalls, 1)
  assert.equal(rejected.closeCalls, 1)
  assert.equal(rejected.sources.length, 0)
  music.dispose()

  const broken = new FakeContext()
  const music2 = createNestDayNightMusicController({ createContext: () => broken })
  assert.equal(await music2.enableFromGesture(trusted), true)
  broken.createBuffer = () => { throw new Error('buffer generation failed') }
  music2.setEnvironment('night')
  assert.deepEqual(music2.getState(), { enabled: false, environment: 'night', status: 'error' })
  assert.equal(broken.sources.length, 2)
  assert.equal(broken.sources[1].startCalls, 0)
  for (const source of broken.sources) stopAssert(source)
  assert.equal(broken.gains[0].disconnectCalls, 1)
  assert.equal(broken.closeCalls, 1)
  music2.dispose()
})

test('subscribers receive snapshots and can cancel before constructing a context', async () => {
  let constructed = 0
  const music = createNestDayNightMusicController({ createContext: () => { constructed++; return new FakeContext() } })
  const observed = []
  const unsubscribe = music.subscribe(snapshot => {
    observed.push(snapshot.status)
    if (snapshot.status === 'enabling') music.disable()
    snapshot.environment = 'night'
  })
  assert.equal(await music.enableFromGesture(trusted), false)
  assert.equal(constructed, 0)
  assert.deepEqual(observed, ['silent', 'enabling', 'silent'])
  assert.equal(music.getState().environment, 'day')
  unsubscribe()
  music.setEnvironment('night')
  assert.deepEqual(observed, ['silent', 'enabling', 'silent'])
  music.dispose()
})
