import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  OFFLINE_WEATHER_PREVIEW_MODES,
  createOfflineWeatherPreviewController,
  sampleOfflineWeatherPreview,
} from '../src/nest/offline-weather-preview.ts'

const at = (month, hour = 12, minute = 0) => new Date(2026, month - 1, 15, hour, minute)

const globals = ['Date', 'setTimeout', 'setInterval', 'requestAnimationFrame', 'fetch',
  'navigator', 'location', 'localStorage', 'sessionStorage']

function forbidGlobals(t) {
  const restore = []
  const forbid = () => { throw new Error('unexpected offline-preview side effect') }
  for (const key of globals) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, get: forbid })
    restore.push(() => old
      ? Object.defineProperty(globalThis, key, old)
      : delete globalThis[key])
  }
  const oldRandom = Math.random
  Math.random = forbid
  restore.push(() => { Math.random = oldRandom })
  t.after(() => restore.reverse().forEach((restoreOne) => restoreOne()))
}

test('preview modes are finite visual choices and expose no rendering resources', () => {
  assert.deepEqual(OFFLINE_WEATHER_PREVIEW_MODES, ['auto', 'rain', 'cloud', 'snow'])
  const sample = sampleOfflineWeatherPreview(at(3), 'cloud')
  assert.deepEqual(Object.keys(sample).sort(), ['cycle', 'kind', 'label', 'previewMode', 'season'])
  assert.equal(sample.previewMode, 'cloud')
  assert.equal(sample.kind, 'cloud')
  assert.equal(sample.season, 'spring')
  assert.equal(sample.label.includes('非实时天气'), true)
})

test('manual mode overrides only the illustration kind and auto follows local month again', () => {
  const date = at(1, 12)
  const auto = sampleOfflineWeatherPreview(date)
  const cycle = auto.cycle
  assert.deepEqual([auto.season, auto.kind, auto.previewMode], ['winter', 'snow', 'auto'])

  const manual = sampleOfflineWeatherPreview(date, 'rain', auto)
  assert.equal(manual, auto)
  assert.deepEqual([manual.season, manual.kind, manual.previewMode], ['winter', 'rain', 'rain'])
  assert.equal(manual.cycle, cycle)
  assert.equal(manual.cycle.daylight, 1)
  assert.equal(date.getHours(), 12)

  sampleOfflineWeatherPreview(date, 'auto', manual)
  assert.deepEqual([manual.season, manual.kind, manual.previewMode], ['winter', 'snow', 'auto'])
})

test('controller stores only a visit-local mode and samples reusable output', () => {
  const controller = createOfflineWeatherPreviewController('rain')
  assert.equal(controller.getMode(), 'rain')
  assert.equal(controller.setMode('rain'), false)
  assert.equal(controller.setMode('cloud'), true)
  assert.equal(controller.getMode(), 'cloud')

  const out = controller.sample(at(3))
  assert.equal(out.kind, 'cloud')
  assert.equal(out.season, 'spring')
  assert.equal(out.previewMode, 'cloud')
  assert.equal(controller.sample(at(1), out), out)
  assert.deepEqual([out.kind, out.season, out.previewMode], ['cloud', 'winter', 'cloud'])

  assert.equal(controller.reset(), true)
  assert.equal(controller.reset(), false)
  assert.equal(controller.getMode(), 'auto')
  assert.equal(controller.sample(at(1), out).kind, 'snow')
})

test('invalid runtime mode safely falls back to auto without changing the date-derived sample', () => {
  const controller = createOfflineWeatherPreviewController('not-a-mode')
  assert.equal(controller.getMode(), 'auto')
  assert.equal(controller.setMode('not-a-mode'), false)
  assert.equal(controller.sample(at(3)).kind, 'rain')
  assert.equal(sampleOfflineWeatherPreview(at(6), 'not-a-mode').kind, 'cloud')
})

test('sampling is offline and has no hidden clock, timer, network, location, randomness or storage access', (t) => {
  const date = at(3, 18, 30)
  forbidGlobals(t)
  const controller = createOfflineWeatherPreviewController('snow')
  const first = controller.sample(date)
  const second = controller.sample(date)
  assert.equal(first.kind, 'snow')
  assert.equal(second.kind, 'snow')
  assert.equal(second.cycle.daylight, first.cycle.daylight)
})
