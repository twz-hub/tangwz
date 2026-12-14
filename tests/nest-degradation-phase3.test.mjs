import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { registerHooks } from 'node:module'
import * as THREE from 'three'
import { buildCat } from '../src/nest/build-cat.ts'
import { getRenderPixelRatio } from '../src/nest/device-detection.ts'
import { installDomStub } from './helpers/dom-stub.mjs'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const script = resolve(root, 'scripts/measure-nest-degradation-phase3.mjs')

test('phase-3 measurement compares exact f987691 policies and keeps rendering ceilings unchanged', async () => {
  const scratch = await mkdtemp(join(tmpdir(), 'nest-degradation-phase3-test-'))
  const output = join(scratch, 'report.json')
  try {
    await promisify(execFile)(process.execPath, [script, '--output', output], { cwd: root })
    const report = JSON.parse(await readFile(output, 'utf8'))
    assert.equal(report.baselineCommit, 'f987691372f85c9ec74d8e75a5c85a892ad3e079')
    assert.equal(report.currentSource, 'working tree src/nest/device-detection.ts')
    assert.match(report.method, /No WebGL draw, GPU timing, FPS, physical GPU memory/)
    for (const pair of Object.values(report.presetPolicyComparison)) {
      assert.deepEqual(pair.current.renderBudget, pair.baseline.renderBudget)
    }
    for (const pair of Object.values(report.drawingBufferPolicyCases)) {
      assert.equal(pair.current.ratio, pair.baseline.ratio)
      assert.equal(pair.current.drawingBufferPixelCeilingEstimate,
        pair.baseline.drawingBufferPixelCeilingEstimate)
    }
    assert.equal(report.tierResourcePolicyCases['low-desktop-fine-pointer'].shadowTexelPolicyReductionPercent, 93.75)
    assert.equal(report.tierResourcePolicyCases['low-mobile-coarse-pointer'].shadowTexelPolicyReductionPercent, 75)
    assert.equal(report.tierResourcePolicyCases['high-desktop-fine-pointer'].shadowTexelPolicyReductionPercent, 0)
    assert.equal(report.tierResourcePolicyCases['high-desktop-fine-pointer'].anisotropyPolicyReductionPercent, 0)
    assert.equal(report.tierResourcePolicyCases['medium-mobile-coarse-pointer'].anisotropyPolicyReductionPercent, 75)
    for (const [name, expected] of Object.entries({
      low: { shadowMapSize: 1024, maxAnisotropy: 1 },
      medium: { shadowMapSize: 2048, maxAnisotropy: 4 },
      high: { shadowMapSize: 4096, maxAnisotropy: 16 },
    })) assert.deepEqual(report.presetPolicyComparison[name].current.renderResourceBudget, expected)
    assert.equal(Object.keys(report.extremeFiniteViewportSafetyCases).length, 4)
    for (const result of Object.values(report.extremeFiniteViewportSafetyCases)) {
      assert.ok(Number.isFinite(result.ratio) && result.ratio > 0, 'JSON must preserve tiny usable DPRs')
      assert.ok(Number.isFinite(result.drawingBufferPixelCeilingEstimate))
      assert.ok(result.drawingBufferPixelCeilingEstimate <= result.maxPixels)
    }
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
})

test('current scene constructor wires tier ceilings and live renderer limits into shadows, textures and resize', async t => {
  const restoreDom = installDomStub()
  const cleanups = []
  const replace = (object, key, value) => {
    const original = Object.getOwnPropertyDescriptor(object, key)
    Object.defineProperty(object, key, { value, configurable: true, writable: true })
    cleanups.push(() => original ? Object.defineProperty(object, key, original) : delete object[key])
  }
  t.after(() => {
    cleanups.reverse().forEach(cleanup => cleanup())
    restoreDom()
  })
  const noop = () => {}
  replace(document, 'addEventListener', noop)
  replace(document, 'removeEventListener', noop)
  replace(window, 'clearTimeout', noop)
  replace(globalThis, 'cancelAnimationFrame', noop)
  replace(globalThis, 'requestAnimationFrame', () => 0)
  replace(window, 'devicePixelRatio', 2)

  // Real constructor, batching, controls and disposal; only WebGL output and
  // capability detection are substituted. This is not browser/GPU acceptance.
  const suffix = 'scene.ts?phase3-resource-wiring'
  const threeUrl = import.meta.resolve('three')
  const deviceUrl = new URL('../src/nest/device-detection.ts', import.meta.url).href
  const rendererFacade = `data:text/javascript,${encodeURIComponent(`
    export * from ${JSON.stringify(threeUrl)};
    export class WebGLRenderer {
      constructor({canvas}) { this.domElement=canvas; this.shadowMap={}; this.capabilities=canvas.rendererLimits; }
      setClearColor() {} render(scene) { scene.updateMatrixWorld(true); } dispose() {}
      setPixelRatio(value) { this.pixelRatio=value; } setSize(width,height) { this.size=[width,height]; }
      getPixelRatio() { return this.pixelRatio; } getSize(target) { return target.set(...this.size); }
    }
  `)}`
  let activeCaps
  const deviceFacade = `data:text/javascript,${encodeURIComponent(`
    export * from ${JSON.stringify(deviceUrl)};
    export const detectDeviceCapabilities = () => window.phase3DeviceCapabilities();
  `)}`
  replace(window, 'phase3DeviceCapabilities', () => activeCaps)
  const hooks = registerHooks({ resolve(specifier, context, next) {
    if (context.parentURL?.endsWith(suffix)) {
      if (specifier === 'three') return { url: rendererFacade, shortCircuit: true }
      if (specifier === './device-detection.ts') return { url: deviceFacade, shortCircuit: true }
    }
    return next(specifier, context)
  } })
  let NestScene
  try { ({ NestScene } = await import(`../src/nest/${suffix}`)) }
  finally { hooks.deregister() }

  for (const scenario of [
    { name: 'low fine pointer', isLowEnd: true, coarse: false, shadow: 1024, anisotropy: 1 },
    { name: 'low coarse pointer', isLowEnd: true, isMobile: true, coarse: true, shadow: 1024, anisotropy: 1 },
    { name: 'medium coarse pointer', isMobile: true, coarse: true, shadow: 2048, anisotropy: 4 },
    { name: 'high fine pointer', shadow: 4096, anisotropy: 16 },
    { name: 'high renderer limited', textureLimit: 512, anisotropyLimit: 2, shadow: 512, anisotropy: 2 },
  ]) {
    activeCaps = { isMobile: false, isLowEnd: false, maxTextureSize: 8192, maxAnisotropy: 16,
      supportsInstancing: true, devicePixelRatio: 2,
      ...(scenario.isLowEnd ? { isLowEnd: true } : {}), ...(scenario.isMobile ? { isMobile: true } : {}) }
    replace(window, 'matchMedia', query => ({ matches: query.includes('coarse') ? Boolean(scenario.coarse) : false,
      addEventListener: noop, removeEventListener: noop }))
    const textureLimit = scenario.textureLimit ?? 8192
    const canvas = { style: {}, ownerDocument: document, clientWidth: 800, clientHeight: 600,
      addEventListener: noop, removeEventListener: noop,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
      rendererLimits: { maxTextureSize: textureLimit, getMaxAnisotropy: () => scenario.anisotropyLimit ?? 16 } }
    const scene = new NestScene(canvas, true, buildCat)
    try {
      assert.deepEqual(scene.key.shadow.mapSize.toArray(), [scenario.shadow, scenario.shadow], scenario.name)
      const textures = new Set([...scene.decor.tvMaps, ...scene.decor.artworks.map(({ map }) => map),
        ...Object.values(scene.room.bedsideLandscape.phases)])
      scene.scene.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          if (material.map instanceof THREE.Texture) textures.add(material.map)
        }
      })
      assert.ok(textures.size > 0)
      for (const texture of textures) assert.equal(texture.anisotropy, scenario.anisotropy, scenario.name)
      scene.resize(1440, 900)
      assert.equal(scene.renderer.pixelRatio, getRenderPixelRatio(activeCaps, 1440, 900, textureLimit), scenario.name)
      assert.deepEqual(scene.renderer.size, [1440, 900])
      const before = scene.renderer.pixelRatio
      const camera = scene.camera.position.clone()
      assert.equal(scene.degradeMobileRendering(), Boolean(scenario.isMobile))
      assert.equal(scene.renderer.pixelRatio, before * (scenario.isMobile ? .75 : 1))
      assert.deepEqual(scene.camera.position, camera, 'sampling fallback never resets viewpoint')
      assert.equal(scene.degradeMobileRendering(), false, 'fallback is one-way and idempotent')
      scene.resize(390, 844)
      assert.equal(scene.renderer.pixelRatio, getRenderPixelRatio(activeCaps, 390, 844, textureLimit) * (scenario.isMobile ? .75 : 1))
    } finally { scene.dispose() }
    assert.equal(scene.disposed, true)
  }
})
