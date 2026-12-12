import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const archive = 'f987691372f85c9ec74d8e75a5c85a892ad3e079'
const defaultOutput = resolve(root, 'output/nest-degradation-phase3-20261212/phase3.json')

function gitShow(path) {
  return execFileSync('git', ['show', `${archive}:${path}`], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

function archivedSceneLimits(sceneSource) {
  assert.match(sceneSource,
    /window\.matchMedia\('\(pointer: coarse\)'\)\.matches \? 2048 : 4096/,
    'archive must expose the pre-phase-3 coarse/fine shadow policy')
  assert.match(sceneSource, /Math\.min\(16, this\.renderer\.capabilities\.getMaxAnisotropy\(\)\)/,
    'archive must expose the pre-phase-3 anisotropy policy')
  return { coarseShadowMapSize: 2048, fineShadowMapSize: 4096, maxAnisotropy: 16 }
}

function device(overrides = {}) {
  return {
    isMobile: false,
    isLowEnd: false,
    maxTextureSize: 8192,
    supportsInstancing: true,
    maxAnisotropy: 16,
    devicePixelRatio: 2,
    ...overrides,
  }
}

function summarizePreset(module, name, caps) {
  const preset = module.selectPreset(caps)
  const config = preset.config
  const flags = Object.values(config).filter(value => typeof value === 'boolean')
  return {
    selectedPreset: preset.name,
    configEntryCount: Object.keys(config).length,
    enabledBooleanFeatureCount: flags.filter(Boolean).length,
    disabledBooleanFeatureCount: flags.filter(value => !value).length,
    renderBudget: module.getRenderBudget(caps),
    ...(module.getRenderResourceBudget ? {
      renderResourceBudget: module.getRenderResourceBudget(caps),
    } : {}),
  }
}

const pixelCases = [
  { name: 'low-1x1', caps: { isLowEnd: true }, width: 1, height: 1, texture: 2048 },
  { name: 'low-desktop-1440x900', caps: { isLowEnd: true }, width: 1440, height: 900, texture: 8192 },
  { name: 'medium-mobile-390x844', caps: { isMobile: true }, width: 390, height: 844, texture: 8192 },
  { name: 'low-4k-texture-limited', caps: { isLowEnd: true }, width: 3840, height: 2160, texture: 4096 },
  { name: 'high-desktop-1440x900', caps: {}, width: 1440, height: 900, texture: 8192 },
  { name: 'high-small-viewport-dpr1', caps: { devicePixelRatio: 1 }, width: 100, height: 100, texture: 8192 },
]

// Baseline arithmetic can overflow width × height here. These cases validate
// current safety, separately from the unchanged ordinary-viewport comparison.
const extremePixelCases = [
  { name: 'low-extreme-square', caps: { isLowEnd: true }, width: 1e308, height: 1e308, texture: 8192 },
  { name: 'medium-max-finite-square', caps: { isMobile: true }, width: Number.MAX_VALUE, height: Number.MAX_VALUE, texture: 8192 },
  { name: 'high-extreme-wide', caps: {}, width: Number.MAX_VALUE, height: 1, texture: 8192 },
  { name: 'low-tiny-square', caps: { isLowEnd: true }, width: Number.MIN_VALUE, height: Number.MIN_VALUE, texture: 1 },
]

function measurePixelCase(module, scenario) {
  const caps = device({ ...scenario.caps, maxTextureSize: scenario.texture })
  const ratio = module.getRenderPixelRatio(caps, scenario.width, scenario.height, scenario.texture)
  const bufferWidth = scenario.width * ratio
  const bufferHeight = scenario.height * ratio
  const estimatedBufferPixels = bufferWidth * bufferHeight
  const budget = module.getRenderBudget(caps)
  assert.ok(ratio > 0 && Number.isFinite(ratio), `${scenario.name} ratio must be usable`)
  assert.ok(bufferWidth <= scenario.texture + 1e-6 && bufferHeight <= scenario.texture + 1e-6,
    `${scenario.name} must respect the texture-edge ceiling`)
  assert.ok(estimatedBufferPixels <= budget.maxPixels + 1e-5,
    `${scenario.name} must respect the tier pixel ceiling`)
  return {
    preset: module.selectPreset(caps).name,
    cssViewport: [scenario.width, scenario.height],
    maxTextureSize: scenario.texture,
    ratio: Number(ratio.toPrecision(12)),
    drawingBufferPixelCeilingEstimate: Math.round(estimatedBufferPixels),
    maxPixels: budget.maxPixels,
  }
}

function measureResourceScenario(current, legacy, scenario) {
  const caps = device(scenario.caps)
  const selectedPreset = current.selectPreset(caps).name
  const textureCap = Math.min(caps.maxTextureSize, scenario.maxTextureSize)
  const legacyShadowEdge = Math.min(textureCap,
    scenario.coarsePointer ? legacy.coarseShadowMapSize : legacy.fineShadowMapSize)
  const legacyAnisotropy = Math.min(legacy.maxAnisotropy, caps.maxAnisotropy)
  const resourceBudget = current.getRenderResourceBudget(caps, {
    maxTextureSize: textureCap,
    maxAnisotropy: caps.maxAnisotropy,
  })
  const legacyShadowTexels = legacyShadowEdge ** 2
  const currentShadowTexels = resourceBudget.shadowMapSize ** 2
  return {
    selectedPreset,
    maxTextureSize: textureCap,
    legacy: {
      shadowMapEdgePolicyTexels: legacyShadowEdge,
      squareShadowTexelCountPolicy: legacyShadowTexels,
      anisotropyCeiling: legacyAnisotropy,
    },
    current: {
      shadowMapEdgePolicyTexels: resourceBudget.shadowMapSize,
      squareShadowTexelCountPolicy: currentShadowTexels,
      anisotropyCeiling: resourceBudget.maxAnisotropy,
    },
    shadowTexelPolicyReductionPercent: Number(((1 - currentShadowTexels / legacyShadowTexels) * 100).toFixed(2)),
    anisotropyPolicyReductionPercent: Number(((1 - resourceBudget.maxAnisotropy / legacyAnisotropy) * 100).toFixed(2)),
  }
}

async function main(args) {
  let outputPath = defaultOutput
  if (args.length) {
    assert.equal(args.length, 2, 'Usage: node scripts/measure-nest-degradation-phase3.mjs [--output FILE]')
    assert.equal(args[0], '--output', 'Usage: node scripts/measure-nest-degradation-phase3.mjs [--output FILE]')
    outputPath = resolve(args[1])
  }
  const baselineCommit = execFileSync('git', ['rev-parse', `${archive}^{commit}`], {
    cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
  const scratch = await mkdtemp(resolve(tmpdir(), 'nest-degradation-phase3-'))
  let report
  try {
    await writeFile(resolve(scratch, 'device-detection.ts'), gitShow('src/nest/device-detection.ts'))
    await writeFile(resolve(scratch, 'types.ts'), gitShow('src/nest/types.ts'))
    const archivedScene = gitShow('src/nest/scene.ts')
    const legacyResources = archivedSceneLimits(archivedScene)
    const baseline = await import(pathToFileURL(resolve(scratch, 'device-detection.ts')).href)
    const current = await import(pathToFileURL(resolve(root, 'src/nest/device-detection.ts')).href)
    assert.equal(typeof current.getRenderResourceBudget, 'function', 'phase 3 resource policy must be available')

    const tiers = {
      low: device({ isLowEnd: true }),
      medium: device({ isMobile: true }),
      high: device(),
    }
    const presets = Object.fromEntries(Object.entries(tiers).map(([name, caps]) => [name, {
      baseline: summarizePreset(baseline, name, caps),
      current: summarizePreset(current, name, caps),
    }]))
    for (const [name, pair] of Object.entries(presets)) {
      assert.deepEqual(pair.current.renderBudget, pair.baseline.renderBudget,
        `${name} drawing-buffer budget must not be relaxed or silently changed`)
      assert.deepEqual(current.selectPreset(tiers[name]), baseline.selectPreset(tiers[name]),
        `${name} feature policy must stay unchanged`)
      assert.deepEqual(pair.current.renderResourceBudget, {
        low: { shadowMapSize: 1024, maxAnisotropy: 1 },
        medium: { shadowMapSize: 2048, maxAnisotropy: 4 },
        high: { shadowMapSize: 4096, maxAnisotropy: 16 },
      }[name], `${name} resource ceilings must match phase-3 policy`)
    }

    const pixels = Object.fromEntries(pixelCases.map(scenario => [scenario.name, {
      baseline: measurePixelCase(baseline, scenario),
      current: measurePixelCase(current, scenario),
    }]))
    for (const [name, pair] of Object.entries(pixels)) {
      assert.equal(pair.current.ratio, pair.baseline.ratio, `${name} sampling policy must stay unchanged`)
      assert.equal(pair.current.drawingBufferPixelCeilingEstimate, pair.baseline.drawingBufferPixelCeilingEstimate,
        `${name} drawing-buffer pixel ceiling must stay unchanged`)
    }

    const resourceScenarios = [
      { name: 'low-desktop-fine-pointer', caps: { isLowEnd: true }, coarsePointer: false, maxTextureSize: 8192 },
      { name: 'low-mobile-coarse-pointer', caps: { isLowEnd: true, isMobile: true }, coarsePointer: true, maxTextureSize: 8192 },
      { name: 'medium-mobile-coarse-pointer', caps: { isMobile: true }, coarsePointer: true, maxTextureSize: 8192 },
      { name: 'high-desktop-fine-pointer', caps: {}, coarsePointer: false, maxTextureSize: 8192 },
      { name: 'high-live-renderer-limited', caps: {}, coarsePointer: false, maxTextureSize: 512 },
      { name: 'medium-supported-anisotropy-2', caps: { isMobile: true, maxAnisotropy: 2 }, coarsePointer: true, maxTextureSize: 8192 },
    ]
    const resources = Object.fromEntries(resourceScenarios.map(scenario => [scenario.name,
      measureResourceScenario(current, legacyResources, scenario)]))
    assert.equal(resources['low-desktop-fine-pointer'].shadowTexelPolicyReductionPercent, 93.75)
    assert.equal(resources['low-mobile-coarse-pointer'].shadowTexelPolicyReductionPercent, 75)
    assert.equal(resources['high-desktop-fine-pointer'].shadowTexelPolicyReductionPercent, 0)
    assert.equal(resources['high-desktop-fine-pointer'].anisotropyPolicyReductionPercent, 0)
    assert.equal(resources['medium-mobile-coarse-pointer'].anisotropyPolicyReductionPercent, 75)
    for (const [name, pair] of Object.entries(resources)) {
      assert.ok(pair.current.shadowMapEdgePolicyTexels <= pair.legacy.shadowMapEdgePolicyTexels,
        `${name} shadow ceiling must not be relaxed`)
      assert.ok(pair.current.anisotropyCeiling <= pair.legacy.anisotropyCeiling,
        `${name} anisotropy ceiling must not be relaxed`)
    }
    const extremePixels = Object.fromEntries(extremePixelCases.map(scenario => [scenario.name,
      measurePixelCase(current, scenario)]))

    report = {
      schemaVersion: 1,
      baselineCommit,
      currentSource: 'working tree src/nest/device-detection.ts',
      method: 'Deterministic configuration, preset feature-flag counts, policy texel counts and CSS viewport × selected DPR arithmetic; reported DPR is rounded to 12 significant digits. Extreme finite viewports are current-only safety cases, not unchanged-baseline claims. No WebGL draw, GPU timing, FPS, physical GPU memory, device benchmark or real transfer measurement.',
      baselineSceneResourcePolicy: legacyResources,
      presetPolicyComparison: presets,
      drawingBufferPolicyCases: pixels,
      extremeFiniteViewportSafetyCases: extremePixels,
      tierResourcePolicyCases: resources,
    }
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
  await mkdir(dirname(outputPath), { recursive: true })
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`)
  process.stdout.write(`${JSON.stringify({ output: outputPath, ...report }, null, 2)}\n`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main(process.argv.slice(2))
}
