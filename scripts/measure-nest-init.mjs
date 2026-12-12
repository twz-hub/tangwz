import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { registerHooks } from 'node:module'
import { dirname, relative, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { pathToFileURL } from 'node:url'
import * as THREE from 'three'
import { installDomStub } from '../tests/helpers/dom-stub.mjs'
import { FrameMetrics, summarizeMilliseconds } from '../src/nest/frame-metrics.ts'

const TEXTURE_SLOTS = [
  'map', 'alphaMap', 'aoMap', 'bumpMap', 'displacementMap', 'emissiveMap',
  'envMap', 'lightMap', 'metalnessMap', 'normalMap', 'roughnessMap',
  'specularMap', 'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap',
  'sheenColorMap', 'sheenRoughnessMap', 'transmissionMap', 'thicknessMap',
  'iridescenceMap', 'iridescenceThicknessMap', 'anisotropyMap',
  'specularIntensityMap', 'specularColorMap', 'matcap', 'gradientMap',
]

const MAX_SAMPLES = 100
const MAX_WARMUP = 50
const FIXED_TIMESTAMP_MS = new Date(2026, 11, 12, 16, 30, 0, 0).getTime()

export function parseBoundedInteger(raw, name, min, max) {
  if (typeof raw === 'string' && raw.trim() === '') {
    throw new RangeError(`Invalid ${name}: empty value (expected integer in [${min}, ${max}])`)
  }
  const value = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`Invalid ${name}: ${raw} (expected finite integer in [${min}, ${max}])`)
  }
  return value
}

function createDeterministicRandom(seed = 0x5f3759df) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function parseArgs(argv) {
  const args = {
    samples: 9,
    warmup: 2,
    json: false,
    out: null,
    compare: null,
    nestDir: resolve('src/nest'),
    frames: 180,
  }
  const nextValue = (flag, index) => {
    const val = argv[index + 1]
    if (val === undefined) throw new Error(`Missing value for ${flag}`)
    return val
  }
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]
    if (token === '--samples') args.samples = parseBoundedInteger(nextValue(token, i++), '--samples', 1, MAX_SAMPLES)
    else if (token === '--warmup') args.warmup = parseBoundedInteger(nextValue(token, i++), '--warmup', 0, MAX_WARMUP)
    else if (token === '--frames') args.frames = parseBoundedInteger(nextValue(token, i++), '--frames', 1, 600)
    else if (token === '--json') args.json = true
    else if (token === '--out') args.out = resolve(nextValue(token, i++))
    else if (token === '--compare') args.compare = resolve(nextValue(token, i++))
    else if (token === '--nest-dir') args.nestDir = resolve(nextValue(token, i++))
    else throw new Error(`Unknown argument: ${token}`)
  }
  return args
}

function summarize(values) {
  return summarizeMilliseconds(values)
}

function geometryTriangles(geometry) {
  if (!geometry) return 0
  if (geometry.index) return Math.floor(geometry.index.count / 3)
  const pos = geometry.getAttribute('position')
  return pos ? Math.floor(pos.count / 3) : 0
}

function geometryBytes(geometry) {
  if (!geometry) return 0
  let bytes = geometry.index?.array?.byteLength ?? 0
  for (const attr of Object.values(geometry.attributes)) {
    bytes += attr?.array?.byteLength ?? 0
  }
  return bytes
}

function textureBytes(texture) {
  const image = texture?.image
  if (!image) return { baseBytes: 0, mipBytes: 0, width: 0, height: 0 }
  const width = Number(image.width) || 0
  const height = Number(image.height) || 0
  let baseBytes = 0
  if (image.data && typeof image.data.byteLength === 'number') {
    baseBytes = image.data.byteLength
  } else if (width > 0 && height > 0) {
    baseBytes = width * height * 4
  }
  const hasMipmaps = texture.generateMipmaps !== false && !(texture instanceof THREE.DataTexture && !texture.generateMipmaps)
  const mipBytes = hasMipmaps ? Math.ceil(baseBytes * 4 / 3) : baseBytes
  return { baseBytes, mipBytes, width, height }
}

function isObjectVisibleInHierarchy(object) {
  let cursor = object
  while (cursor) {
    if (!cursor.visible) return false
    cursor = cursor.parent
  }
  return true
}

function collectGraphStats(root, { extraTextures = [], visibleOnly = false } = {}) {
  const geometries = new Set()
  const materials = new Set()
  const textures = new Set(extraTextures.filter((t) => t instanceof THREE.Texture))
  const materialTypes = {}
  const drawByKind = {
    mesh: 0,
    instancedMesh: 0,
    instancedInstances: 0,
    line: 0,
    points: 0,
    sprite: 0,
  }
  let sceneNodes = 0
  let batchMeshes = 0
  let renderedTriangles = 0

  root.traverse((object) => {
    if (visibleOnly && !isObjectVisibleInHierarchy(object)) return
    sceneNodes++

    const isInstanced = object instanceof THREE.InstancedMesh
    const isMesh = object instanceof THREE.Mesh
    const isLine = object instanceof THREE.Line
    const isPoints = object instanceof THREE.Points
    const isSprite = object instanceof THREE.Sprite

    if (isInstanced) {
      drawByKind.instancedMesh++
      drawByKind.instancedInstances += object.count
    } else if (isMesh) {
      drawByKind.mesh++
      if (object.name === 'nest-static-batch') batchMeshes++
    } else if (isLine) {
      drawByKind.line++
    } else if (isPoints) {
      drawByKind.points++
    } else if (isSprite) {
      drawByKind.sprite++
    }

    const meshLike = object
    if (!isSprite && meshLike.geometry instanceof THREE.BufferGeometry) {
      geometries.add(meshLike.geometry)
      const tris = geometryTriangles(meshLike.geometry)
      if (isInstanced) renderedTriangles += tris * object.count
      else if (isMesh) renderedTriangles += tris
    }

    if (meshLike.material) {
      const list = Array.isArray(meshLike.material) ? meshLike.material : [meshLike.material]
      for (const material of list) {
        if (!(material instanceof THREE.Material)) continue
        if (!materials.has(material)) {
          materials.add(material)
          const typeName = material.type || material.constructor?.name || 'Material'
          materialTypes[typeName] = (materialTypes[typeName] ?? 0) + 1
        }
        const record = material
        for (const slot of TEXTURE_SLOTS) {
          const tex = record[slot]
          if (tex instanceof THREE.Texture) textures.add(tex)
        }
      }
    }
  })

  let uniqueGeometryTriangles = 0
  let totalGeometryBytes = 0
  for (const geometry of geometries) {
    uniqueGeometryTriangles += geometryTriangles(geometry)
    totalGeometryBytes += geometryBytes(geometry)
  }

  let textureBaseBytes = 0
  let textureMipBytes = 0
  const textureSizes = []
  for (const tex of textures) {
    const info = textureBytes(tex)
    textureBaseBytes += info.baseBytes
    textureMipBytes += info.mipBytes
    textureSizes.push({
      name: tex.name || `${info.width}x${info.height}`,
      width: info.width,
      height: info.height,
      baseBytes: info.baseBytes,
      mipBytes: info.mipBytes,
    })
  }
  const sortedMaterialTypes = Object.fromEntries(
    Object.entries(materialTypes).sort(([a], [b]) => a.localeCompare(b)),
  )
  textureSizes.sort((a, b) => (b.baseBytes - a.baseBytes) || a.name.localeCompare(b.name))

  const drawObjects = drawByKind.mesh + drawByKind.instancedMesh + drawByKind.line + drawByKind.points + drawByKind.sprite
  return {
    sceneNodes,
    drawObjects,
    batchMeshes,
    drawByKind,
    renderedTriangles,
    uniqueGeometryTriangles,
    uniqueGeometries: geometries.size,
    geometryBytes: totalGeometryBytes,
    uniqueMaterials: materials.size,
    materialTypes: sortedMaterialTypes,
    uniqueTextures: textures.size,
    textureBaseBytes,
    textureMipBytes,
    topTextures: textureSizes.slice(0, 8),
  }
}

async function computeSourceFingerprint(nestDir) {
  const files = (await readdir(nestDir))
    .filter((file) => file.endsWith('.ts'))
    .sort((a, b) => a.localeCompare(b))
  const hash = createHash('sha256')
  for (const file of files) {
    const content = await readFile(resolve(nestDir, file), 'utf8')
    hash.update(file)
    hash.update('\0')
    hash.update(content)
    hash.update('\0')
  }
  return {
    fileCount: files.length,
    sha256: hash.digest('hex').slice(0, 16),
  }
}

function installSceneRuntimeStubs() {
  const cleanups = []
  const replace = (object, key, value) => {
    const previous = Object.getOwnPropertyDescriptor(object, key)
    Object.defineProperty(object, key, { value, writable: true, configurable: true })
    cleanups.push(() => previous ? Object.defineProperty(object, key, previous) : delete object[key])
  }
  const RealDate = Date
  replace(globalThis, 'Date', class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [FIXED_TIMESTAMP_MS]))
    }
    static now() {
      return FIXED_TIMESTAMP_MS
    }
  })
  replace(Math, 'random', createDeterministicRandom())
  const noop = () => {}
  replace(window, 'matchMedia', () => ({ matches: false, addEventListener: noop, removeEventListener: noop }))
  replace(window, 'clearTimeout', noop)
  replace(window, 'setTimeout', () => 0)
  replace(document, 'addEventListener', noop)
  replace(document, 'removeEventListener', noop)
  replace(globalThis, 'cancelAnimationFrame', noop)
  replace(globalThis, 'requestAnimationFrame', () => 0)
  const canvas = {
    style: {},
    ownerDocument: document,
    clientWidth: 800,
    clientHeight: 600,
    addEventListener: noop,
    removeEventListener: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  }
  return {
    canvas,
    RealDate,
    restore() {
      cleanups.reverse().forEach((fn) => fn())
    },
  }
}

async function loadNestModules(nestDir) {
  const threeUrl = import.meta.resolve('three')
  const facade = `data:text/javascript,${encodeURIComponent(`
    export * from ${JSON.stringify(threeUrl)};
    export class WebGLRenderer {
      constructor({ canvas }) {
        this.domElement = canvas;
        this.shadowMap = {};
        this.capabilities = { maxTextureSize: 4096, getMaxAnisotropy: () => 8 };
      }
      setClearColor() {}
      setPixelRatio() {}
      setSize() {}
      render() {}
      dispose() {}
    }
  `)}`
  const sceneUrl = pathToFileURL(resolve(nestDir, 'scene.ts')).href
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === 'three') {
        return { url: context.parentURL?.startsWith(sceneUrl) ? facade : threeUrl, shortCircuit: true }
      }
      // Archived sources need not contain node_modules. Both trees use the same
      // installed Three version and current measurement harness for comparability.
      if (specifier.startsWith('three/')) return next(specifier, { ...context, parentURL: import.meta.url })
      return next(specifier, context)
    },
  })
  try {
    const [
      { buildCat },
      { buildHouse },
      { buildRoom },
      { buildRoomDecor },
      { batchStaticMeshes },
      { TrackedResources },
      { NestScene },
      { EnhancedNestScene },
    ] = await Promise.all([
      import(pathToFileURL(resolve(nestDir, 'build-cat.ts')).href),
      import(pathToFileURL(resolve(nestDir, 'build-house.ts')).href),
      import(pathToFileURL(resolve(nestDir, 'build-room.ts')).href),
      import(pathToFileURL(resolve(nestDir, 'build-room-decor.ts')).href),
      import(pathToFileURL(resolve(nestDir, 'batch-static.ts')).href),
      import(pathToFileURL(resolve(nestDir, 'resource-manager.ts')).href),
      import(`${sceneUrl}?measure-nest-init`),
      import(`${pathToFileURL(resolve(nestDir, 'enhanced-scene.ts')).href}?measure-nest-init`),
    ])
    return { buildCat, buildHouse, buildRoom, buildRoomDecor, batchStaticMeshes, TrackedResources, NestScene, EnhancedNestScene }
  } finally {
    hooks.deregister()
  }
}

function measureStage(warmup, samples, fn) {
  const times = []
  for (let i = 0; i < warmup + samples; i++) {
    const t0 = performance.now()
    const cleanup = fn()
    const elapsed = performance.now() - t0
    if (typeof cleanup === 'function') cleanup()
    if (i >= warmup) times.push(elapsed)
  }
  return summarize(times)
}

function disposeGraph(root, extraTextures = []) {
  const resources = new Set()
  const materials = new Set()
  const textures = new Set(extraTextures)
  root.traverse((obj) => {
    const mesh = obj
    if (!obj.isSprite && mesh.geometry) resources.add(mesh.geometry)
    if (mesh.material) {
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        materials.add(m)
        for (const slot of TEXTURE_SLOTS) {
          if (m[slot] instanceof THREE.Texture) textures.add(m[slot])
        }
      }
    }
    if (obj instanceof THREE.InstancedMesh) obj.dispose()
  })
  textures.forEach((t) => t.dispose())
  materials.forEach((m) => m.dispose())
  resources.forEach((g) => g.dispose())
}

// This deliberately calls the production frame path, with a no-op renderer and
// fixed synthetic timestamps. CPU includes simulation/controls, never GPU work.
export function measureFrameSimulation(EnhancedNestScene, buildCat, canvas, { samples, warmup, frames }) {
  const cases = {}
  const intervalsMs = [1000 / 60, 1000 / 60, 1000 / 60, 1000 / 30, 80]
  for (const [name, view, mode, reduced] of [
    ['courtyard', 'far', 'overview', false],
    ['roomOverview', 'inside', 'overview', false],
    ['roomWalk', 'inside', 'walk', false],
    ['reducedRoom', 'inside', 'overview', true],
  ]) {
    const totals = []
    const metrics = new FrameMetrics(samples * frames)
    for (let run = 0; run < warmup + samples; run++) {
      const enhanced = new EnhancedNestScene(canvas, reduced, buildCat, () => {}, { autoConfig: false, adaptivePerformance: false })
      const nest = enhanced.getNestScene()
      try {
        nest.applyView(view, mode, 'entry')
        enhanced.start()
        let timestamp = 1000
        // Prime outside measurements: first/restored frame has no raw interval.
        nest.renderFrame(timestamp)
        let total = 0
        for (let frame = 0; frame < frames; frame++) {
          timestamp += intervalsMs[frame % intervalsMs.length]
          const start = performance.now()
          nest.renderFrame(timestamp)
          const cpuMs = performance.now() - start
          total += cpuMs
          if (run >= warmup) metrics.record(nest.getFrameInterval(), cpuMs)
        }
        if (run >= warmup) totals.push(total)
      } finally {
        enhanced.dispose()
      }
    }
    cases[name] = { ...metrics.snapshot(), totalCpuPerRunMs: summarize(totals) }
  }
  return {
    framesPerRun: frames,
    runs: samples,
    warmupRuns: warmup,
    syntheticIntervalsMs: intervalsMs,
    adaptivePerformance: false,
    cases,
  }
}

function collectExtraTextures(decor) {
  return [
    ...decor.tvMaps,
    ...decor.artworks.map(({ map }) => map),
    ...Object.values(decor.windowPhaseMaps),
  ]
}

function formatCompare(baseline, current) {
  const delta = (a, b) => {
    const diff = b - a
    const pct = a === 0 ? 0 : (diff / a) * 100
    return { baseline: a, current: b, diff: Number(diff.toFixed(3)), pct: Number(pct.toFixed(2)) }
  }
  return {
    timingMedianMs: {
      buildCat: delta(baseline.timings.buildCat.medianMs, current.timings.buildCat.medianMs),
      buildHouse: delta(baseline.timings.buildHouse.medianMs, current.timings.buildHouse.medianMs),
      buildRoom: delta(baseline.timings.buildRoom.medianMs, current.timings.buildRoom.medianMs),
      buildRoomDecor: delta(baseline.timings.buildRoomDecor.medianMs, current.timings.buildRoomDecor.medianMs),
      batchRoom: delta(baseline.timings.batchRoom.medianMs, current.timings.batchRoom.medianMs),
      batchHouse: delta(baseline.timings.batchHouse.medianMs, current.timings.batchHouse.medianMs),
      nestSceneInit: delta(baseline.timings.nestSceneInit.medianMs, current.timings.nestSceneInit.medianMs),
      enhancedSceneInit: delta(baseline.timings.enhancedSceneInit.medianMs, current.timings.enhancedSceneInit.medianMs),
      trackedResourcesCycle: delta(baseline.timings.trackedResourcesCycle.medianMs, current.timings.trackedResourcesCycle.medianMs),
    },
    frameCpuMedianMs: Object.fromEntries(Object.entries(current.frameSimulation?.cases ?? {}).map(([name, value]) => [
      name, baseline.frameSimulation?.cases?.[name]
        ? delta(baseline.frameSimulation.cases[name].cpuMs.medianMs, value.cpuMs.medianMs)
        : null,
    ])),
    afterBatchAll: {
      drawObjects: delta(baseline.sceneStats.afterBatch.all.drawObjects, current.sceneStats.afterBatch.all.drawObjects),
      renderedTriangles: delta(baseline.sceneStats.afterBatch.all.renderedTriangles, current.sceneStats.afterBatch.all.renderedTriangles),
      uniqueGeometries: delta(baseline.sceneStats.afterBatch.all.uniqueGeometries, current.sceneStats.afterBatch.all.uniqueGeometries),
      uniqueMaterials: delta(baseline.sceneStats.afterBatch.all.uniqueMaterials, current.sceneStats.afterBatch.all.uniqueMaterials),
      uniqueTextures: delta(baseline.sceneStats.afterBatch.all.uniqueTextures, current.sceneStats.afterBatch.all.uniqueTextures),
      textureBaseBytes: delta(baseline.sceneStats.afterBatch.all.textureBaseBytes, current.sceneStats.afterBatch.all.textureBaseBytes),
    },
  }
}

export async function runMeasurement(options = {}) {
  const args = {
    samples: parseBoundedInteger(options.samples ?? 9, 'samples', 1, MAX_SAMPLES),
    warmup: parseBoundedInteger(options.warmup ?? 2, 'warmup', 0, MAX_WARMUP),
    nestDir: resolve(options.nestDir ?? 'src/nest'),
    frames: parseBoundedInteger(options.frames ?? 180, 'frames', 1, 600),
  }
  const restoreDom = installDomStub()
  const runtime = installSceneRuntimeStubs()
  try {
    const fingerprint = await computeSourceFingerprint(args.nestDir)
    const mod = await loadNestModules(args.nestDir)
    const { buildCat, buildHouse, buildRoom, buildRoomDecor, batchStaticMeshes, TrackedResources, NestScene, EnhancedNestScene } = mod

    // 1. Structural stats before & after batching
    const rootBefore = new THREE.Scene()
    const house = buildHouse()
    const room = buildRoom(buildCat, 'high')
    const decor = buildRoomDecor(room.bedsideLandscape)
    room.group.add(decor.group)
    rootBefore.add(house.group, room.group)
    const extraTextures = collectExtraTextures(decor)

    const beforeAll = collectGraphStats(rootBefore, { extraTextures })
    house.group.visible = true
    room.group.visible = false
    const beforeFarVisible = collectGraphStats(rootBefore, { extraTextures, visibleOnly: true })
    house.group.visible = false
    room.group.visible = true
    room.enclosure.visible = false
    const beforeInsideOverviewVisible = collectGraphStats(rootBefore, { extraTextures, visibleOnly: true })
    room.enclosure.visible = true
    const beforeInsideWalkVisible = collectGraphStats(rootBefore, { extraTextures, visibleOnly: true })

    house.group.visible = true
    room.group.visible = true
    room.enclosure.visible = false
    const savedRoom = batchStaticMeshes(room.group)
    const savedHouse = batchStaticMeshes(house.group)

    const afterAll = collectGraphStats(rootBefore, { extraTextures })
    house.group.visible = true
    room.group.visible = false
    const afterFarVisible = collectGraphStats(rootBefore, { extraTextures, visibleOnly: true })
    house.group.visible = false
    room.group.visible = true
    room.enclosure.visible = false
    const afterInsideOverviewVisible = collectGraphStats(rootBefore, { extraTextures, visibleOnly: true })
    room.enclosure.visible = true
    const afterInsideWalkVisible = collectGraphStats(rootBefore, { extraTextures, visibleOnly: true })

    disposeGraph(rootBefore, extraTextures)

    // 2. Full EnhancedNestScene stats (includes contact shadow, dust Points, 8 interaction sprites)
    const enhanced = new EnhancedNestScene(runtime.canvas, false, buildCat, () => {}, { autoConfig: true })
    const enhancedScene = enhanced.getScene()
    const enhancedDecor = enhanced.getNestScene().getDecor()
    const enhancedAll = collectGraphStats(enhancedScene, { extraTextures: collectExtraTextures(enhancedDecor) })
    const enhancedResourcesStats = enhanced.resources?.getStats?.() ?? null
    enhanced.dispose()

    // 3. Repeated CPU timings (median across N samples)
    const timings = {
      buildCat: measureStage(args.warmup, args.samples, () => {
        const cat = buildCat('high')
        return () => disposeGraph(cat.group)
      }),
      buildHouse: measureStage(args.warmup, args.samples, () => {
        const h = buildHouse()
        return () => disposeGraph(h.group)
      }),
      buildRoom: measureStage(args.warmup, args.samples, () => {
        const r = buildRoom(buildCat, 'high')
        return () => disposeGraph(r.group, Object.values(r.bedsideLandscape.phases))
      }),
      buildRoomDecor: measureStage(args.warmup, args.samples, () => {
        const d = buildRoomDecor()
        return () => disposeGraph(d.group, collectExtraTextures(d))
      }),
      batchRoom: (() => {
        const times = []
        for (let i = 0; i < args.warmup + args.samples; i++) {
          const r = buildRoom(buildCat, 'high')
          const d = buildRoomDecor(r.bedsideLandscape)
          r.group.add(d.group)
          const t0 = performance.now()
          batchStaticMeshes(r.group)
          const dt = performance.now() - t0
          disposeGraph(r.group, collectExtraTextures(d))
          if (i >= args.warmup) times.push(dt)
        }
        return summarize(times)
      })(),
      batchHouse: (() => {
        const times = []
        for (let i = 0; i < args.warmup + args.samples; i++) {
          const h = buildHouse()
          const t0 = performance.now()
          batchStaticMeshes(h.group)
          const dt = performance.now() - t0
          disposeGraph(h.group)
          if (i >= args.warmup) times.push(dt)
        }
        return summarize(times)
      })(),
      nestSceneInit: measureStage(args.warmup, args.samples, () => {
        const s = new NestScene(runtime.canvas, false, buildCat)
        return () => s.dispose()
      }),
      enhancedSceneInit: measureStage(args.warmup, args.samples, () => {
        const e = new EnhancedNestScene(runtime.canvas, false, buildCat, () => {}, { autoConfig: true })
        return () => e.dispose()
      }),
      trackedResourcesCycle: (() => {
        const times = []
        for (let i = 0; i < args.warmup + args.samples; i++) {
          const h = buildHouse()
          const r = buildRoom(buildCat, 'high')
          const d = buildRoomDecor(r.bedsideLandscape)
          r.group.add(d.group)
          batchStaticMeshes(r.group)
          batchStaticMeshes(h.group)
          const mgr = new TrackedResources()
          const t0 = performance.now()
          mgr.track(h.group)
          mgr.track(r.group)
          collectExtraTextures(d).forEach((tex) => mgr.trackTexture(tex))
          mgr.dispose()
          const dt = performance.now() - t0
          if (i >= args.warmup) times.push(dt)
        }
        return summarize(times)
      })(),
    }

    return {
      schemaVersion: 2,
      measuredAt: new runtime.RealDate().toISOString(),
      percentileMethod: 'median averages middle pair; p95/p99 use nearest rank ceil(p*n)',
      frameSimulation: measureFrameSimulation(EnhancedNestScene, buildCat, runtime.canvas, args),
      environment: {
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
        nestDir: relative(process.cwd(), args.nestDir) || '.',
        sourceFingerprint: fingerprint,
        measurementToolSha256: createHash('sha256')
          .update(await readFile(new URL(import.meta.url)))
          .update(await readFile(new URL('../src/nest/frame-metrics.ts', import.meta.url)))
          .digest('hex').slice(0, 16),
        simulationLocalDate: '2026-12-12T16:30:00 (visitor local, awake routine)',
      },
      boundaries: [
        'Offline Node.js CPU + dom-stub measurement: no GPU driver, WebGL shader compilation, texture upload/mipmap generation, real Canvas2D rasterization, browser layout/network, or actual first paint.',
        'Repeated-sample median (after warmup) reflects steady-state V8 CPU construction/batching time; this is not cold module loading or browser first paint.',
        'Frame CPU is the actual production renderFrame simulation with no-op renderer; raw intervals are fixed scheduler inputs, NOT measured GPU/display FPS. Reduced static frames intentionally have no valid intervals.',
        'Cat and room changes may alter mesh/triangle/material counts; compare source fingerprints and rerun on the integrated feature branch.',
      ],
      batchSummary: {
        savedRoomDrawObjects: savedRoom,
        savedHouseDrawObjects: savedHouse,
        totalSavedDrawObjects: savedRoom + savedHouse,
      },
      sceneStats: {
        beforeBatch: {
          all: beforeAll,
          farVisible: beforeFarVisible,
          insideOverviewVisible: beforeInsideOverviewVisible,
          insideWalkVisible: beforeInsideWalkVisible,
        },
        afterBatch: {
          all: afterAll,
          farVisible: afterFarVisible,
          insideOverviewVisible: afterInsideOverviewVisible,
          insideWalkVisible: afterInsideWalkVisible,
        },
        enhancedAfterBatch: {
          all: enhancedAll,
          trackedResourcesStats: enhancedResourcesStats,
        },
      },
      timings,
    }
  } finally {
    runtime.restore()
    restoreDom()
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const report = await runMeasurement(args)
  let output = report
  if (args.compare) {
    const baseline = JSON.parse(await readFile(args.compare, 'utf8'))
    output = { ...report, comparison: formatCompare(baseline, report) }
  }
  if (args.out) {
    await mkdir(dirname(args.out), { recursive: true })
    await writeFile(args.out, `${JSON.stringify(output, null, 2)}\n`)
  }
  if (args.json) {
    console.log(JSON.stringify(output, null, 2))
  } else {
    const b = output.sceneStats.beforeBatch.all
    const a = output.sceneStats.afterBatch.all
    console.log(`Nest offline CPU/structure measurement (${output.environment.nestDir}, sha=${output.environment.sourceFingerprint.sha256})`)
    console.log(`Batching saved: room=${output.batchSummary.savedRoomDrawObjects}, house=${output.batchSummary.savedHouseDrawObjects}, total=${output.batchSummary.totalSavedDrawObjects}`)
    console.log(`Draw objects (all): ${b.drawObjects} -> ${a.drawObjects} (meshes ${b.drawByKind.mesh} -> ${a.drawByKind.mesh}, batches=${a.batchMeshes})`)
    console.log(`Visible draw objects: far ${output.sceneStats.beforeBatch.farVisible.drawObjects}->${output.sceneStats.afterBatch.farVisible.drawObjects}, overview ${output.sceneStats.beforeBatch.insideOverviewVisible.drawObjects}->${output.sceneStats.afterBatch.insideOverviewVisible.drawObjects}, walk ${output.sceneStats.beforeBatch.insideWalkVisible.drawObjects}->${output.sceneStats.afterBatch.insideWalkVisible.drawObjects}`)
    console.log(`Triangles (rendered all): ${b.renderedTriangles} -> ${a.renderedTriangles} (unique=${a.uniqueGeometryTriangles})`)
    console.log(`Unique resources (base): geometries=${a.uniqueGeometries} (${(a.geometryBytes / 1024).toFixed(1)} KiB), materials=${a.uniqueMaterials}, textures=${a.uniqueTextures} (base=${(a.textureBaseBytes / (1024 * 1024)).toFixed(2)} MiB, withMip=${(a.textureMipBytes / (1024 * 1024)).toFixed(2)} MiB)`)
    console.log(`Enhanced full scene: drawObjects=${output.sceneStats.enhancedAfterBatch.all.drawObjects}, materials=${output.sceneStats.enhancedAfterBatch.all.uniqueMaterials}, textures=${output.sceneStats.enhancedAfterBatch.all.uniqueTextures}`)
    console.log('Median CPU timings (ms):')
    for (const [stage, stats] of Object.entries(output.timings)) {
      console.log(`  ${stage}: median=${stats.medianMs}ms (min=${stats.minMs}, p95=${stats.p95Ms}, max=${stats.maxMs})`)
    }
    console.log('Synthetic frame CPU (no GPU/FPS measurement):')
    for (const [name, stats] of Object.entries(output.frameSimulation.cases)) {
      console.log(`  ${name}: CPU p50=${stats.cpuMs.medianMs}, p95=${stats.cpuMs.p95Ms}, p99=${stats.cpuMs.p99Ms}ms; input interval p50=${stats.rawIntervalMs.medianMs}, p95=${stats.rawIntervalMs.p95Ms}, p99=${stats.rawIntervalMs.p99Ms}ms`)
    }
    if (output.comparison) {
      console.log('Comparison vs baseline:')
      console.log(JSON.stringify(output.comparison, null, 2))
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main()
}
