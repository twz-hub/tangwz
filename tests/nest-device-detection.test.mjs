import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  AdaptivePerformanceGovernor,
  PERFORMANCE_PRESETS,
  createPerformanceMonitor,
  getRenderBudget,
  getRenderPixelRatio,
  MAX_MONITOR_SAMPLES,
  selectPreset,
} from '../src/nest/device-detection.ts'

const caps = (overrides = {}) => ({
  isMobile: false,
  isLowEnd: false,
  maxTextureSize: 8192,
  supportsInstancing: true,
  maxAnisotropy: 16,
  devicePixelRatio: 2,
  ...overrides,
})

test('low end devices fall back to the low preset regardless of screen size', () => {
  const preset = selectPreset(caps({ isLowEnd: true }))
  assert.equal(preset.name, 'low')
  assert.equal(preset.config.postEffects, false)
  assert.equal(preset.config.dustParticleCount, 0)
})

test('mobile devices use the medium preset', () => {
  assert.equal(selectPreset(caps({ isMobile: true })).name, 'medium')
})

test('capable desktop devices use the high preset', () => {
  assert.equal(selectPreset(caps()).name, 'high')
})

test('render budgets deterministically cap per-tier drawing-buffer allocations', () => {
  const viewports = [[1440, 900], [390, 844], [812, 375], [3840, 2160]]
  for (const [name, overrides, maxPixels] of [
    ['low', { isLowEnd: true }, 2_000_000],
    ['medium', { isMobile: true }, 4_000_000],
    ['high', {}, 8_000_000],
  ]) {
    const device = caps(overrides)
    assert.equal(selectPreset(device).name, name)
    assert.equal(getRenderBudget(device).maxPixels, maxPixels)
    for (const [width, height] of viewports) {
      const ratio = getRenderPixelRatio(device, width, height, 8192)
      assert.ok(ratio > 0 && ratio <= getRenderBudget(device).maxDevicePixelRatio)
      assert.ok(width * height * ratio ** 2 <= maxPixels + 1e-6)
    }
  }
  assert.equal(getRenderPixelRatio(caps({ isLowEnd: true }), 100, 100, 64), 0.64,
    'allow a sub-1 ratio when the texture-edge ceiling requires it')
  assert.equal(getRenderPixelRatio(caps({ devicePixelRatio: 1 }), 500, 500), 2,
    'preserve the existing 2x supersampling floor for high-capability devices')
  assert.equal(getRenderPixelRatio(caps(), 0, 900), 1)
})

test('WebGL capability probe only reports instancing when WebGL2 or its extension supports it', async () => {
  const originalDocument = globalThis.document
  const originalWindow = globalThis.window
  const makeContext = ({ webgl2, extension }) => ({
    MAX_TEXTURE_SIZE: 1,
    getParameter: key => key === 1 ? 4096 : 8,
    getExtension: name => name === 'EXT_texture_filter_anisotropic' ? { MAX_TEXTURE_MAX_ANISOTROPY_EXT: 2 } : name === 'ANGLE_instanced_arrays' ? extension : null,
    ...(webgl2 ? { drawArraysInstanced() {} } : {}),
  })
  try {
    for (const { webgl2, extension, expected } of [
      { webgl2: true, extension: null, expected: true },
      { webgl2: false, extension: {}, expected: true },
      { webgl2: false, extension: null, expected: false },
    ]) {
      const context = makeContext({ webgl2, extension })
      globalThis.document = { createElement: () => ({ getContext: name => name === 'webgl2' && !webgl2 ? null : context }) }
      globalThis.window = { matchMedia: () => ({ matches: false }) }
      const isolated = await import(`../src/nest/device-detection.ts?webgl=${Number(webgl2)}-${Number(Boolean(extension))}`)
      assert.equal(isolated.detectDeviceCapabilities().supportsInstancing, expected)
    }
  } finally {
    if (originalDocument === undefined) delete globalThis.document
    else globalThis.document = originalDocument
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  }
})

test('every preset exposes a name matching its key and a config object', () => {
  for (const [key, preset] of Object.entries(PERFORMANCE_PRESETS)) {
    assert.equal(preset.name, key)
    assert.equal(typeof preset.config, 'object')
  }
})

test('the monitor reports instantaneous, average and minimum frame rates', () => {
  const monitor = createPerformanceMonitor({ sampleSize: 4 })
  monitor.update(1 / 60)
  monitor.update(1 / 30)
  monitor.update(1 / 120)
  assert.ok(Math.abs(monitor.fps - 120) < 1e-6)
  assert.equal(monitor.sampleCount, 3)
  assert.ok(Math.abs(monitor.minFps - 30) < 1e-6)
  assert.ok(monitor.avgFps > 30 && monitor.avgFps < 120)
})

test('the monitor ignores invalid deltas and can be reset', () => {
  const monitor = createPerformanceMonitor()
  monitor.update(0)
  monitor.update(-1)
  monitor.update(Number.NaN)
  assert.equal(monitor.sampleCount, 0)
  assert.equal(monitor.fps, 0)
  monitor.update(1 / 60)
  assert.equal(monitor.sampleCount, 1)
  monitor.reset()
  assert.equal(monitor.sampleCount, 0)
  assert.equal(monitor.minFps, 0)
})

test('the monitor clamps caller sample size to a deterministic memory ceiling', () => {
  const monitor = createPerformanceMonitor({ sampleSize: Number.MAX_SAFE_INTEGER })
  for (let i = 0; i < MAX_MONITOR_SAMPLES + 20; i++) monitor.update(1 / 60)
  assert.equal(monitor.sampleCount, MAX_MONITOR_SAMPLES)
  assert.ok(monitor.avgFps <= 60 + 1e-9)
})

test('the monitor keeps only the most recent samples inside the window', () => {
  const monitor = createPerformanceMonitor({ sampleSize: 2 })
  monitor.update(1 / 10)
  monitor.update(1 / 20)
  monitor.update(1 / 40)
  assert.equal(monitor.sampleCount, 2)
  assert.ok(Math.abs(monitor.avgFps - 2 / (1 / 20 + 1 / 40)) < 1e-6)
  assert.ok(Math.abs(monitor.minFps - 20) < 1e-6)
})

test('the governor downgrades only after the low frame rate streak is long enough', () => {
  const steps = []
  const governor = new AdaptivePerformanceGovernor(PERFORMANCE_PRESETS.high, {
    threshold: 40,
    requiredStreak: 3,
    onDowngrade: (step) => steps.push(step),
  })
  governor.update(20)
  governor.update(20)
  assert.equal(steps.length, 0)
  governor.update(20)
  assert.equal(steps.length, 1)
  assert.equal(steps[0].aoIntensity, 0.5)
  assert.equal(governor.currentPreset.config.aoIntensity, 0.5)
})

test('a recovered frame rate clears the streak without downgrading', () => {
  const steps = []
  const governor = new AdaptivePerformanceGovernor(PERFORMANCE_PRESETS.high, {
    threshold: 40,
    requiredStreak: 3,
    onDowngrade: (step) => steps.push(step),
  })
  governor.update(20)
  governor.update(20)
  governor.update(60)
  governor.update(20)
  governor.update(20)
  assert.equal(steps.length, 0)
  governor.update(20)
  assert.equal(steps.length, 1)
})

test('the governor steps down through the effect ladder one level at a time', () => {
  const steps = []
  const governor = new AdaptivePerformanceGovernor(PERFORMANCE_PRESETS.high, {
    threshold: 40,
    requiredStreak: 1,
    onDowngrade: (step) => steps.push(step),
  })
  for (let i = 0; i < 6; i++) governor.update(20)
  assert.equal(steps.length, 4)
  // 尘埃步骤在 postEffects 之前：关掉 postEffects 后尘埃被门控清零，再降尘埃就是空转的一级
  assert.equal(steps[0].aoIntensity, 0.5)
  assert.equal(steps[1].dustParticleCount, 40)
  assert.equal(steps[2].postEffects, false)
  assert.equal(steps[3].interactionMarkers, false)
})

test('the governor ignores invalid frame rates', () => {
  const steps = []
  const governor = new AdaptivePerformanceGovernor(PERFORMANCE_PRESETS.high, {
    threshold: 40,
    requiredStreak: 1,
    onDowngrade: (step) => steps.push(step),
  })
  governor.update(0)
  governor.update(Number.NaN)
  governor.update(-5)
  assert.equal(steps.length, 0)
})
