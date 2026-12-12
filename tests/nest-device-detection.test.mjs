import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  AdaptivePerformanceGovernor,
  PERFORMANCE_PRESETS,
  createPerformanceMonitor,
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
