import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { getRenderBudget, getRenderPixelRatio, selectPreset } from '../src/nest/device-detection.ts'

const archive = '2e0098b'
const oldScene = execFileSync('git', ['show', `${archive}:src/nest/scene.ts`], { encoding: 'utf8' })
const oldPolicy = execFileSync('git', ['show', `${archive}:src/nest/device-detection.ts`], { encoding: 'utf8' })
assert.match(oldScene, /8_000_000/)
assert.match(oldScene, /Math\.min\(2\.5, Math\.max\(2, window\.devicePixelRatio \|\| 1\)\)/)
assert.match(oldPolicy, /isLowEnd\) return PERFORMANCE_PRESETS\.low/)

const cases = [
  { label: 'low-tier 1440x900', caps: { isLowEnd: true, isMobile: false, devicePixelRatio: 2 }, width: 1440, height: 900, maxTextureSize: 8192 },
  { label: 'medium-tier mobile 390x844', caps: { isLowEnd: false, isMobile: true, devicePixelRatio: 3 }, width: 390, height: 844, maxTextureSize: 8192 },
  { label: 'low-tier 3840x2160 edge-limited', caps: { isLowEnd: true, isMobile: false, devicePixelRatio: 2 }, width: 3840, height: 2160, maxTextureSize: 4096 },
  { label: 'high-tier 1440x900 (clarity floor unchanged)', caps: { isLowEnd: false, isMobile: false, devicePixelRatio: 1 }, width: 1440, height: 900, maxTextureSize: 8192 },
]

const results = cases.map(({ label, caps, width, height, maxTextureSize }) => {
  const area = width * height
  const device = { ...caps, maxTextureSize, supportsInstancing: true, maxAnisotropy: 1 }
  const oldRatio = Math.min(2.5, Math.max(2, caps.devicePixelRatio || 1), Math.sqrt(8_000_000 / area), maxTextureSize / Math.max(width, height))
  const oldPixels = area * oldRatio ** 2
  const ratio = getRenderPixelRatio(device, width, height, maxTextureSize)
  const newPixels = area * ratio ** 2
  return {
    label,
    preset: selectPreset(device).name,
    oldRatio,
    newRatio: ratio,
    oldPixels: Math.round(oldPixels),
    newPixels: Math.round(newPixels),
    pixelReductionPercent: Number(((1 - newPixels / oldPixels) * 100).toFixed(2)),
    budgetPixels: getRenderBudget(device).maxPixels,
  }
})

console.log(JSON.stringify({ archive, metric: 'CSS viewport area × DPR², policy ceiling only; not GPU memory or FPS', results }, null, 2))
