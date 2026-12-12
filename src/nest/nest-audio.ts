export type NestAudioEnvironment = 'wind' | 'fire' | 'room'
export type NestCatSound = 'meow' | 'toy'
export type NestAudioStatus = 'silent' | 'enabling' | 'running' | 'paused' | 'needs-gesture' | 'unsupported' | 'error' | 'disposed'

export interface NestAudioState {
  enabled: boolean
  ambientEnabled: boolean
  environment: NestAudioEnvironment
  status: NestAudioStatus
}

export interface NestAudioOptions {
  /** Inject a fake context in tests; this is not called until trusted activation. */
  createContext?: () => AudioContext
  supported?: () => boolean
  now?: () => number
}

interface SoundGroup {
  nodes: AudioNode[]
  sources: AudioScheduledSourceNode[]
}

export interface NestAudioController {
  getState(): NestAudioState
  subscribe(listener: (state: NestAudioState) => void): () => void
  enableFromGesture(event?: { isTrusted?: boolean }): Promise<boolean>
  disable(): void
  setVisible(value: boolean): void
  setPaused(value: boolean): void
  setEnvironment(value: NestAudioEnvironment): void
  setAmbientEnabled(value: boolean): void
  playCat(kind?: NestCatSound): boolean
  dispose(): void
}

const MASTER_GAIN = 0.12
const AMBIENT_GAIN = 0.035
const MAX_VOICES = 2
const CAT_COOLDOWN_MS = 500

function contextConstructor() {
  const platform = globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext }
  if (typeof platform.AudioContext === 'function') return platform.AudioContext
  if (typeof platform.webkitAudioContext === 'function') return platform.webkitAudioContext
}

function defaultContext(): AudioContext {
  const AudioContextCtor = contextConstructor()
  if (!AudioContextCtor) throw new Error('Web Audio is unavailable')
  return new AudioContextCtor()
}

/** A short seamless noise loop: no JS wakes after the audio graph is running. */
function ambientBuffer(ctx: AudioContext, kind: NestAudioEnvironment) {
  const rate = 16_000
  const frames = rate * 3
  const buffer = ctx.createBuffer(1, frames, rate)
  const data = buffer.getChannelData(0)
  let noise = 0
  let seed = 723
  let ember = 0
  for (let i = 0; i < frames; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const white = seed / 2147483648 - 1
    const t = i / rate
    const seam = Math.min(1, i / 256, (frames - 1 - i) / 256)
    if (kind === 'fire') {
      noise = noise * 0.88 + white * 0.12
      ember = white > 0.9997 ? 0.6 : ember * 0.95
      data[i] = seam * (noise * 0.45 + white * ember * 0.55)
    } else {
      noise = noise * 0.94 + white * 0.06
      const swell = 0.65 + 0.35 * Math.cos(t * Math.PI * 2 / 3)
      const warmth = kind === 'room' ? Math.sin(t * Math.PI * 2 * 55) * 0.045 : 0
      data[i] = seam * (noise * swell + warmth)
    }
  }
  return buffer
}

/** Visit-local, asset-free synthesis. It never starts audio or a JS timer by itself. */
export function createNestAudioController(options: NestAudioOptions = {}): NestAudioController {
  const state: NestAudioState = { enabled: false, ambientEnabled: false, environment: 'room', status: 'silent' }
  const listeners = new Set<(next: NestAudioState) => void>()
  const supported = options.supported ?? (() => !!options.createContext || !!contextConstructor())
  const now = options.now ?? (() => (typeof performance === 'undefined' ? Date.now() : performance.now()))
  let context: AudioContext | null = null
  let master: GainNode | null = null
  let ambient: SoundGroup | null = null
  const voices = new Set<SoundGroup>()
  let visible = true
  let paused = false
  let disposed = false
  let generation = 0
  let lastCatAt = -Infinity

  const getState = (): NestAudioState => ({ ...state })
  function publish() { for (const listener of listeners) listener(getState()) }
  function stop(group: SoundGroup) {
    for (const source of group.sources) {
      source.onended = null
      try { source.stop() } catch { /* finite source may already have ended */ }
    }
    for (const node of group.nodes) {
      try { node.disconnect() } catch { /* best-effort teardown */ }
    }
  }
  function stopSounds() {
    if (ambient) stop(ambient)
    ambient = null
    for (const voice of voices) stop(voice)
    voices.clear()
  }
  function eligible() { return state.status === 'running' && visible && !paused && context?.state === 'running' && master }
  function makeAmbient() {
    if (!eligible() || !state.ambientEnabled || ambient || !context || !master) return
    const ctx = context
    const group: SoundGroup = { nodes: [], sources: [] }
    ambient = group
    try {
      const source = ctx.createBufferSource()
      group.nodes.push(source)
      group.sources.push(source)
      const gain = ctx.createGain()
      group.nodes.push(gain)
      source.buffer = ambientBuffer(ctx, state.environment)
      source.loop = true
      gain.gain.setValueAtTime(0, ctx.currentTime)
      gain.gain.linearRampToValueAtTime(AMBIENT_GAIN, ctx.currentTime + 0.18)
      source.connect(gain).connect(master)
      source.start()
    } catch {
      fail()
    }
  }
  function createVoice(kind: NestCatSound) {
    if (!eligible() || !context || !master) return false
    const ctx = context
    const voice: SoundGroup = { nodes: [], sources: [] }
    voices.add(voice)
    try {
      const oscillator = ctx.createOscillator()
      voice.nodes.push(oscillator)
      voice.sources.push(oscillator)
      const gain = ctx.createGain()
      voice.nodes.push(gain)
      const filter = ctx.createBiquadFilter()
      voice.nodes.push(filter)
      const start = ctx.currentTime
      const duration = kind === 'toy' ? 0.16 : 0.34
      oscillator.type = kind === 'toy' ? 'sine' : 'triangle'
      oscillator.frequency.setValueAtTime(kind === 'toy' ? 640 : 345, start)
      oscillator.frequency.exponentialRampToValueAtTime(kind === 'toy' ? 980 : 575, start + duration * 0.22)
      oscillator.frequency.exponentialRampToValueAtTime(kind === 'toy' ? 420 : 245, start + duration)
      filter.type = 'lowpass'
      filter.frequency.value = kind === 'toy' ? 1800 : 1200
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(kind === 'toy' ? 0.18 : 0.23, start + 0.025)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
      oscillator.connect(filter).connect(gain).connect(master)
      oscillator.onended = () => { voices.delete(voice); stop(voice) }
      oscillator.start(start)
      oscillator.stop(start + duration + 0.02)
      return true
    } catch {
      fail()
      return false
    }
  }
  function closeContext() {
    const current = context
    const output = master
    context = null
    master = null
    stopSounds()
    try { output?.disconnect() } catch { /* best-effort teardown */ }
    if (current) {
      current.onstatechange = null
      try { void current.close().catch(() => undefined) } catch { /* already closed */ }
    }
  }
  function fail() {
    ++generation
    closeContext()
    state.status = 'error'
    state.enabled = false
    state.ambientEnabled = false
    publish()
  }
  function updatePause() {
    if (!state.enabled) return
    if (!visible || paused) {
      ++generation
      closeContext()
      state.status = 'paused'
    } else if (state.status === 'paused') state.status = 'needs-gesture'
    publish()
  }

  const controller: NestAudioController = {
    getState,
    subscribe(listener) { listeners.add(listener); listener(getState()); return () => listeners.delete(listener) },
    async enableFromGesture(event) {
      if (disposed || !visible || paused || event?.isTrusted !== true || state.status === 'enabling') return false
      if (eligible()) return true
      if (!supported()) {
        state.status = 'unsupported'; publish(); return false
      }
      const attempt = ++generation
      state.enabled = true
      state.status = 'enabling'
      publish()
      if (attempt !== generation) return false
      try {
        const current = (options.createContext ?? defaultContext)()
        context = current
        master = current.createGain()
        master.gain.value = MASTER_GAIN
        master.connect(current.destination)
        await current.resume()
        if (attempt !== generation || current !== context) return false
        if (current.state !== 'running') { fail(); return false }
        current.onstatechange = () => {
          if (current === context && current.state !== 'running') {
            closeContext()
            state.status = 'needs-gesture'
            publish()
          }
        }
        state.status = 'running'
        makeAmbient()
        if (!eligible()) return false
        publish()
        return true
      } catch {
        if (attempt === generation) fail()
        return false
      }
    },
    disable() {
      if (disposed) return
      ++generation
      state.enabled = false
      state.ambientEnabled = false
      state.status = 'silent'
      closeContext(); publish()
    },
    setVisible(value) {
      if (disposed || visible === value) return
      visible = value
      updatePause()
    },
    setPaused(value) {
      if (disposed || paused === value) return
      paused = value
      updatePause()
    },
    setEnvironment(value) {
      if (state.environment === value || disposed) return
      state.environment = value
      if (ambient) { stop(ambient); ambient = null; makeAmbient() }
      publish()
    },
    setAmbientEnabled(value) {
      if (disposed || state.ambientEnabled === value) return
      state.ambientEnabled = value
      if (value) makeAmbient()
      else if (ambient) { stop(ambient); ambient = null }
      publish()
    },
    playCat(kind = 'meow') {
      if (!eligible() || voices.size >= MAX_VOICES) return false
      const timestamp = now()
      if (timestamp - lastCatAt < CAT_COOLDOWN_MS) return false
      lastCatAt = timestamp
      return createVoice(kind)
    },
    dispose() {
      if (disposed) return
      disposed = true
      ++generation
      state.enabled = false; state.ambientEnabled = false; state.status = 'disposed'
      closeContext(); listeners.clear()
    },
  }
  return controller
}
