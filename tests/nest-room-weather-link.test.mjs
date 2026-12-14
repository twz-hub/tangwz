import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sampleRoomAtmosphere } from '../src/nest/room-atmosphere.ts'
import { createRoomWeather, sampleRoomWeather, updateRoomWeather } from '../src/nest/room-weather.ts'
import { sampleRoomWeatherLink } from '../src/nest/room-weather-link.ts'
import { TrackedResources } from '../src/nest/resource-manager.ts'

const at = (month, hour = 12, minute = 0) => new Date(2026, month - 1, 15, hour, minute)
const linked = (date) => sampleRoomWeatherLink(sampleRoomWeather(date), true, 'auto')
const near = (actual, expected, tolerance = 1e-12) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} vs ${expected}`)
}

const authored = sampleRoomWeather(at(3))
const withCycle = (kind, values) => ({ ...authored, kind, cycle: { ...authored.cycle, ...values } })

test('linked daytime light follows the four authored season motifs rather than a forecast', () => {
  for (const [month, season, kind, response] of [
    [1, 'winter', 'snow', 1.0879],
    [3, 'spring', 'rain', 0.7949],
    [6, 'summer', 'cloud', 0.915],
    [9, 'autumn', 'cloud', 0.915],
  ]) {
    const weather = sampleRoomWeather(at(month))
    assert.deepEqual([weather.season, weather.kind], [season, kind])
    assert.match(weather.label, /季节插画.*非实时天气/)
    near(sampleRoomWeatherLink(weather, true, 'auto'), response)
  }
  // Rain and snow respond to precipitation, cloud to cover; none uses wind/phase labels.
  for (const [kind, expected] of [['rain', 0.86], ['snow', 1.06], ['cloud', 0.95]]) {
    const values = { daylight: 1, precipitation: 0.5, cloudCover: 0.5, wind: 0, phaseMix: 0 }
    near(sampleRoomWeatherLink(withCycle(kind, values), true, 'auto'), expected)
    const unusedDetail = kind === 'cloud' ? 'precipitation' : 'cloudCover'
    near(sampleRoomWeatherLink(withCycle(kind, {
      ...values, [unusedDetail]: NaN, wind: 1, phaseMix: 1,
    }), true, 'auto'), expected)
  }
})

test('combined twilight haze eases existing window contrast by season and chosen weather', () => {
  const response = (season, kind, detail = 0.8) => sampleRoomWeatherLink({
    season, kind, label: authored.label,
    cycle: { ...authored.cycle, daylight: 0.5, cloudCover: detail, precipitation: detail },
  }, true, 'auto')
  // With the same daylight and cover, autumn's warmer cloud haze is stronger.
  near(response('autumn', 'cloud'), 1 - 0.1 * 0.5 * 0.8 * (1 - 0.8 * 0.2))
  near(response('summer', 'cloud'), 1 - 0.1 * 0.5 * 0.8 * (1 - 0.8 * 0.1))
  assert.ok(response('autumn', 'cloud') > response('summer', 'cloud'))
  assert.ok(response('summer', 'cloud') > 1 - 0.1 * 0.5 * 0.8, 'haze softens the old overcast contrast')
  for (const [kind, coefficient, warmth] of [['rain', -0.28, 0.06], ['snow', 0.12, 0.04]]) {
    near(response('autumn', kind), 1 + coefficient * 0.5 * 0.8 * (1 - 0.8 * warmth))
    assert.equal(response('autumn', kind), response('winter', kind), 'chosen rain/snow takes precedence over autumn clouds')
  }
  for (const kind of ['rain', 'cloud', 'snow']) assert.equal(response('autumn', kind, 0), 1)
  // Real visitor-local samples, not just synthetic cycle values, reach the effect.
  const summer = sampleRoomWeather(at(6, 17)), autumn = sampleRoomWeather(at(9, 17))
  assert.deepEqual(summer.cycle, autumn.cycle)
  assert.ok(sampleRoomWeatherLink(autumn, true, 'auto') > sampleRoomWeatherLink(summer, true, 'auto'))
  for (const sample of [summer, autumn]) {
    for (const mode of ['day', 'night']) assert.equal(sampleRoomWeatherLink(sample, true, mode), 1)
    assert.equal(sampleRoomWeatherLink(sample, false, 'auto'), 1)
  }
})

test('opt-out and both manual modes are neutral even when the real illustration would change the room', () => {
  for (const month of [1, 3, 6, 9]) {
    const realDate = at(month)
    const weather = Object.freeze(sampleRoomWeather(realDate))
    Object.freeze(weather.cycle)
    assert.notEqual(sampleRoomWeatherLink(weather, true, 'auto'), 1)
    for (const mode of ['auto', 'day', 'night']) assert.equal(sampleRoomWeatherLink(weather, false, mode), 1)
    for (const [mode, hour, daylight] of [['day', 12, 1], ['night', 23, 0]]) {
      const manualDate = new Date(realDate)
      manualDate.setHours(hour)
      const atmosphere = sampleRoomAtmosphere(manualDate)
      const multiplier = sampleRoomWeatherLink(weather, true, mode)
      assert.equal(multiplier, 1)
      assert.equal(atmosphere.windowStrength, daylight)
      assert.equal(atmosphere.patchOpacity * multiplier, atmosphere.patchOpacity)
    }
  }
  assert.equal(sampleRoomWeatherLink(authored, undefined, 'auto'), 1)
  assert.equal(sampleRoomWeatherLink(authored, true, undefined), 1)
  assert.equal(sampleRoomWeatherLink(authored, true, 'dusk'), 1)
})

test('the actual illustration clock gives a neutral night and a gradual daylight response', () => {
  for (const month of [1, 3, 6, 9]) {
    for (const hour of [0, 6, 7, 19, 23, 24]) assert.equal(linked(at(month, hour)), 1)
    const distance = (hour, minute = 0) => Math.abs(linked(at(month, hour, minute)) - 1)
    assert.ok(0 < distance(7, 30) && distance(7, 30) < distance(8) && distance(8) < distance(12))
    assert.ok(0 < distance(18, 30) && distance(18, 30) < distance(18) && distance(18) < distance(12))
    for (const hour of [0, 7, 8, 10, 16, 18, 19, 24]) {
      const center = at(month, hour).getTime()
      for (const offset of [-1, 1]) near(linked(new Date(center + offset)), linked(new Date(center)), 1e-7)
    }
  }
})

test('month rollover switches only the authored motif, with no midnight flash', () => {
  for (let month = 1; month <= 12; month++) {
    const midnight = new Date(2026, month - 1, 1).getTime()
    for (const offset of [-1, 0, 1]) assert.equal(linked(new Date(midnight + offset)), 1)
  }
  for (const [previous, next, before, after] of [
    [2, 3, 'snow', 'rain'], [5, 6, 'rain', 'cloud'], [8, 9, 'cloud', 'cloud'], [11, 12, 'cloud', 'snow'],
  ]) {
    const lastNoon = new Date(2026, previous, 0, 12), firstNoon = new Date(2026, next - 1, 1, 12)
    assert.equal(sampleRoomWeather(lastNoon).kind, before)
    assert.equal(sampleRoomWeather(firstNoon).kind, after)
    assert.equal(linked(lastNoon) === linked(firstNoon), before === after)
  }
})

test('malformed, incomplete and extreme inputs cannot produce unbounded light', () => {
  assert.equal(linked(new Date(NaN)), 1)
  assert.equal(sampleRoomWeatherLink({ ...authored, cycle: undefined }, true, 'auto'), 1)
  for (const [kind, limit] of [['rain', 0.72], ['cloud', 0.90], ['snow', 1.12], ['invalid', 1]]) {
    for (const value of [undefined, NaN, Infinity, -Infinity, -Number.MAX_VALUE, -1, 0]) {
      assert.equal(sampleRoomWeatherLink(withCycle(kind, { daylight: value }), true, 'auto'), 1)
      assert.equal(sampleRoomWeatherLink(withCycle(kind, { precipitation: value, cloudCover: value }), true, 'auto'), 1)
    }
    for (const value of [1, 100, Number.MAX_VALUE]) {
      assert.equal(sampleRoomWeatherLink(withCycle(kind, {
        daylight: value, precipitation: value, cloudCover: value,
      }), true, 'auto'), limit)
    }
  }
  for (const month of [1, 3, 6, 9]) {
    const date = at(month, 0), weather = sampleRoomWeather(date)
    for (let minute = 0; minute < 1440; minute++) {
      date.setHours(0, minute)
      const value = sampleRoomWeatherLink(sampleRoomWeather(date, weather), true, 'auto')
      assert.ok(value >= 0.72 && value <= 1.12, `${month}:${minute} => ${value}`)
    }
  }
})

test('light response is a static target, including when window motion is reduced or resumed', t => {
  const weather = createRoomWeather()
  const resources = new TrackedResources()
  resources.track(weather.group)
  t.after(() => resources.dispose())
  const sample = sampleRoomWeather(at(3))
  Object.freeze(sample.cycle)
  Object.freeze(sample)
  const expected = sampleRoomWeatherLink(sample, true, 'auto')
  assert.notEqual(expected, 1)
  for (const [elapsed, motionEnabled] of [[7, true], [8, false], [1e6, false], [12, true]]) {
    updateRoomWeather(weather, sample, elapsed, motionEnabled)
    assert.equal(weather.time, motionEnabled ? elapsed : 0)
    assert.equal(sampleRoomWeatherLink(sample, true, 'auto'), expected)
  }
  // Static does not mean frozen calendar: a later minute's target can still be sampled.
  const later = sampleRoomWeather(at(3, 18, 30))
  updateRoomWeather(weather, later, 1e6, false)
  assert.equal(weather.time, 0)
  assert.notEqual(sampleRoomWeatherLink(later, true, 'auto'), expected)
})

test('sampling has no clock, timer, network, location, randomness or storage dependency', t => {
  const forbid = () => { throw new Error('unexpected side effect') }
  const replace = (object, key, get) => {
    const old = Object.getOwnPropertyDescriptor(object, key)
    Object.defineProperty(object, key, { configurable: true, get })
    t.after(() => old ? Object.defineProperty(object, key, old) : delete object[key])
  }
  const weather = sampleRoomWeather(at(1))
  const other = sampleRoomWeather(at(3))
  Object.freeze(weather.cycle)
  Object.freeze(weather)
  for (const key of ['Date', 'setTimeout', 'setInterval', 'requestAnimationFrame', 'fetch',
    'navigator', 'location', 'localStorage', 'sessionStorage']) replace(globalThis, key, forbid)
  replace(Math, 'random', forbid)
  const first = sampleRoomWeatherLink(weather, true, 'auto')
  assert.equal(typeof first, 'number')
  assert.notEqual(sampleRoomWeatherLink(other, true, 'auto'), first)
  assert.equal(sampleRoomWeatherLink(weather, true, 'auto'), first)
})
