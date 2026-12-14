import type { NestAudioStatus } from './nest-audio.ts'

export type NestDayNightMusicEnvironment = 'day' | 'night'

export interface NestDayNightMusicState {
  enabled: boolean
  environment: NestDayNightMusicEnvironment
  status: NestAudioStatus
}

export interface NestDayNightMusicOptions {
  /** Inject a fake context in tests; called only during trusted activation. */
  createContext?: () => AudioContext
  supported?: () => boolean
}

export interface NestDayNightMusicController {
  getState(): NestDayNightMusicState
  subscribe(listener: (state: NestDayNightMusicState) => void): () => void
  /** Pass the original event from the user's activation handler. */
  enableFromGesture(event?: { isTrusted?: boolean }): Promise<boolean>
  disable(): void
  setVisible(value: boolean): void
  /** The caller uses this for modal blocking, independently of visibility. */
  setPaused(value: boolean): void
  setEnvironment(value: NestDayNightMusicEnvironment): void
  dispose(): void
}

const MASTER_GAIN = 0.06
const SAMPLE_RATE = 16_000
const TAU = Math.PI * 2

type Chord = readonly [bass: number, middle: number, high: number]
interface Score {
  chordSeconds: number
  overtone: number
  chords: readonly Chord[]
}

// MIDI notes, voiced as three soft layers. Day is brighter and quicker;
// night uses a lower register and longer, rounder tones.
const SCORES: Record<NestDayNightMusicEnvironment, Score> = {
  day: { chordSeconds: 3.2, overtone: 0.13, chords: [[50, 66, 73], [47, 62, 69], [43, 62, 71], [45, 59, 64]] },
  night: { chordSeconds: 4, overtone: 0.045, chords: [[45, 60, 64], [41, 57, 64], [48, 55, 62], [43, 57, 62]] },
}
const VOICES = [
  { delay: 0, attack: 0.55, level: 0.24 },
  { delay: 0.18, attack: 0.78, level: 0.18 },
  { delay: 0.39, attack: 0.96, level: 0.13 },
] as const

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

/** Mix the fixed voices into one native loop. Every chord ends at zero with a soft edge. */
function musicBuffer(ctx: AudioContext, environment: NestDayNightMusicEnvironment) {
  const score = SCORES[environment]
  const chordFrames = Math.round(score.chordSeconds * SAMPLE_RATE)
  const buffer = ctx.createBuffer(1, chordFrames * score.chords.length, SAMPLE_RATE)
  const samples = buffer.getChannelData(0)
  for (const [bar, chord] of score.chords.entries()) {
    const offset = bar * chordFrames
    for (const [index, voice] of VOICES.entries()) {
      const first = Math.round(voice.delay * SAMPLE_RATE)
      const attackFrames = voice.attack * SAMPLE_RATE
      const releaseFrames = chordFrames * 0.52
      const step = TAU * 440 * 2 ** ((chord[index] - 69) / 12) / SAMPLE_RATE
      for (let i = first + 1; i < chordFrames - 1; i++) {
        const edge = Math.min(1, (i - first) / attackFrames, (chordFrames - 1 - i) / releaseFrames)
        const envelope = edge * edge * (3 - 2 * edge)
        const phase = (i - first) * step
        const tone = (1 - score.overtone) * Math.sin(phase) + score.overtone * Math.sin(phase * 2)
        samples[offset + i] += tone * envelope * voice.level
      }
    }
  }
  return buffer
}

/** Visit-local playback: no asset loading, wall clock, or JS scheduling. */
export function createNestDayNightMusicController(options: NestDayNightMusicOptions = {}): NestDayNightMusicController {
  const state: NestDayNightMusicState = { enabled: false, environment: 'day', status: 'silent' }
  const listeners = new Set<(next: NestDayNightMusicState) => void>()
  const supported = options.supported ?? (() => !!options.createContext || !!contextConstructor())
  const buffers = new Map<NestDayNightMusicEnvironment, AudioBuffer>()
  let context: AudioContext | null = null
  let master: GainNode | null = null
  let track: AudioBufferSourceNode | null = null
  let visible = true
  let paused = false
  let disposed = false
  let generation = 0

  const getState = (): NestDayNightMusicState => ({ ...state })
  function publish() { for (const listener of listeners) listener(getState()) }
  function blocked() { return !visible || paused }

  function stopTrack() {
    const source = track
    track = null
    if (!source) return
    try { source.stop() } catch { /* an unstarted source may reject stop */ }
    try { source.disconnect() } catch { /* best-effort teardown */ }
  }

  function closeContext() {
    const current = context
    const output = master
    context = null
    master = null
    stopTrack()
    buffers.clear()
    try { output?.disconnect() } catch { /* best-effort teardown */ }
    if (current) {
      current.onstatechange = null
      try { void current.close().catch(() => undefined) } catch { /* already closed */ }
    }
  }

  function fail() {
    ++generation
    closeContext()
    state.enabled = false
    state.status = 'error'
    publish()
  }

  function startTrack() {
    if (blocked() || state.status !== 'running' || context?.state !== 'running' || !master) return
    const source = context.createBufferSource()
    track = source
    let buffer = buffers.get(state.environment)
    if (!buffer) {
      buffer = musicBuffer(context, state.environment)
      buffers.set(state.environment, buffer)
    }
    source.buffer = buffer
    source.loop = true
    source.connect(master)
    source.start()
  }

  function updatePause() {
    if (!state.enabled) return
    if (blocked()) {
      if (state.status === 'paused') return
      ++generation
      closeContext()
      state.status = 'paused'
    } else if (state.status === 'paused') {
      state.status = 'needs-gesture'
    } else {
      return
    }
    publish()
  }

  return {
    getState,
    subscribe(listener) { listeners.add(listener); listener(getState()); return () => listeners.delete(listener) },
    async enableFromGesture(event) {
      if (disposed || blocked() || event?.isTrusted !== true || state.status === 'enabling') return false
      if (state.status === 'running' && context?.state === 'running') return true
      const attempt = ++generation
      closeContext()
      try {
        if (!supported()) {
          state.enabled = false
          state.status = 'unsupported'
          publish()
          return false
        }
        state.enabled = true
        state.status = 'enabling'
        publish()
        if (attempt !== generation) return false

        const current = (options.createContext ?? defaultContext)()
        context = current
        master = current.createGain()
        master.gain.value = MASTER_GAIN
        master.connect(current.destination)
        await current.resume()
        if (attempt !== generation || current !== context) return false
        if (current.state !== 'running') { fail(); return false }

        current.onstatechange = () => {
          if (current !== context || current.state === 'running') return
          ++generation
          closeContext()
          state.status = 'needs-gesture'
          publish()
        }
        state.status = 'running'
        startTrack()
        publish()
        return attempt === generation
      } catch {
        if (attempt === generation) fail()
        return false
      }
    },
    disable() {
      if (disposed) return
      ++generation
      closeContext()
      state.enabled = false
      state.status = 'silent'
      publish()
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
      if (disposed || state.environment === value) return
      state.environment = value
      if (track) {
        stopTrack()
        try { startTrack() } catch { fail(); return }
      }
      publish()
    },
    dispose() {
      if (disposed) return
      disposed = true
      ++generation
      closeContext()
      state.enabled = false
      state.status = 'disposed'
      listeners.clear()
    },
  }
}
