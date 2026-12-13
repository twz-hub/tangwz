import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const archive = '801bd46'
const outputDir = resolve(root, 'output')
const baselineDir = resolve(outputDir, '.nest-eighth-weather-baseline')
const resultPath = resolve(outputDir, 'nest-eighth-weather.json')
const bytesPerUpload = 64 * 3 * Float32Array.BYTES_PER_ELEMENT
assert.equal(bytesPerUpload, 768)

async function loadBaseline() {
  await rm(baselineDir, { recursive: true, force: true })
  await mkdir(baselineDir, { recursive: true })
  for (const file of ['room-weather.ts', 'room-atmosphere.ts']) {
    const source = execFileSync('git', ['show', `${archive}:src/nest/${file}`], {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    })
    await writeFile(resolve(baselineDir, file), source)
  }
  const weather = await import(pathToFileURL(resolve(baselineDir, 'room-weather.ts')).href)
  const atmosphere = await import(pathToFileURL(resolve(baselineDir, 'room-atmosphere.ts')).href)
  return { weather, atmosphere }
}

async function loadCurrent() {
  const weather = await import(pathToFileURL(resolve(root, 'src/nest/room-weather.ts')).href)
  const atmosphere = await import(pathToFileURL(resolve(root, 'src/nest/room-atmosphere.ts')).href)
  return { weather, atmosphere }
}

function instrument(weatherModule, sampleAtmosphere, scenario) {
  const weather = weatherModule.createRoomWeather()
  const attribute = weather.precipitation.geometry.getAttribute('position')
  const geometry = weather.precipitation.geometry
  const originalComputeBoundingSphere = geometry.computeBoundingSphere.bind(geometry)
  let boundingSphereCalls = 0
  geometry.computeBoundingSphere = () => {
    boundingSphereCalls++
    return originalComputeBoundingSphere()
  }
  let uploads = 0
  let previousVersion = attribute.version
  const date = new Date(2026, 2, 15, scenario === 'static-light-120m' ? 7 : 17, 30, 0, 0)
  const sample = weatherModule.sampleRoomWeather(date)
  const iterations = scenario === 'static-light-120m' ? 120 : 180
  for (let i = 0; i < iterations; i++) {
    if (scenario === 'static-light-120m') date.setTime(new Date(2026, 2, 15, 7, 30 + i).getTime())
    else date.setTime(new Date(2026, 2, 15, 17, 30, 0, 0).getTime() + i * (1000 / 60))
    weatherModule.sampleRoomWeather(date, sample)
    const lighting = sampleAtmosphere(date).windowStrength
    weatherModule.updateRoomWeather(
      weather, sample,
      scenario === 'static-light-120m' ? 0 : i / 60,
      scenario === 'active-180-frames',
      lighting,
    )
    const version = attribute.version
    uploads += version - previousVersion
    previousVersion = version
  }
  const result = {
    iterations,
    positionUploads: uploads,
    uploadedBytes: uploads * bytesPerUpload,
    bytesPerUpload,
    computeBoundingSphereCalls: boundingSphereCalls,
    drawObjects: weather.group.children.length,
    positionVertices: attribute.count,
    textures: weather.precipitation.material.map ? 1 : 0,
  }
  weather.group.traverse((object) => {
    object.geometry?.dispose()
    if (Array.isArray(object.material)) object.material.forEach(material => material.dispose())
    else object.material?.dispose()
  })
  return result
}

let results
try {
  const [baseline, current] = await Promise.all([loadBaseline(), loadCurrent()])
  const scenarios = ['static-light-120m', 'active-180-frames']
  results = Object.fromEntries(scenarios.map(scenario => [scenario, {
    baseline: instrument(baseline.weather, baseline.atmosphere.sampleRoomAtmosphere, scenario),
    current: instrument(current.weather, current.atmosphere.sampleRoomAtmosphere, scenario),
  }]))
  for (const [name, comparison] of Object.entries(results)) {
    for (const implementation of [comparison.baseline, comparison.current]) {
      assert.equal(implementation.uploadedBytes, implementation.positionUploads * 768, `${name}: exact buffer byte accounting`)
      assert.equal(implementation.drawObjects, 2)
      assert.equal(implementation.positionVertices, 64)
      assert.equal(implementation.textures, 0)
    }
  }
} finally {
  await rm(baselineDir, { recursive: true, force: true })
}

const result = {
  baselineCommit: execFileSync('git', ['rev-parse', archive], { cwd: root, encoding: 'utf8' }).trim(),
  currentSource: 'working tree src/nest/room-weather.ts and src/nest/room-atmosphere.ts',
  metric: 'Deterministic CPU-side BufferAttribute version deltas × 768 bytes and computeBoundingSphere call counts; not GPU timing, GPU memory, rendered FPS, or a device benchmark.',
  scenarios: results,
}
await mkdir(outputDir, { recursive: true })
await writeFile(resultPath, `${JSON.stringify(result, null, 2)}\n`)
console.log(JSON.stringify({ output: resultPath, ...result }, null, 2))
