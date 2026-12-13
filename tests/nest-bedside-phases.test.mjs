import assert from 'node:assert/strict'
import { test } from 'node:test'
import { installDomStub } from './helpers/dom-stub.mjs'
import { createBedsideLandscape, paintBedsideLandscape } from '../src/nest/bedside-landscape.ts'

function recordPaint(phase) {
  const calls = []
  const gradient = { addColorStop: (...args) => calls.push(['stop', ...args]) }
  const ctx = new Proxy({}, {
    set(target, key, value) { calls.push(['set', key, value === gradient ? 'gradient' : value]); target[key] = value; return true },
    get(target, key) {
      if (key in target) return target[key]
      return (...args) => {
        calls.push([key, ...args])
        if (key === 'createLinearGradient' || key === 'createRadialGradient') return gradient
      }
    },
  })
  paintBedsideLandscape(ctx, 512, 512, phase)
  return calls
}

test('four prebuilt phase textures retain day/night aliases within the old texture budget', () => {
  const restore = installDomStub()
  try {
    const landscape = createBedsideLandscape()
    assert.deepEqual(Object.keys(landscape.phases), ['dawn', 'day', 'dusk', 'night'])
    assert.equal(landscape.day, landscape.phases.day)
    assert.equal(landscape.night, landscape.phases.night)
    const maps = new Set(Object.values(landscape.phases))
    assert.equal(maps.size, 4)
    let texels = 0
    for (const map of maps) {
      assert.equal(map.isCanvasTexture, true)
      assert.equal(map.image.width, 512)
      assert.equal(map.image.height, 512)
      texels += map.image.width * map.image.height
    }
    assert.ok(texels <= 2 * 768 * 768)
    for (const map of maps) map.dispose()
  } finally { restore() }
})

test('legacy boolean painter inputs retain exact day and night drawing behavior', () => {
  assert.deepEqual(recordPaint(false), recordPaint('day'))
  assert.deepEqual(recordPaint(true), recordPaint('night'))
})

test('all four views have distinct palettes but retain identical mountain silhouette paths', () => {
  const paints = ['dawn', 'day', 'dusk', 'night'].map(recordPaint)
  const palette = (calls) => calls.filter(([name, key]) => name === 'stop' || name === 'set' && key === 'fillStyle')
  assert.equal(new Set(paints.map((calls) => JSON.stringify(palette(calls)))).size, 4)
  const paths = (calls) => calls.filter(([name]) => ['moveTo', 'lineTo', 'closePath'].includes(name))
  paints.slice(1).forEach((calls) => assert.deepEqual(paths(calls), paths(paints[0])))
  assert.equal(paints[3].filter(([name]) => name === 'arc').length, 1, 'moon appears only at night')
  paints.slice(0, 3).forEach((calls) => assert.equal(calls.filter(([name]) => name === 'arc').length, 0))
})

test('landscape factories own independent texture instances', () => {
  const restore = installDomStub()
  try {
    const a = createBedsideLandscape(), b = createBedsideLandscape()
    for (const phase of Object.keys(a.phases)) {
      assert.notEqual(a.phases[phase], b.phases[phase])
      assert.notEqual(a.phases[phase].image, b.phases[phase].image)
      a.phases[phase].dispose()
      b.phases[phase].dispose()
    }
  } finally { restore() }
})
