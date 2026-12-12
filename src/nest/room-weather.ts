import * as THREE from 'three'
import { getLocalRoomSeason, type RoomSeason } from './room-atmosphere.ts'

export const ROOM_WEATHER_LABEL = '窗外为本地月份的季节插画，非实时天气'
export type RoomWeatherKind = 'rain' | 'cloud' | 'snow'
export interface RoomWeatherSample {
  season: RoomSeason
  kind: RoomWeatherKind
  label: string
}

/** Offline calendar illustration. No clock reads, randomness, requests or location. */
export function sampleRoomWeather(date: Date, out?: RoomWeatherSample): RoomWeatherSample {
  const season = getLocalRoomSeason(date)
  const result: RoomWeatherSample = out ?? { season, kind: 'cloud', label: ROOM_WEATHER_LABEL }
  result.season = season
  result.kind = season === 'winter' ? 'snow' : season === 'spring' ? 'rain' : 'cloud'
  result.label = ROOM_WEATHER_LABEL
  return result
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
}

const PARTICLES = 16
const noPick = () => {}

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
  const precipitation = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
    color: 0xe5edf2, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false,
  }))
  for (const object of [clouds, precipitation]) {
    object.userData.dynamic = true
    object.raycast = noPick
  }
  precipitation.position.z = 0.001
  group.add(clouds, precipitation)
  const result: RoomWeather = { group, clouds, precipitation, kind: 'cloud', season: 'winter', daylight: 1, time: NaN }
  updateRoomWeather(result, { season: 'winter', kind: 'snow', label: ROOM_WEATHER_LABEL }, 0, false)
  return result
}

/** Scene owns time and motion gates. Disabled motion always resets to the same quiet pose. */
export function updateRoomWeather(
  weather: RoomWeather, sample: RoomWeatherSample, elapsedSeconds: number, motionEnabled: boolean,
  daylight = 1,
): boolean {
  const time = motionEnabled && Number.isFinite(elapsedSeconds) ? Math.max(0, elapsedSeconds) : 0
  const light = Number.isFinite(daylight) ? THREE.MathUtils.clamp(daylight, 0, 1) : 1
  if (weather.kind === sample.kind && weather.season === sample.season && weather.time === time && weather.daylight === light) return false
  weather.kind = sample.kind
  weather.season = sample.season
  weather.daylight = light
  weather.time = time
  const snow = sample.kind === 'snow'
  const leaves = sample.season === 'autumn'
  weather.clouds.position.x = Math.sin(time * 0.06) * 0.035
  weather.clouds.position.y = sample.season === 'summer' ? Math.sin(time * 0.045) * 0.018 : 0
  weather.clouds.material.color.setHex(light > 0.5 ? 0xdde7ea : 0x9aafcb)
  weather.clouds.material.opacity = (sample.kind === 'rain' ? 0.34 : 0.24) * (0.55 + light * 0.45)
  weather.precipitation.visible = sample.kind !== 'cloud' || leaves
  if (!weather.precipitation.visible) return true
  weather.precipitation.material.color.setHex(leaves ? 0xd9ab72 : 0xe5edf2)
  weather.precipitation.material.opacity = (snow ? 0.6 : leaves ? 0.7 : 0.36) * (0.65 + light * 0.35)
  const positions = weather.precipitation.geometry.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < PARTICLES; i++) {
    // The endpoints (not only centers) stay within the glazing at every absolute time.
    const x = -0.41 + ((i * 0.61803398875) % 1) * 0.82 + (snow || leaves ? Math.sin(time * 0.35 + i) * 0.02 : 0)
    const y = 0.53 - ((i * 0.38196601125 + time * (snow ? 0.035 : leaves ? 0.065 : 0.23)) % 1) * 1.06
    const j = i * 4
    if (leaves) {
      // Two warm leaf veins tumble in opposite phases. Absolute coordinates keep
      // every endpoint within the glazing and allocate no seasonal resources.
      const angle = time * 0.8 + i * 1.7
      const dx = Math.cos(angle) * 0.021, dy = Math.sin(angle) * 0.021
      positions.setXYZ(j, x - dx, y - dy, 0)
      positions.setXYZ(j + 1, x + dx, y + dy, 0)
      positions.setXYZ(j + 2, x - dy * 0.5, y + dx * 0.5, 0)
      positions.setXYZ(j + 3, x + dy * 0.5, y - dx * 0.5, 0)
    } else if (snow) {
      const r = 0.009 + (i % 3) * 0.002
      positions.setXYZ(j, x - r, y, 0)
      positions.setXYZ(j + 1, x + r, y, 0)
      positions.setXYZ(j + 2, x, y - r, 0)
      positions.setXYZ(j + 3, x, y + r, 0)
    } else {
      positions.setXYZ(j, x - 0.008, y + 0.027, 0)
      positions.setXYZ(j + 1, x + 0.008, y - 0.027, 0)
      positions.setXYZ(j + 2, x, y, 0)
      positions.setXYZ(j + 3, x, y, 0)
    }
  }
  positions.needsUpdate = true
  weather.precipitation.geometry.computeBoundingSphere()
  return true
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
