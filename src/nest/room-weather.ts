import * as THREE from 'three'
import { getLocalRoomSeason, type RoomPhase, type RoomSeason } from './room-atmosphere.ts'

export const ROOM_WEATHER_LABEL = '窗外为本地月份的季节插画，非实时天气'
export type RoomWeatherKind = 'rain' | 'cloud' | 'snow'
export interface RoomWeatherCycle {
  phaseFrom: RoomPhase
  phaseTo: RoomPhase
  phaseMix: number
  /** Matches the room sampler's 07–19 daylight envelope, not observed sunlight. */
  daylight: number
  cloudCover: number
  precipitation: number
  wind: number
}

const smooth = (value: number): number => value * value * (3 - 2 * value)

/** Pure visitor-local illustration clock. Reusing out allocates nothing; no Date is created. */
export function sampleRoomWeatherCycle(date: Date, out?: RoomWeatherCycle): RoomWeatherCycle {
  // Optional access preserves the original month-only calendar sampler contract.
  const rawHour = date.getHours?.() + date.getMinutes?.() / 60
    + date.getSeconds?.() / 3600 + date.getMilliseconds?.() / 3_600_000
  const hour = Number.isFinite(rawHour) && rawHour >= 0 && rawHour < 24 ? rawHour : 0
  let phaseFrom: RoomPhase = 'night', phaseTo: RoomPhase = 'night'
  let progress = 0, fromLight = 0, toLight = 0
  if (hour >= 7 && hour < 8) {
    phaseTo = 'dawn'; progress = hour - 7; toLight = 0.65
  } else if (hour >= 8 && hour < 10) {
    phaseFrom = 'dawn'; phaseTo = 'day'; progress = (hour - 8) / 2
    fromLight = 0.65; toLight = 1
  } else if (hour >= 10 && hour < 16) {
    phaseFrom = phaseTo = 'day'; fromLight = toLight = 1
  } else if (hour >= 16 && hour < 18) {
    phaseFrom = 'day'; phaseTo = 'dusk'; progress = (hour - 16) / 2
    fromLight = 1; toLight = 0.45
  } else if (hour >= 18 && hour < 19) {
    phaseFrom = 'dusk'; phaseTo = 'night'; progress = hour - 18; fromLight = 0.45
  }
  const mix = smooth(progress)
  const daylight = fromLight + (toLight - fromLight) * mix
  // A closed daily breeze envelope, continuous through local midnight. It is
  // an authored motif, not a forecast; no date seed or random frame jumps.
  const breeze = Math.sin(hour * Math.PI / 24) ** 2
  const result = out ?? {} as RoomWeatherCycle
  result.phaseFrom = phaseFrom
  result.phaseTo = phaseTo
  result.phaseMix = mix
  result.daylight = daylight
  result.cloudCover = 0.5 + daylight * 0.25 + breeze * 0.1
  result.precipitation = 0.35 + result.cloudCover * 0.45
  result.wind = 0.25 + breeze * 0.55
  return result
}

export interface RoomWeatherSample {
  season: RoomSeason
  kind: RoomWeatherKind
  label: string
  /** Optional for compatibility with authored month-only samples. */
  cycle?: RoomWeatherCycle
}

/** Offline calendar illustration. No clock reads, randomness, requests or location. */
export function sampleRoomWeather(date: Date, out?: RoomWeatherSample): RoomWeatherSample {
  const season = getLocalRoomSeason(date)
  const result: RoomWeatherSample = out ?? { season, kind: 'cloud', label: ROOM_WEATHER_LABEL }
  result.season = season
  result.kind = season === 'winter' ? 'snow' : season === 'spring' ? 'rain' : 'cloud'
  result.label = ROOM_WEATHER_LABEL
  result.cycle = sampleRoomWeatherCycle(date, result.cycle)
  return result
}

/** Subtle authored twilight haze, not observed weather. Endpoints stay neutral so
 * explicit room day/night wins; only existing cloud tint/window light consume it. */
export function sampleRoomWeatherAccent(
  sample: Readonly<RoomWeatherSample>, daylight = sample.cycle?.daylight,
): number {
  const light = bounded(daylight, 0)
  const detail = bounded(sample.kind === 'cloud' ? sample.cycle?.cloudCover : sample.cycle?.precipitation, 0)
  const warmth = sample.kind === 'cloud' ? (sample.season === 'autumn' ? 0.2 : 0.1)
    : sample.kind === 'rain' ? 0.06 : sample.kind === 'snow' ? 0.04 : 0
  return 4 * light * (1 - light) * detail * warmth
}

export interface RoomWeather {
  group: THREE.Group
  clouds: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>
  precipitation: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>
  /** Last applied absolute pose; construction starts at a quiet winter illustration. */
  kind: RoomWeatherKind
  season: RoomSeason
  daylight: number
  time: number
  cloudCover: number
  precipitationStrength: number
  wind: number
  poseKind: RoomWeatherKind
  poseSeason: RoomSeason
  poseTime: number
  poseWind: number
}

const PARTICLES = 16
const noPick = () => {}
const CLOUD_NIGHT = new THREE.Color(0x9aafcb)
const CLOUD_DAY = new THREE.Color(0xdde7ea)
const CLOUD_TWILIGHT = new THREE.Color(0xe3bfae)
const PRECIPITATION_NIGHT = new THREE.Color(0xaabedc)
const PRECIPITATION_DAY = new THREE.Color(0xe5edf2)
const LEAVES_NIGHT = new THREE.Color(0x9f8b86)
const LEAVES_DAY = new THREE.Color(0xd9ab72)

/** Two unlit draw objects, zero textures/lights, confined to the 0.97 × 1.24 window. */
export function createRoomWeather(): RoomWeather {
  const group = new THREE.Group()
  group.name = 'nest-seasonal-window-illustration'
  group.userData = { dynamic: true, description: ROOM_WEATHER_LABEL }
  const shapes: THREE.Shape[] = []
  for (const [x, y, scale] of [[-0.25, 0.35, 0.72], [0.16, 0.46, 0.54]]) {
    const cloud = new THREE.Shape()
    cloud.moveTo(x! - 0.15 * scale!, y!)
    cloud.bezierCurveTo(x! - 0.21 * scale!, y! + 0.08 * scale!, x! - 0.09 * scale!, y! + 0.12 * scale!, x! - 0.06 * scale!, y! + 0.08 * scale!)
    cloud.bezierCurveTo(x! - 0.05 * scale!, y! + 0.23 * scale!, x! + 0.12 * scale!, y! + 0.2 * scale!, x! + 0.12 * scale!, y! + 0.08 * scale!)
    cloud.bezierCurveTo(x! + 0.27 * scale!, y! + 0.1 * scale!, x! + 0.26 * scale!, y! - 0.02 * scale!, x! + 0.12 * scale!, y! - 0.02 * scale!)
    cloud.lineTo(x! - 0.15 * scale!, y!)
    shapes.push(cloud)
  }
  const clouds = new THREE.Mesh(new THREE.ShapeGeometry(shapes, 8), new THREE.MeshBasicMaterial({
    color: 0xdde7ea, transparent: true, opacity: 0.24, depthWrite: false, toneMapped: false,
  }))
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PARTICLES * 4 * 3), 3))
  // Analytic bound includes every endpoint at every pose. Never scan/reallocate it per frame.
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.72)
  const precipitation = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
    color: 0xe5edf2, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false,
  }))
  for (const object of [clouds, precipitation]) {
    object.userData.dynamic = true
    object.raycast = noPick
  }
  precipitation.position.z = 0.001
  group.add(clouds, precipitation)
  const result: RoomWeather = {
    group, clouds, precipitation, kind: 'cloud', season: 'winter', daylight: 1, time: NaN,
    cloudCover: NaN, precipitationStrength: NaN, wind: NaN,
    poseKind: 'cloud', poseSeason: 'winter', poseTime: NaN, poseWind: NaN,
  }
  updateRoomWeather(result, { season: 'winter', kind: 'snow', label: ROOM_WEATHER_LABEL }, 0, false)
  return result
}

/** Scene owns time and motion gates. Disabled motion always resets to the same quiet pose. */
export function updateRoomWeather(
  weather: RoomWeather, sample: RoomWeatherSample, elapsedSeconds: number, motionEnabled: boolean,
  daylight = sample.cycle?.daylight ?? 1,
): boolean {
  const time = motionEnabled && Number.isFinite(elapsedSeconds) ? Math.max(0, elapsedSeconds) : 0
  // Explicit scene daylight is authoritative, including manual room day/night.
  // The real-clock cycle controls authored weather detail, never cat/garden time.
  const light = Number.isFinite(daylight) ? THREE.MathUtils.clamp(daylight, 0, 1) : 1
  const cover = bounded(sample.cycle?.cloudCover, 0.75)
  const strength = bounded(sample.cycle?.precipitation, 0.7)
  // Quiet/low/reduced motion shares one pose even as local-clock detail changes.
  const wind = time === 0 ? 0.25 : bounded(sample.cycle?.wind, 0.5)
  if (weather.kind === sample.kind && weather.season === sample.season && weather.time === time
    && weather.daylight === light && weather.cloudCover === cover
    && weather.precipitationStrength === strength && weather.wind === wind) return false
  weather.kind = sample.kind
  weather.season = sample.season
  weather.daylight = light
  weather.time = time
  weather.cloudCover = cover
  weather.precipitationStrength = strength
  weather.wind = wind
  const snow = sample.kind === 'snow'
  // Manual rain/snow overrides the autumn cloud illustration, including its leaves.
  const leaves = sample.kind === 'cloud' && sample.season === 'autumn'
  // One absolute gust field carries all layers, including the slow cloud bank.
  // Wind only changes horizontal motion, never the long-lived fall clock.
  const frequency = 0.95, phase = time * frequency, wave = Math.sin(phase)
  const amplitude = wind * 0.11
  const gust = amplitude * wave ** 3
  weather.clouds.position.x = Math.sin(time * 0.06) * 0.025 + gust * 0.12
  weather.clouds.position.y = sample.season === 'summer' ? Math.sin(time * 0.045) * 0.018 : 0
  // Slowly spreading/compressing bank, with the same gust stretching its edge.
  // Object transforms preserve the cloud buffer and its analytic local bounds;
  // absolute sampling also restores every channel to identity in the quiet pose.
  const spread = Math.sin(time * 0.085)
  weather.clouds.scale.set(1 + spread * 0.025 + gust * 0.16, 1 - spread * 0.018 - gust * 0.1, 1)
  weather.clouds.rotation.z = Math.sin(time * 0.05) * 0.012 + gust * 0.035
  weather.clouds.material.color.lerpColors(CLOUD_NIGHT, CLOUD_DAY, light)
    .lerp(CLOUD_TWILIGHT, 4 * light * (1 - light) * 0.28 + sampleRoomWeatherAccent(sample, light))
  weather.clouds.material.opacity = (sample.kind === 'rain' ? 0.34 : 0.24)
    * (0.55 + light * 0.45) * (0.65 + cover * 0.35)
  weather.precipitation.visible = sample.kind !== 'cloud' || leaves
  weather.precipitation.material.color.lerpColors(
    leaves ? LEAVES_NIGHT : PRECIPITATION_NIGHT, leaves ? LEAVES_DAY : PRECIPITATION_DAY, light)
  weather.precipitation.material.opacity = (snow ? 0.6 : leaves ? 0.7 : 0.36)
    * (0.65 + light * 0.35) * (0.6 + strength * 0.4)
  if (!weather.precipitation.visible) return true
  // Material-only minute/light changes must not trigger a 64-vertex GPU upload.
  if (weather.poseKind === sample.kind && weather.poseSeason === sample.season
    && weather.poseTime === time && weather.poseWind === wind) return true
  weather.poseKind = sample.kind
  weather.poseSeason = sample.season
  weather.poseTime = time
  weather.poseWind = wind
  const positions = weather.precipitation.geometry.getAttribute('position') as THREE.BufferAttribute
  // Shared gust derivative; each rain depth adds its own steady wind shear.
  const gustSlope = amplitude * 3 * wave * wave * frequency * Math.cos(phase)
  // Use both segments for each flake/leaf, or two independent streaks for rain.
  const stride = sample.kind === 'rain' ? 2 : 4
  for (let j = 0; j < positions.count; j += stride) {
    const i = j / stride
    // Independent low-discrepancy seeds avoid diagonal rows. Nearer particles
    // are larger and faster. Shrink at the pane edges to hide wraparound.
    const lane = ((0.5 + i * 0.754877666) % 1) - 0.5
    const depth = ((i * 5) % 7) / 6
    const rate = leaves ? 0.045 + depth * 0.045 : snow ? 0.052 + depth * 0.052 : 0.48 + depth * 0.31
    const fall = (0.5 + i * 0.569840291 + time * rate) % 1
    // A shallow settling arc slows snow between layers, without reversing its
    // fall or moving the wrap seam; wind never alters this vertical phase.
    const y = (0.5 - fall) * 1.06 + (snow ? Math.sin(fall * Math.PI * 2) * (0.006 + depth * 0.008)
      // A leaf glides then settles twice per descent. The bounded derivative
      // stays downward and the offset vanishes at both wrap edges.
      : leaves ? Math.sin(fall * Math.PI * 4) * (0.018 + depth * 0.01) : 0)
    const edge = Math.min(1, (0.53 - Math.abs(y)) * 16)
    if (leaves) {
      // Depth-staggered figure-eight flutter, not sixteen rigid falling crosses.
      // The same phase banks and foreshortens each leaf's two veins, while the
      // shared gust advects the whole layer. Every channel is an absolute pose.
      const flutter = i * 2.4 + time * (0.62 + depth * 0.28)
      const sway = Math.sin(flutter), bank = Math.cos(flutter)
      const x = lane * 0.62 + sway * (0.025 + depth * 0.018)
        + sway * bank * 0.016 + gust * 0.65
      const angle = i * 1.7 + time * (i % 2 ? 0.46 : -0.46) + bank * 0.7
      const r = (0.016 + depth * 0.008) * smooth(edge)
      const dx = Math.cos(angle) * r, dy = Math.sin(angle) * r
      const fold = 0.25 + 0.35 * bank * bank
      positions.setXYZ(j, x - dx, y - dy, 0)
      positions.setXYZ(j + 1, x + dx, y + dy, 0)
      positions.setXYZ(j + 2, x - dy * fold, y + dx * fold, 0)
      positions.setXYZ(j + 3, x + dy * fold, y - dx * fold, 0)
      continue
    }
    if (snow) {
      const flutter = i * 2.4 + time * (0.55 + depth * 0.35)
      const sway = Math.sin(flutter), bank = Math.cos(flutter)
      const x = lane * 0.74 + sway * (0.027 + depth * 0.024)
        + sway * bank * 0.012 + gust * 0.4
      const angle = i * 1.7 + sway * 0.55 + time * (i % 2 ? 0.32 : -0.32)
      // Project a tumbling flake onto the pane. Both veins share its center,
      // but the short one narrows as its face turns away (no extra vertices).
      const r = (0.011 + depth * 0.006) * smooth(edge)
      const dx = Math.cos(angle) * r, dy = Math.sin(angle) * r
      const projection = 0.38 + 0.62 * bank * bank
      positions.setXYZ(j, x - dx, y - dy, 0)
      positions.setXYZ(j + 1, x + dx, y + dy, 0)
      positions.setXYZ(j + 2, x + dy * projection, y - dx * projection, 0)
      positions.setXYZ(j + 3, x - dy * projection, y + dx * projection, 0)
    } else {
      const width = 0.87
      const drift = 0.12 + depth * 0.04
      // A small depth-staggered bend, anchored to each fall rather than frame
      // history, makes near streaks sweep past quieter distant drizzle.
      const bend = Math.sin(fall * Math.PI * 2) * (0.001 + depth * 0.002)
      const path = lane * width - y * drift + bend + gust * rate * 1.06
      const x = path - Math.round(path / width) * width
      const side = (width / 2 - Math.abs(x)) * 32
      const length = (0.017 + depth * 0.017) * smooth(Math.max(0, Math.min(edge, side)))
      // dy/dt = -rate*1.06: derivative of the actual path, not an
      // independently wiggling line angle. Gust remains common to all drops.
      const rainSlope = drift + gustSlope + Math.cos(fall * Math.PI * 2)
        * Math.PI * 2 * (0.001 + depth * 0.002) / 1.06
      const dx = length * rainSlope
      positions.setXYZ(j, x - dx, y + length, 0)
      positions.setXYZ(j + 1, x + dx, y - length, 0)
    }
  }
  positions.needsUpdate = true
  return true
}

function bounded(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, 1) : fallback
}

export interface RoomSeasonalProp {
  group: THREE.Group
  foliage: THREE.Mesh<THREE.DodecahedronGeometry, THREE.MeshStandardMaterial>[]
  season: RoomSeason
}

const PROP_STYLES = {
  spring: { color: 0xc995a3, x: 0.9, y: 0.75 },
  summer: { color: 0x7e9c77, x: 0.72, y: 1.25 },
  autumn: { color: 0xbd9263, x: 0.75, y: 0.95 },
  winter: { color: 0xd7dcd4, x: 0.8, y: 0.85 },
} as const

/** A tabletop-sized seasonal sprig; never a pick target or walking obstacle. */
export function createRoomSeasonalProp(): RoomSeasonalProp {
  const group = new THREE.Group()
  group.name = 'nest-seasonal-sill-sprig'
  group.userData.dynamic = true
  const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.09, 10), new THREE.MeshStandardMaterial({ color: 0xb8c8c2, roughness: 0.9 }))
  vase.position.y = 0.045
  const stemGeometry = new THREE.CylinderGeometry(0.003, 0.004, 0.13, 5)
  const stemMaterial = new THREE.MeshStandardMaterial({ color: 0x7c8062, roughness: 1 })
  const foliageGeometry = new THREE.DodecahedronGeometry(0.027, 0)
  const foliageMaterial = new THREE.MeshStandardMaterial({ color: PROP_STYLES.winter.color, roughness: 1 })
  const foliage: RoomSeasonalProp['foliage'] = []
  group.add(vase)
  for (let i = 0; i < 2; i++) {
    const stem = new THREE.Mesh(stemGeometry, stemMaterial)
    stem.position.set((i ? 1 : -1) * 0.012, 0.14, 0)
    stem.rotation.z = i ? -0.24 : 0.24
    const tip = new THREE.Mesh(foliageGeometry, foliageMaterial)
    tip.position.set((i ? 1 : -1) * 0.027, 0.2 + i * 0.02, 0)
    foliage.push(tip)
    group.add(stem, tip)
  }
  group.traverse((object) => {
    object.userData.dynamic = true
    object.raycast = noPick
  })
  const result: RoomSeasonalProp = { group, foliage, season: 'winter' }
  // Initialize dimensions through the same path used for subsequent month changes.
  applyPropStyle(result, 'winter')
  return result
}

function applyPropStyle(prop: RoomSeasonalProp, season: RoomSeason) {
  const style = PROP_STYLES[season]
  for (const tip of prop.foliage) {
    tip.material.color.setHex(style.color)
    tip.scale.set(style.x, style.y, style.x)
  }
  prop.season = season
}

export function updateRoomSeasonalProp(prop: RoomSeasonalProp, season: RoomSeason): boolean {
  if (prop.season === season) return false
  applyPropStyle(prop, season)
  return true
}
