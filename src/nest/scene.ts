import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

import { buildHouse } from './build-house.ts'
import { gardenTime, millisecondsUntilNextMinute } from './garden-time.ts'
import { sampleRoomAtmosphere, type RoomAtmosphere } from './room-atmosphere.ts'
import { isRoomAmbienceId, sampleRoomAmbience, type RoomAmbienceId } from './room-ambience.ts'
import { ROOM_WEATHER_LABEL, sampleRoomWeather, updateRoomWeather, updateRoomSeasonalProp, type RoomWeatherKind, type RoomWeatherSample } from './room-weather.ts'
import { sampleRoomWeatherLink } from './room-weather-link.ts'
import { sampleRoomLightDetail, type RoomLightDetailOut } from './room-light-detail.ts'
import type { CatSeasonalActivity } from './cat-seasonal-activity.ts'
import { catPresentationWindowScale, type CatPresentationCue } from './cat-routine.ts'
import { detectDeviceCapabilities, getRenderPixelRatio, getRenderResourceBudget, selectPreset } from './device-detection.ts'
import type { DeviceCapabilities } from './types.ts'
import { buildRoom, type CatFactory } from './build-room.ts'
import { applyCatMotion } from './cat-motion.ts'
import { CatToyController, type CatToyKind } from './cat-toys.ts'
import { captureScenePhoto } from './photo-mode.ts'
import { applyRoomGrowthDecor } from './room-growth-decor.ts'
import { applyFurnitureLayout, type FurnitureLayoutId } from './furniture-editor.ts'
import { createCatOutfits, type CatOutfit } from './cat-outfits.ts'
import { createRoomFestivals, seasonalRoomFestival, type RoomFestival } from './room-festivals.ts'
import { buildRoomDecor } from './build-room-decor.ts'
import { getShelfBook, type ShelfBookId } from './bookshelf-catalog.ts'
import { batchStaticMeshes } from './batch-static.ts'
import { isGardenSpot, resolveVisitRequest, RoomWalkthrough, type NestSpot } from './walkthrough.ts'

export type NestPhase = 'far' | 'entering' | 'inside' | 'leaving'
export type NestInteraction = 'tv' | 'lamp' | 'sofa' | 'cat' | 'fire' | 'yarn' | 'wand' | 'art' | 'tea' | 'book' | 'curtain' | 'door' | 'gardenLight' | 'chime' | 'bed' | 'swing' | 'feed' | 'bench' | 'tree' | 'birdbath' | 'plant'
export type NestMode = 'overview' | 'walk'
export type RoomTimeMode = 'auto' | 'day' | 'night'
export type VisitorMood = 'calm' | 'curious' | 'affectionate' | 'playful'
export interface NestHotspot {
  kind: 'cat' | 'tea' | 'lamp' | 'curtain'
  label: string
  /** CSS pixels relative to the canvas, not the document. */
  x: number
  y: number
}
export type { NestSpot } from './walkthrough.ts'
export interface NestState {
  phase: NestPhase
  lightsOn: boolean
  tvChannel: number
  hovered: NestInteraction | null
  mode: NestMode
  spot: NestSpot | null
  feedback: string | null
  bookOpen: boolean
  journalSection: 'diary' | 'daily' | 'album'
  shelfBookId?: ShelfBookId
  curtainsOpen: boolean
  gardenLightsOn: boolean
  lying: boolean
  interaction?: { kind: NestInteraction; revision: number }
  /** Per scene lifetime; never changes visitor-local clocks or the courtyard. */
  roomTimeMode?: RoomTimeMode
  /** Session-only indoor light presentation, independent of lamp/TV state. */
  roomAmbience?: RoomAmbienceId
  roomFestival?: RoomFestival
  roomFestivalSeasonal?: boolean
  /** Actual visitor-local daylight; independent of manual room light. */
  musicPhase?: 'day' | 'night'
  /** Fixed authored vignette shown only during a safe seasonal idle pose. */
  catSeasonalActivity?: Pick<CatSeasonalActivity, 'season' | 'title' | 'description'> | null
}

const TV_CHANNELS = [
  { color: 0x172224, light: 0xbedad7, bright: 0 },
  { color: 0xffffff, light: 0xffd8ae, bright: 0.45 },
  { color: 0xffffff, light: 0xc8dce2, bright: 0.55 },
]
const HOVER_GLOW = new THREE.Color(0xa8c8bb).multiplyScalar(0.16)
const WINDOW_PATCH_WARMTH = new THREE.Color(0xffdbb7)
const WINDOW_CUE_COLORS = {
  rest: new THREE.Color(0xd7c8b7), pet: new THREE.Color(0xffd5c1),
  feed: new THREE.Color(0xf5d59e), play: new THREE.Color(0xc7e7dc), observe: new THREE.Color(0xc9dce8),
} as const
const WINDOW_CUE_COLOR = new THREE.Color()
const WINDOW_AMBIENT_COLOR = new THREE.Color()
const WINDOW_KEY_COLOR = new THREE.Color()
const WINDOW_FILL_COLOR = new THREE.Color()
const ROOM_AMBIENCE_TOP_COLOR = new THREE.Color()
const ROOM_AMBIENCE_WARM_COLOR = new THREE.Color()
/** 点一下秋千后摆动的时长（秒），振幅在这段时间里衰减到零。 */
const SWING_DURATION = 4.5

type View = 'far' | 'inside'
type CameraTransition = { target: View; mode: NestMode; spot: NestSpot; elapsed: number; switched: boolean; duration: number }
type PickedInteraction = { kind: NestInteraction; object: THREE.Mesh | null }

export function allowsPickThrough(object: THREE.Object3D, kind: NestInteraction): boolean {
  let current: THREE.Object3D | null = object
  while (current) {
    const targets = current.userData.clickThroughFor
    if (targets === kind || (Array.isArray(targets) && targets.includes(kind))) return true
    current = current.parent
  }
  return false
}

export function canPassPickBlocker(
  object: THREE.Object3D,
  kind: NestInteraction,
  blockerDistance: number,
  targetDistance: number,
): boolean {
  return blockerDistance < targetDistance && allowsPickThrough(object, kind)
}

const ACTIVITY_KEYS = ['cat', 'fire', 'yarn', 'art', 'tea', 'chime', 'swing', 'tree', 'birdbath', 'plant'] as const

export class NestScene {
  phase: NestPhase = 'far'
  lightsOn = true
  private gardenLightsOn = true
  private gardenLightLevel = 1

  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100)
  private controls: OrbitControls
  private walk: RoomWalkthrough
  private house: ReturnType<typeof buildHouse>
  private courtyardFitPoints: THREE.Vector3[] = []
  private room: ReturnType<typeof buildRoom>
  private roomAtmosphere: RoomAtmosphere | undefined
  private roomWeather: RoomWeatherSample | undefined
  private roomTimeMode: RoomTimeMode = 'auto'
  private roomAmbience: RoomAmbienceId = 'home'
  private weatherLinked = false
  /** Visit-local illustration override; manual choices never drive window light. */
  private weatherPreviewMode: 'auto' | RoomWeatherKind = 'auto'
  private roomLightDetailEnabled = false
  private catPresentationCue: CatPresentationCue | null = null
  private readonly roomLightDetailSample: RoomLightDetailOut = { windowScale: 1, contactOpacity: 1, warmth: 0 }
  private catSeasonalActivity: CatSeasonalActivity | null = null
  private emittedMusicPhase?: 'day' | 'night'
  private roomLightDate = new Date()
  private visitorReactionAt = -Infinity
  private quality: 'low' | 'medium' | 'high' = 'high'
  private deviceCapabilities: DeviceCapabilities
  private mobileRenderScale = 1
  private decor: ReturnType<typeof buildRoomDecor>
  private catOutfits: ReturnType<typeof createCatOutfits>
  private roomFestivals: ReturnType<typeof createRoomFestivals>
  private roomFestivalMode: 'manual' | 'seasonal' = 'manual'
  private roomFestival: RoomFestival = 'none'
  private roomFestivalMotionTime = -1
  private hemi = new THREE.HemisphereLight(0xd9e6e5, 0x728078, 1.28)
  private key = new THREE.DirectionalLight(0xffefdc, 2.28)
  private fill = new THREE.DirectionalLight(0xbfdce5, 1.08)
  // 室内专用的顶部柔光。庭院的主光是从室外斜射进来的，
  // 到了室内只剩背光面，家具会黑成一团轮廓；这盏灯从天花板上方向下打，
  // 把室内的整体照度拉起来，同时只在室内开启，不影响户外的明暗对比。
  private indoorTop = new THREE.PointLight(0xfff2df, 0, 11, 2)
  private view: View = 'far'
  private mode: NestMode = 'overview'
  private spot: NestSpot | null = 'entry'
  private feedback: string | null = null
  private feedbackTime = 0
  private transition: CameraTransition | null = null
  private queuedSpot: NestSpot | null = null
  private tvChannel = 2
  private artIndex = 0
  private hovered: NestInteraction | null = null
  private hoverMesh: THREE.Mesh | null = null
  private hoverMaterials: THREE.Material | THREE.Material[] | null = null
  private ray = new THREE.Raycaster()
  private pointer = new THREE.Vector2()
  private pointerStart: { id: number; x: number; y: number; moved: boolean } | null = null
  private pointerPending: { x: number; y: number } | null = null
  private pickFrame = 0
  private activity = { cat: 0, fire: 0, yarn: 0, art: 0, tea: 0, chime: 0, swing: 0, tree: 0, birdbath: 0, plant: 0 }
  /** 秋千摆动相位：独立累加，不能从剩余时间反推（续期时会把相位瞬跳归零） */
  private swingPhase = 0
  /** 光照和室内时钟读取同一帧的本地时间。 */
  private clockDate = new Date()
  private clockMinute = -1
  private timeOfDay = gardenTime(this.clockDate)
  private catShadowBaseline = { scale: 1, tail: 0, attention: 0 }
  private fireIntensity = 1 // 壁炉火焰强度倍数，多次添加火时会增加
  private bookOpen = false
  private interaction: NestState['interaction']
  private journalSection: 'diary' | 'daily' | 'album' = 'diary'
  private shelfBookId: ShelfBookId = 'diary'
  private curtainsOpen = true
  private curtainProgress = 0
  private teaRest = new THREE.Vector3()
  private pendingInteraction: NestInteraction | null = null
  private catAttention = 0
  private catInteractionMood: 'calm' | 'curious' | 'affectionate' | 'playful' | null = null
  private catFurnitureInteractions: NestInteraction[] = []
  private fovTarget = 68
  private shadowElapsed = 0
  private shadowsDirty = false
  private artwork: THREE.Object3D | null = null
  private yarnRest = new THREE.Vector3()
  private catToys?: CatToyController
  private catToyNavigationSafe = true
  private catToyOwnsReaction = false
  private toyMotionAllowed = true
  private elapsed = 0
  private lastFrame = 0
  /** Unclamped render interval; animation integration still caps long frames. */
  private frameInterval = 0
  private frameId = 0
  private idleTimer = 0
  private running = false
  private disposed = false
  private reducedMotion: boolean
  private motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')

  private onState: (state: NestState) => void
  /** 每帧回调，用于叠加增强表现层；参数为帧间隔秒数。 */
  private onFrame: (deltaTime: number) => void
  private canvas: HTMLCanvasElement
  /** 漫游时拥有环顾权的画布触点 id；null 表示当前没有画布触点（见 onCanvasPointerDownGuard）。 */
  private walkLookPointerId: number | null = null

  /**
   * 漫游模式单触点环顾守卫。两个问题同时存在：
   * 1. 第二个画布触点的 pointerdown 会把 OrbitControls 切进双指 DOLLY_ROTATE，
   *    旋转轴变成两指中点——拇指搭在屏幕边缘/误触画布时画面以中点乱甩；
   * 2. OrbitControls 的 pointermove 监听挂在整个画布上且不按 pointerId 过滤，
   *    任何未跟踪触点的 move 都会驱动单指旋转。
   * 所以漫游时只放行第一个画布触点（down+move），其余触点的 down/move 一律
   * stopImmediatePropagation 拦在 OrbitControls 之前（本监听先于其构造注册）。
   * 漫游里缩放本来已禁用，多指没有正向作用；庭院全景不受影响，双指缩放保留。
   */
  private onCanvasPointerDownGuard = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse') return
    if (this.mode !== 'walk') return
    if (this.walkLookPointerId === null) {
      this.walkLookPointerId = event.pointerId
      return
    }
    event.stopImmediatePropagation()
  }

  private onCanvasPointerMoveGuard = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse') return
    if (this.mode !== 'walk' || this.walkLookPointerId === null) return
    if (event.pointerId !== this.walkLookPointerId) event.stopImmediatePropagation()
  }

  private onCanvasPointerGoneGuard = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse') return
    if (event.pointerId === this.walkLookPointerId) this.walkLookPointerId = null
  }

  constructor(
    canvas: HTMLCanvasElement,
    reducedMotion: boolean,
    catFactory: CatFactory,
    onState: (state: NestState) => void = () => {},
    onFrame: (deltaTime: number) => void = () => {},
  ) {
    this.onState = onState
    this.onFrame = onFrame
    this.reducedMotion = reducedMotion
    this.canvas = canvas
    canvas.addEventListener('pointerdown', this.onCanvasPointerDownGuard, true)
    canvas.addEventListener('pointermove', this.onCanvasPointerMoveGuard, true)
    canvas.addEventListener('pointerup', this.onCanvasPointerGoneGuard, true)
    canvas.addEventListener('pointercancel', this.onCanvasPointerGoneGuard, true)
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 0.99
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    // Orbit gestures can reuse shadows because the light positions stay fixed.
    this.renderer.shadowMap.autoUpdate = false
    this.deviceCapabilities = detectDeviceCapabilities()
    this.quality = selectPreset(this.deviceCapabilities).name
    this.key.position.set(-3, 8, 6)
    this.key.castShadow = true
    this.key.shadow.autoUpdate = false
    const resourceBudget = getRenderResourceBudget(this.deviceCapabilities, {
      maxTextureSize: this.renderer.capabilities.maxTextureSize,
      maxAnisotropy: this.renderer.capabilities.getMaxAnisotropy(),
    })
    this.key.shadow.mapSize.set(resourceBudget.shadowMapSize, resourceBudget.shadowMapSize)
    this.key.shadow.radius = 2
    this.key.shadow.camera.left = this.key.shadow.camera.bottom = -6
    this.key.shadow.camera.right = this.key.shadow.camera.top = 6
    this.key.shadow.camera.near = 0.5
    this.key.shadow.camera.far = 24
    this.key.shadow.bias = -0.0003
    this.key.shadow.normalBias = 0.025
    this.fill.position.set(7, 5, -2)
    this.indoorTop.position.set(0, 2.95, 0)
    this.scene.add(this.hemi, this.key, this.fill, this.indoorTop)

    this.gardenLightLevel = this.timeOfDay.lamps

    this.house = buildHouse()
    this.room = buildRoom(catFactory, this.quality)
    this.catOutfits = createCatOutfits(this.room.catModel)
    this.roomFestivals = createRoomFestivals()
    this.room.group.add(this.roomFestivals.group)
    this.decor = buildRoomDecor(this.room.bedsideLandscape)
    delete this.room.group.userData.bedsideMountainTexture
    delete this.room.group.userData.bedsideMountainNightTexture
    delete this.room.group.userData.bedsideMountainPhases
    this.decor.roomWarm.shadow.autoUpdate = false
    this.room.group.add(this.decor.group)
    this.scene.add(this.house.group, this.room.group)
    const anisotropy = resourceBudget.maxAnisotropy
    this.decor.tvMaps.forEach((texture) => { texture.anisotropy = anisotropy })
    this.decor.artworks.forEach(({ map }) => { map.anisotropy = anisotropy })
    Object.values(this.room.bedsideLandscape.phases).forEach(texture => { texture.anisotropy = anisotropy })
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if ('map' in material && material.map instanceof THREE.Texture) {
          material.map.anisotropy = anisotropy
        }
      }
    })
    this.teaRest.copy(this.room.teaGroup.position)
    this.yarnRest.copy(this.room.yarn.position)
    this.room.cat.traverse((object) => { object.userData = { ...object.userData, interactive: true, kind: 'cat' } })
    this.decor.lampShade.userData = { ...this.decor.lampShade.userData, interactive: true, kind: 'lamp' }
    this.artwork = this.decor.artwork
    // Keep independent visibility and all animated/hit-test objects outside static batches.
    for (const object of [
      this.room.cat, this.room.yarn, this.decor.tvScreen, this.decor.lampShade,
      this.decor.hourHand, this.decor.minuteHand, ...this.decor.leaves,
    ]) object.userData.dynamic = true
    if (this.artwork) this.artwork.userData.dynamic = true
    this.house.group.updateWorldMatrix(true, true)
    const instance = new THREE.Matrix4()
    const world = new THREE.Matrix4()
    this.house.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || object.userData.hitTestOnly) return
      const geometry = object.geometry
      geometry.computeBoundingBox()
      const bounds = geometry.boundingBox!
      const addBounds = (matrix: THREE.Matrix4): void => {
        for (const x of [bounds.min.x, bounds.max.x]) {
          for (const y of [bounds.min.y, bounds.max.y]) {
            for (const z of [bounds.min.z, bounds.max.z]) {
              this.courtyardFitPoints.push(new THREE.Vector3(x, y, z).applyMatrix4(matrix))
            }
          }
        }
      }
      if (object instanceof THREE.InstancedMesh) {
        for (let i = 0; i < object.count; i++) {
          object.getMatrixAt(i, instance)
          addBounds(world.multiplyMatrices(object.matrixWorld, instance))
        }
      } else if (geometry instanceof THREE.CylinderGeometry && bounds.max.x - bounds.min.x > 3) {
        // Preserve the circular island outline instead of fitting empty square corners.
        const positions = geometry.getAttribute('position')
        for (let i = 0; i < positions.count; i++) {
          this.courtyardFitPoints.push(new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(object.matrixWorld))
        }
      } else addBounds(object.matrixWorld)
    })
    batchStaticMeshes(this.room.group)
    batchStaticMeshes(this.house.group)

    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enablePan = false
    this.controls.enableDamping = !reducedMotion
    this.controls.dampingFactor = 0.085
    this.controls.rotateSpeed = 0.55
    this.controls.zoomSpeed = 0.65
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE }
    this.controls.addEventListener('change', this.requestRender)
    const furniture = [
      [-3.95, -2.19, -2.98, -2.16], // Fireplace.
      [-1.88, 0.16, -2.98, -2.35], // TV cabinet.
      [-3.95, -3.38, 0.56, 2.12], // Bookshelf.
      [-2.98, -2.52, 1.77, 2.23], // Floor lamp.
      [3.02, 3.48, 1.87, 2.33], // Plant.
    ]
    const obstacles = furniture.map(([left, right, back, front]) => new THREE.Box3(
      new THREE.Vector3(left, 0, back), new THREE.Vector3(right, 3, front),
    ))
    this.walk = new RoomWalkthrough(
      this.camera,
      this.controls,
      [...this.room.obstacles, ...obstacles],
      this.house.garden.obstacles,
    )
    this.walk.setReducedMotion(reducedMotion)
    this.applyView('far')
    this.motionPreference.addEventListener('change', this.onMotionChange)
    document.addEventListener('visibilitychange', this.onVisibilityChange)
    window.addEventListener('blur', this.stopMoving)
    canvas.addEventListener('wheel', this.onWheel, { passive: false })
    this.emitState()
  }

  selectShelfBook(id: ShelfBookId): void {
    const volume = getShelfBook(id)
    if (!volume) return
    this.shelfBookId = volume.id
    if (volume.kind === 'journal') this.journalSection = volume.id as 'diary' | 'daily' | 'album'
    this.emitState()
  }

  private emitState(): void {
    const mode = this.transition?.target === 'inside' ? this.transition.mode : this.mode
    const spot = this.queuedSpot
      ?? (this.transition?.target === 'inside' && mode === 'walk' ? this.transition.spot : this.spot)
    const isDay = this.timeOfDay?.isDay ?? false
    this.emittedMusicPhase = isDay ? 'day' : 'night'
    this.onState({
      phase: this.phase, lightsOn: this.lightsOn, tvChannel: this.tvChannel, hovered: this.hovered,
      mode, spot, feedback: this.feedback,
      bookOpen: this.bookOpen, journalSection: this.journalSection, shelfBookId: this.shelfBookId, curtainsOpen: this.curtainsOpen,
      gardenLightsOn: this.gardenLightsOn, lying: this.walk.isLying, interaction: this.interaction,
      roomTimeMode: this.roomTimeMode, roomAmbience: this.roomAmbience, roomFestival: this.roomFestival, roomFestivalSeasonal: this.roomFestivalMode === 'seasonal', musicPhase: this.emittedMusicPhase,
      catSeasonalActivity: this.catSeasonalActivity,
    })
  }

  private applyView(view: View, mode: NestMode = 'overview', spot: NestSpot = 'entry'): void {
    this.walk.leave()
    this.view = view
    this.mode = mode
    this.spot = spot
    // 视角切换时重置环顾触点所有权，防止丢失的 pointerup 卡住守卫。
    this.walkLookPointerId = null
    this.house.group.visible = view === 'far'
    this.room.group.visible = view === 'inside'
    if (view !== 'inside') {
      this.roomFestivalMotionTime = -1
      this.resetRoomFestivalScale()
    }
    // 全景(overview)时隐藏围墙天花板，只留开放式俯视。walk 时才显示完整封闭房间。
    this.room.enclosure.visible = view === 'inside' && mode === 'walk'
    // Only the enclosed room needs a solid background; the miniature shares the page backdrop.
    this.scene.background = view === 'inside' && mode === 'walk'
      ? new THREE.Color(0xb6c5bf)
      : null
    this.clockDate = new Date()
    this.timeOfDay = gardenTime(this.clockDate, this.timeOfDay)
    this.emittedMusicPhase = this.timeOfDay.isDay ? 'day' : 'night'
    this.updateAtmosphere(this.clockDate, 0, true)
    this.resetView()
    this.refreshShadows()
  }

  /** Entry and frame rendering share the same visitor-local light/window targets. */
  private updateAtmosphere(date: Date, dt: number, snap = false): void {
    // Only the light sampler sees this clone. Cat routines, clock hands, minute
    // wakeups, seasons and courtyard lighting retain the real frame Date.
    let lightDate = date
    if (this.roomTimeMode === 'day' || this.roomTimeMode === 'night') {
      this.roomLightDate.setTime(date.getTime())
      this.roomLightDate.setHours(this.roomTimeMode === 'day' ? 12 : 23, 0, 0, 0)
      lightDate = this.roomLightDate
    }
    const atmosphere = this.roomAtmosphere = sampleRoomAtmosphere(lightDate, this.roomAtmosphere)
    const direct = snap || this.reducedMotion
    const alpha = direct ? 1 : 1 - Math.exp(-3 * dt)
    const intensity = (light: THREE.Light & { intensity: number }, target: number): void => {
      light.intensity = direct || Math.abs(light.intensity - target) < 0.0005
        ? target : THREE.MathUtils.lerp(light.intensity, target, alpha)
    }
    const color = (current: THREE.Color, target: THREE.Color): void => {
      current.lerp(target, alpha)
    }
    const weather = this.roomWeather = sampleRoomWeather(date, this.roomWeather)
    const actualWeatherKind = weather.kind
    const detail = sampleRoomLightDetail(atmosphere, this.view === 'inside' && this.roomLightDetailEnabled, this.roomTimeMode, this.roomLightDetailSample)
    const cue = this.catPresentationCue
    const cueColor = cue === 'rest' ? WINDOW_CUE_COLORS.rest
      : cue === 'pet' || cue === 'after-feed' ? WINDOW_CUE_COLORS.pet
        : cue === 'feed' ? WINDOW_CUE_COLORS.feed
          : cue === 'play' || cue === 'after-play' ? WINDOW_CUE_COLORS.play : WINDOW_CUE_COLORS.observe
    WINDOW_CUE_COLOR.copy(cueColor)
    this.room.contactMaterial.opacity = 0.42 * detail.contactOpacity
    const presentationScale = this.view === 'inside'
      ? catPresentationWindowScale(this.catPresentationCue) : 1
    const transmission = (1 - this.curtainProgress)
      * sampleRoomWeatherLink(weather, this.weatherLinked, this.roomTimeMode) * detail.windowScale * presentationScale
    const ambience = sampleRoomAmbience(this.roomAmbience, this.view === 'inside')
    if (this.indoorTop?.color) color(this.indoorTop.color, ROOM_AMBIENCE_TOP_COLOR.setHex(ambience.topColor))
    if (this.decor.roomWarm?.color) color(this.decor.roomWarm.color, ROOM_AMBIENCE_WARM_COLOR.setHex(ambience.warmColor))
    if (this.view === 'inside') {
      intensity(this.hemi, atmosphere.hemiIntensity * ambience.domesticScale + atmosphere.hemiWindowIntensity * transmission)
      intensity(this.key, atmosphere.keyIntensity * ambience.domesticScale + atmosphere.keyWindowIntensity * transmission)
      intensity(this.fill, atmosphere.fillIntensity * ambience.domesticScale + atmosphere.fillWindowIntensity * transmission)
      intensity(this.indoorTop, atmosphere.topIntensity * ambience.topScale)
      intensity(this.decor.roomWarm, atmosphere.warmIntensity * ambience.warmScale)
      const cueTint = cue && cue !== 'observe' ? transmission : 0
      WINDOW_AMBIENT_COLOR.copy(atmosphere.ambientColor).lerp(WINDOW_CUE_COLOR, 0.025 * cueTint)
      WINDOW_KEY_COLOR.copy(atmosphere.keyColor).lerp(WINDOW_CUE_COLOR, 0.08 * cueTint)
      WINDOW_FILL_COLOR.copy(atmosphere.fillColor).lerp(WINDOW_CUE_COLOR, 0.045 * cueTint)
      color(this.hemi.color, WINDOW_AMBIENT_COLOR)
      color(this.key.color, WINDOW_KEY_COLOR)
      color(this.fill.color, WINDOW_FILL_COLOR)
    } else {
      const day = this.timeOfDay.daylight
      intensity(this.hemi, 0.6 + day * 0.65)
      intensity(this.key, 0.8 + day * 1.8)
      intensity(this.fill, 0.5 + day * 0.5)
      intensity(this.indoorTop, 0)
      intensity(this.decor.roomWarm, atmosphere.warmIntensity)
      // Restore courtyard colors after leaving a timed indoor atmosphere.
      this.hemi.color.setHex(0xd9e6e5)
      this.fill.color.setHex(0xbfdce5)
      this.key.color.setHex(day > 0.8 ? 0xfff4e3 : day > 0 ? 0xffcda0 : 0xc5daff)
    }
    const patch = this.decor.moonPatch.material as THREE.MeshBasicMaterial
    patch.color.copy(atmosphere.patchColor)
    if (detail.warmth > 0) patch.color.lerp(WINDOW_PATCH_WARMTH, detail.warmth)
    patch.opacity = this.view === 'inside' ? Math.min(1, atmosphere.patchOpacity * transmission) : atmosphere.patchOpacity
    const { windowBase, windowOverlay, windowPhaseMaps } = this.decor
    const setMap = (material: THREE.MeshBasicMaterial, map: THREE.Texture): void => {
      if (material.map !== map) { material.map = map; material.needsUpdate = true }
    }
    setMap(windowBase.material, windowPhaseMaps[atmosphere.phaseFrom])
    setMap(windowOverlay.material, windowPhaseMaps[atmosphere.phaseTo])
    windowOverlay.material.opacity = atmosphere.phaseMix
    // Apply manual choice only to the existing window illustration, after actual
    // calendar weather has already driven any explicitly enabled light linkage.
    if (this.weatherPreviewMode !== 'auto') weather.kind = this.weatherPreviewMode
    updateRoomWeather(this.decor.windowWeather, weather, this.elapsed,
      !this.reducedMotion && this.quality !== 'low' && this.canShowCatExpression(),
      atmosphere.windowStrength)
    weather.kind = actualWeatherKind
    updateRoomSeasonalProp(this.decor.seasonalProp, weather.season)
  }

  private refreshShadows(): void {
    this.key.shadow.needsUpdate = true
    this.decor.roomWarm.shadow.needsUpdate = true
    this.renderer.shadowMap.needsUpdate = true
    this.shadowsDirty = false
    this.shadowElapsed = 0
  }

  resetView(): void {
    this.pointerCancel()
    const damping = this.controls.enableDamping
    this.controls.enableDamping = false
    this.controls.update()
    this.walk.stop()
    if (this.mode === 'walk') {
      this.spot ??= this.view === 'far' ? 'garden' : 'entry'
      const catTarget = this.spot === 'cat' && this.room.catHead
        ? this.room.catHead.getWorldPosition(new THREE.Vector3()) : undefined
      this.walk.enter(this.spot, catTarget)
      this.fovTarget = this.camera.fov
      this.controls.enableDamping = damping
      this.emitState()
      this.requestRender()
      return
    }
    this.controls.enableZoom = true
    this.controls.rotateSpeed = 0.55
    this.camera.fov = 36
    this.fovTarget = 36
    this.camera.near = 0.1
    this.camera.updateProjectionMatrix()
    const inside = this.view === 'inside'
    const target = new THREE.Vector3(0, inside ? 0.65 : 0, inside ? -0.15 : 0)
    const direction = new THREE.Vector3(inside ? 8.7 : 7, inside ? 7.6 : 6, 11).normalize()
    const fitDirection = direction.clone()
    const worldUp = new THREE.Vector3(0, 1, 0)
    const right = new THREE.Vector3().crossVectors(worldUp, fitDirection).normalize()
    const up = new THREE.Vector3().crossVectors(fitDirection, right)
    const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))
    const tanH = tanV * this.camera.aspect
    let distance = 0
    const fitPoint = (point: THREE.Vector3): void => {
      point.sub(target)
      distance = Math.max(distance, point.dot(fitDirection)
        + Math.max(Math.abs(point.dot(right)) / tanH, Math.abs(point.dot(up)) / tanV) * 1.1)
    }
    const fitBox = (bounds: THREE.Box3): void => {
      for (const x of [bounds.min.x, bounds.max.x]) {
        for (const y of [bounds.min.y, bounds.max.y]) {
          for (const z of [bounds.min.z, bounds.max.z]) {
            fitPoint(new THREE.Vector3(x, y, z))
          }
        }
      }
    }
    if (inside) {
      const bounds = new THREE.Box3(new THREE.Vector3(-4.2, -0.4, -3.2), new THREE.Vector3(4.2, 3.4, 3.2))
      // Reserve the full orbit envelope so tilting the room cannot crop its floor.
      for (let i = 0; i <= 8; i++) {
        for (const polar of [0.85, 0.99, 1.13]) {
          fitDirection.setFromSphericalCoords(1, polar, 0.12 + i * (1.05 - 0.12) / 8)
          right.crossVectors(worldUp, fitDirection).normalize()
          up.crossVectors(fitDirection, right)
          fitBox(bounds)
        }
      }
    } else {
      // Fit every permitted orbit using the unbatched silhouettes and instance locations.
      const point = new THREE.Vector3()
      for (let i = 0; i <= 8; i++) {
        for (const polar of [0.65, 0.9, 1.15, 1.4]) {
          fitDirection.setFromSphericalCoords(1, polar, -0.75 + i * 2.1 / 8)
          right.crossVectors(worldUp, fitDirection).normalize()
          up.crossVectors(fitDirection, right)
          for (const position of this.courtyardFitPoints) fitPoint(point.copy(position))
        }
      }
    }
    if (inside) distance *= this.camera.aspect < 1 ? 0.95 : 0.92
    // 竖屏庭院：适配包络按全部轨道角预留，默认角度下边缘仍有余量，稍拉近让房子更显眼
    else if (this.camera.aspect < 1) distance *= 0.93
    this.camera.position.copy(target).addScaledVector(direction, distance)
    this.camera.lookAt(target)
    this.controls.target.copy(target)
    this.controls.minDistance = distance * (inside ? 0.8 : 0.72)
    this.controls.maxDistance = distance * 1.35
    this.controls.minPolarAngle = inside ? 0.85 : 0.65
    this.controls.maxPolarAngle = inside ? 1.13 : 1.4
    this.controls.minAzimuthAngle = inside ? 0.12 : -0.75
    this.controls.maxAzimuthAngle = inside ? 1.05 : 1.35
    this.controls.update()
    this.controls.enableDamping = damping
    this.requestRender()
  }

  enterNest(): void { this.changeView('inside', 'walk') }
  inspectRoom(): void { this.changeView('inside', 'overview') }
  leaveNest(): void { this.changeView('far') }
  setMode(mode: NestMode): void { this.changeView('inside', mode) }

  visit(spot: NestSpot, preservePendingInteraction = false): void {
    if (isGardenSpot(spot)) {
      if (this.transition) {
        // 与室内一致：过渡中的花园请求并入队列而不是静默丢弃
        if (this.transition.target !== 'far' || this.transition.mode !== 'walk') return
        const request = resolveVisitRequest(this.transition.switched, this.transition.spot, spot)
        this.transition.spot = request.transitionSpot
        this.queuedSpot = request.queuedSpot
        this.emitState()
        this.requestRender()
        return
      }
      // 同一花园站点不重播镜头过渡
      if (this.view === 'far' && this.mode === 'walk' && this.spot === spot) return
      this.changeView('far', 'walk', spot, true)
      return
    }
    if (this.transition) {
      if (this.transition.target !== 'inside' || this.transition.mode !== 'walk') return
      const request = resolveVisitRequest(this.transition.switched, this.transition.spot, spot)
      this.transition.spot = request.transitionSpot
      this.queuedSpot = request.queuedSpot
      this.emitState()
      this.requestRender()
      return
    }
    if (this.phase === 'inside' && this.mode === 'walk' && this.spot === spot) return
    this.changeView('inside', 'walk', spot, true, preservePendingInteraction)
  }

  setMovement(forward: number, sideways: number): void {
    if (this.transition || this.mode !== 'walk') return
    this.walk.setMovement(forward, sideways)
    if (forward || sideways) this.pointerCancel()
    this.requestRender()
  }

  stopMoving = (): void => { this.walk?.stop() }

  private changeView(
    target: View,
    mode: NestMode = 'overview',
    spot: NestSpot = 'entry',
    force = false,
    preservePendingInteraction = false,
  ): void {
    if (this.transition || (!force && this.view === target && this.mode === mode)) return
    this.walk.stop()
    this.queuedSpot = null
    if (!preservePendingInteraction) this.pendingInteraction = null
    this.clearHover()
    this.hovered = null
    this.feedback = null
    this.feedbackTime = 0
    this.pointerStart = null
    if (this.reducedMotion) {
      this.applyView(target, mode, spot)
      this.phase = target
    } else {
      this.phase = target === 'inside' ? 'entering' : 'leaving'
      this.controls.enabled = false
      const duration = this.view === 'inside' && target === 'inside' ? 0.42 : 0.6
      this.transition = { target, mode, spot, elapsed: 0, switched: false, duration }
    }
    this.emitState()
    this.requestRender()
  }

  private finishTransition(): void {
    const queuedSpot = this.queuedSpot
    this.queuedSpot = null
    if (queuedSpot && (this.view === 'inside' || this.view === 'far') && this.mode === 'walk' && queuedSpot !== this.spot) {
      this.visit(queuedSpot, true)
      if (this.transition) return
    }
    if (this.pendingInteraction) {
      const kind = this.pendingInteraction
      this.pendingInteraction = null
      if (kind === 'yarn') {
        if (!this.playCatToy('yarn')) this.emitState()
      } else this.activate(kind)
    } else {
      this.emitState()
    }
  }

  activate(kind: NestInteraction, fromAtlas = false): void {
    if (kind === 'yarn' || kind === 'wand') {
      // The atlas explicitly promises to visit the yarn station first. Ordinary
      // toy clicks never queue; the atlas handoff is cancelled on pause/hide.
      if (fromAtlas && kind === 'yarn' && this.transition?.target === 'inside'
        && this.transition.spot === 'yarn' && this.running && !document.hidden && !this.bookOpen) {
        this.pendingInteraction = kind
      } else this.playCatToy(kind)
      return
    }
    // 户外交互
    if (kind === 'gardenLight' || kind === 'chime' || kind === 'swing' || kind === 'bench' || kind === 'tree' || kind === 'birdbath') {
      if (this.transition) return
      if (this.view !== 'far') {
        // 室内点户外物件：先走出房间到花园，落地后执行原交互（不再静默无反应）
        this.visit('garden')
        if (!this.transition) {
          this.activate(kind)
          return
        }
        this.pendingInteraction = kind
        this.feedback = '走出房间，来到院子里'
        this.feedbackTime = 2.8
        this.emitState()
        this.requestRender()
        return
      }
      if (kind === 'bench') { this.visit('bench'); return }
      if (kind === 'tree') {
        this.activity.tree = this.reducedMotion ? 0 : 1.4
        this.feedback = '树叶沙沙作响'
        this.feedbackTime = 2.4
        this.emitState()
        this.requestRender()
        return
      }
      if (kind === 'swing') {
        if (this.mode === 'walk' && this.spot !== 'swing') this.visit('swing')
        // 摆动中再次点击只续期不归零相位，避免座椅瞬间跳变
      this.activity.swing = this.reducedMotion ? 0 : Math.max(this.activity.swing, SWING_DURATION)
        this.feedback = '在秋千上轻轻摇晃'
        this.feedbackTime = 2.8
        this.emitState()
        this.requestRender()
        return
      }
      if (kind === 'birdbath') {
        // 小鸟扑棱翅膀、低头喝水，水面泛起涟漪；停不下来时也不硬撑动画
        this.activity.birdbath = this.reducedMotion ? 0 : 2.6
        this.feedback = '小鸟扑棱着翅膀来喝水'
        this.feedbackTime = 2.8
        this.emitState()
        this.requestRender()
        return
      }
      if (kind === 'gardenLight') {
        this.gardenLightsOn = !this.gardenLightsOn
        this.feedback = this.gardenLightsOn ? '庭院的灯亮了' : '庭院的灯已关上'
      } else {
        this.activity.chime = this.reducedMotion ? 0 : 3.8
        this.feedback = '风铃轻轻摇了摇'
      }
      this.feedbackTime = 2.8
      this.emitState()
      this.requestRender()
      return
    }

    // 门的交互
    if (kind === 'door') {
      if (this.view === 'far' && !this.transition) {
        this.enterNest()
        return
      }
      if (this.view === 'inside' && !this.transition) {
        this.visit('garden')
        this.feedback = '走出房间,来到院子里'
        this.feedbackTime = 2.8
        this.emitState()
        this.requestRender()
      }
      return
    }

    // 室内交互
    if (this.view !== 'inside' && this.transition?.target !== 'inside') return
    if (this.transition) {
      // 躺床过渡还没落地时的重复点击视为无操作，避免落座瞬间立即反向起身
      if (!(kind === 'bed' && this.transition.spot === 'bed' && !this.walk.isLying)) {
        this.pendingInteraction = kind
      }
      return
    }
    if (kind === 'lamp') this.lightsOn = !this.lightsOn
    if (kind === 'sofa') { this.visit('sofa'); this.feedback = '在沙发上坐一会儿' }
    if (kind === 'bed') {
      if (this.walk.isLying) {
        // 已经躺着，起身到床边
        this.visit('window')
        this.feedback = '起身了'
      } else {
        // 站着，躺下
        this.visit('bed')
        this.feedback = '躺在柔软的床上'
      }
    }
    if (kind === 'cat') {
      // Petting takes ownership immediately, including a burst of toy clicks.
      this.catToyOwnsReaction = false
      this.catToys?.reset()
      this.activity.yarn = 0
      this.catFurnitureInteractions = this.catFurnitureInteractions?.filter(event => event !== 'wand' && event !== 'yarn') ?? []
      this.updateCatToys(0)
      this.activity.cat = 2.4
      // All reactions share the physical nuzzle/squint; the overlay adds a distinct mood.
      const reactions = [
        { text: '麦麦把脸颊贴进你的手心', mood: 'calm' as const },
        { text: '麦麦竖起耳朵，好奇地看着你', mood: 'curious' as const },
        { text: '麦麦眯起眼睛，轻轻蹭着你的手', mood: 'affectionate' as const },
      ]
      const reaction = reactions[Math.floor(Math.random() * reactions.length)]!
      this.feedback = reaction.text
      this.catInteractionMood = reaction.mood
    }
    if (kind === 'fire') {
      this.activity.fire = 1.1
      // 多次添火时火焰更猛烈，最多 3 倍强度
      this.fireIntensity = Math.min(3, this.fireIntensity + 0.6)
      this.feedback = this.fireIntensity > 2.2 ? '炉火熊熊燃烧' : this.fireIntensity > 1.6 ? '炉火变旺了' : '炉火更暖了'
    }
    if (kind === 'feed') {
      this.catToyOwnsReaction = false
      this.activity.cat = 2.8
      // 喂食时猫咪会低头吃食物，显得很满足
      const feedReactions = ['猫咪吃得香喷喷', '小猫咪一边吃一边满足地叫', '猫咪摇着尾巴享受食物']
      this.feedback = feedReactions[Math.floor(Math.random() * feedReactions.length)]!
      this.catInteractionMood = 'calm'
    }
    if (kind === 'plant') {
      this.activity.plant = this.reducedMotion ? 0 : 2.2
      const pinwheel = this.decor.pinwheel
      pinwheel.userData.turned = !pinwheel.userData.turned
      pinwheel.rotation.z = pinwheel.userData.turned ? Math.PI / 4 : 0
      this.shadowsDirty = true
      this.feedback = pinwheel.userData.turned ? '给绿萝浇了点水，纸风车迎着光转了转' : '纸风车回到原位，绿萝喝饱了水'
      this.feedbackTime = 2.8
    }
    if (kind === 'art') {
      this.artIndex = (this.artIndex + 1) % this.decor.artworks.length
      const artwork = this.decor.artworks[this.artIndex]!
      // 换图写回源材质，鼠标离开后恢复 hover 时仍保留刚选的画。
      const material = (this.hoverMesh === this.decor.artwork ? this.hoverMaterials : this.decor.artwork.material) as THREE.MeshStandardMaterial
      material.map = artwork.map
      this.refreshHover()
      this.activity.art = this.reducedMotion ? 0 : 1.2
      this.feedback = `换上《${artwork.title}》`
    }
    if (kind === 'tea' && this.activity.tea === 0) this.activity.tea = 3.2
    if (kind === 'book') this.bookOpen = !this.bookOpen
    if (kind === 'curtain') this.curtainsOpen = !this.curtainsOpen
    if (kind === 'tv') {
      this.tvChannel = (this.tvChannel + 1) % TV_CHANNELS.length
      this.feedback = ['电视已关闭', '暖色放映', '山间暮色'][this.tvChannel]!
    }
    if (kind === 'lamp') this.feedback = this.lightsOn ? '灯亮了' : '灯已关上'
    if (kind === 'tea') this.feedback = '茶还是温热的'
    if (kind === 'book') this.feedback = this.bookOpen ? `翻开《${getShelfBook(this.shelfBookId)?.title ?? '我们的日记'}》` : '把书轻轻合上'
    if (kind === 'curtain') this.feedback = this.curtainsOpen
      ? `窗外的光透进来了 · ${ROOM_WEATHER_LABEL}` : '留一室温柔的灯光'
    if (['tv', 'lamp', 'sofa', 'fire', 'yarn', 'art', 'tea', 'curtain', 'bed', 'plant'].includes(kind)) {
      // Bounded FIFO: furniture events may arrive while a camera transition pauses
      // the cat, but never retain an unbounded interaction history.
      this.catFurnitureInteractions ??= []
      if (this.catFurnitureInteractions.length >= 8) this.catFurnitureInteractions.shift()
      this.catFurnitureInteractions.push(kind)
    }
    this.interaction = { kind, revision: (this.interaction?.revision ?? 0) + 1 }
    this.feedbackTime = 2.8
    this.emitState()
    this.requestRender()
  }

  /** Presentation-only toy: no camera movement, routes or cat-root transforms. */
  playCatToy(kind: CatToyKind): boolean {
    if ((kind !== 'wand' && kind !== 'yarn') || !this.canShowCatExpression()
      || this.catToyNavigationSafe === false) return false
    this.catToys ??= new CatToyController()
    const motion = !this.reducedMotion && this.quality !== 'low' && this.toyMotionAllowed !== false
    this.catToys.kick(kind, motion)
    this.catToyOwnsReaction = true
    this.activity.cat = motion || this.reducedMotion ? 2.4 : 0
    this.activity.yarn = motion ? 2.4 : 0
    this.catInteractionMood = 'playful'
    this.catFurnitureInteractions ??= []
    if (this.catFurnitureInteractions.length >= 8) this.catFurnitureInteractions.shift()
    this.catFurnitureInteractions.push(kind)
    this.feedback = kind === 'wand'
      ? motion ? '轻轻晃动逗猫棒，麦麦竖起耳朵' : '麦麦竖起耳朵，看着逗猫棒'
      : motion ? '毛线球轻轻滚动，麦麦的眼睛跟着它转' : '麦麦好奇地看着毛线球'
    this.feedbackTime = 2.8
    this.interaction = { kind, revision: (this.interaction?.revision ?? 0) + 1 }
    this.updateCatToys(0)
    this.emitState()
    this.requestRender()
    return true
  }

  isCatToyPlaying(): boolean { return Boolean(this.catToys?.getSample().kind) }

  /** Enhanced navigation owns this gate; never freeze an authored jump for play. */
  setCatToyAvailability(safe: boolean, motion: boolean): void {
    this.catToyNavigationSafe = safe
    this.toyMotionAllowed = motion
  }

  setRoomGrowth(ids: readonly string[]): void {
    if (this.disposed || !this.decor?.growth) return
    if (applyRoomGrowthDecor(this.decor.growth, ids)) {
      this.shadowsDirty = true
      this.requestRender()
    }
  }

  setFurnitureLayout(layout: FurnitureLayoutId): void {
    if (this.disposed || !applyFurnitureLayout(this.decor.growth.items, layout)) return
    this.shadowsDirty = true
    this.requestRender()
  }

  setCatOutfit(outfit: CatOutfit): void {
    if (this.disposed || !this.catOutfits.setSelected(outfit)) return
    this.shadowsDirty = true
    this.requestRender()
  }

  setRoomFestival(festival: RoomFestival): void {
    if (this.disposed || !['none', 'spring', 'winter'].includes(festival)) return
    const changed = this.roomFestivals.setSelected(festival)
    this.roomFestival = festival
    this.roomFestivalMode = 'manual'
    if (changed) {
      this.roomFestivalMotionTime = !this.reducedMotion && this.view === 'inside' && festival !== 'none' ? 0 : -1
      this.resetRoomFestivalScale()
      this.requestRender()
    }
    this.emitState()
  }

  private resetRoomFestivalScale(): void {
    for (const theme of this.roomFestivals.group.children) theme.scale.setScalar(1)
  }

  /** Trusted local UI chooses only finite existing-light presentation presets. */
  setRoomAmbience(value: unknown): boolean {
    if (!isRoomAmbienceId(value) || value === this.roomAmbience || !this.running || this.disposed
      || document.hidden || this.view !== 'inside' || this.phase !== 'inside' || this.transition || this.bookOpen) return false
    this.roomAmbience = value
    this.updateAtmosphere(this.clockDate, 0, true)
    this.shadowsDirty = true
    this.emitState()
    this.requestRender()
    return true
  }

  getRoomAmbience(): RoomAmbienceId { return this.roomAmbience }

  setSeasonalRoomFestivals(enabled: boolean): void {
    if (this.disposed || typeof enabled !== 'boolean') return
    this.roomFestivalMode = enabled ? 'seasonal' : 'manual'
    if (enabled) {
      this.roomFestival = seasonalRoomFestival(this.clockDate)
      if (this.roomFestivals.setSelected(this.roomFestival)) {
        this.roomFestivalMotionTime = !this.reducedMotion && this.view === 'inside' && this.roomFestival !== 'none' ? 0 : -1
        this.resetRoomFestivalScale()
      }
    }
    this.emitState()
    this.requestRender()
  }

  private updateCatToys(dt: number): void {
    if (!this.catToys || !this.decor?.catWand || !this.yarnRest) return
    const active = this.canShowCatExpression()
    if (!active && this.catToys.getSample().kind) {
      this.activity.yarn = 0
      if (this.catToyOwnsReaction) {
        this.activity.cat = 0
        this.catToyOwnsReaction = false
        if (this.catInteractionMood === 'playful') this.catInteractionMood = null
      }
      this.catFurnitureInteractions = this.catFurnitureInteractions.filter(kind => kind !== 'wand' && kind !== 'yarn')
    }
    const sample = this.catToys.update(dt,
      !this.reducedMotion && this.quality !== 'low' && this.toyMotionAllowed !== false, active)
    const yarn = this.room.yarn
    const x = this.yarnRest.x + (sample.kind === 'yarn' ? sample.x : 0)
    const y = this.yarnRest.y + (sample.kind === 'yarn' ? sample.lift : 0)
    const z = this.yarnRest.z + (sample.kind === 'yarn' ? sample.z : 0)
    const turn = sample.kind === 'yarn' ? sample.turn : 0
    const wand = this.decor.catWand
    const wandTurn = -0.34 + (sample.kind === 'wand' ? sample.turn * 0.35 : 0)
    const lureTurn = sample.kind === 'wand' ? sample.lure : 0
    if (yarn.position.x !== x || yarn.position.y !== y || yarn.position.z !== z
      || yarn.rotation.z !== turn || wand.group.rotation.z !== wandTurn || wand.string.rotation.z !== lureTurn) {
      this.shadowsDirty = true
    }
    yarn.position.set(x, y, z)
    yarn.rotation.z = turn
    wand.group.rotation.z = wandTurn
    wand.string.rotation.z = lureTurn
  }

  consumeCatInteractionMood(): 'calm' | 'curious' | 'affectionate' | 'playful' | null {
    const mood = this.catInteractionMood
    this.catInteractionMood = null
    return mood
  }

  consumeCatFurnitureInteraction(): NestInteraction | null {
    return this.catFurnitureInteractions?.shift() ?? null
  }

  setRoomTimeMode(mode: RoomTimeMode): void {
    if (this.disposed || !['auto', 'day', 'night'].includes(mode) || mode === this.roomTimeMode) return
    this.roomTimeMode = mode
    this.updateAtmosphere(this.clockDate, 0, true)
    this.shadowsDirty = true
    this.emitState()
    this.requestRender()
  }

  setRoomWeatherLink(enabled: boolean): void {
    if (this.disposed || enabled === this.weatherLinked) return
    this.weatherLinked = enabled
    this.updateAtmosphere(this.clockDate, 0, true)
    this.shadowsDirty = true
    this.requestRender()
  }

  setRoomWeatherPreview(mode: 'auto' | RoomWeatherKind): void {
    if (this.disposed || !['auto', 'rain', 'cloud', 'snow'].includes(mode) || mode === this.weatherPreviewMode) return
    this.weatherPreviewMode = mode
    this.updateAtmosphere(this.clockDate, 0, true)
    this.shadowsDirty = true
    this.requestRender()
  }

  setCatSeasonalActivity(activity: CatSeasonalActivity | null): void {
    if (this.disposed || activity === this.catSeasonalActivity) return
    this.catSeasonalActivity = activity
    this.emitState()
  }

  setRoomLightDetail(enabled: boolean): void {
    if (this.disposed || enabled === this.roomLightDetailEnabled) return
    this.roomLightDetailEnabled = enabled
    this.updateAtmosphere(this.clockDate, 0, true)
    this.requestRender()
  }

  setCatPresentationCue(cue: CatPresentationCue | null): void {
    if (this.disposed || (cue !== null && !['rest', 'observe', 'play', 'feed', 'pet', 'after-feed', 'after-play'].includes(cue))) return
    if (this.catPresentationCue === cue) return
    this.catPresentationCue = cue
    if (this.view === 'inside') {
      this.updateAtmosphere(this.clockDate, 0)
      this.requestRender()
    }
  }

  getRoomContactShadowScale(): number { return this.roomLightDetailSample.contactOpacity }
  getRoomTimeMode(): RoomTimeMode { return this.roomTimeMode }

  isCatReacting(): boolean { return this.activity.cat > 0 || this.isCatToyPlaying() }

  canShowCatExpression(): boolean {
    return this.running && !this.disposed && !document.hidden
      && this.view === 'inside' && this.phase === 'inside'
      && !this.transition && !this.bookOpen
  }

  /** Bounded presentation only: no object discovery, private data or text input. */
  reactToVisitor(mood: VisitorMood): boolean {
    if (!['calm', 'curious', 'affectionate', 'playful'].includes(mood) || !this.canShowCatExpression()) return false
    const now = performance.now()
    if (!Number.isFinite(now) || now - this.visitorReactionAt < 1000) return false
    this.visitorReactionAt = now
    this.catToyOwnsReaction = false
    this.activity.cat = 2.4
    this.catInteractionMood = mood
    this.requestRender()
    return true
  }

  canAnimateCat(): boolean {
    return this.canShowCatExpression() && !this.reducedMotion
  }

  invalidateCatShadow(): void {
    // Called by the enhanced layer inside the current frame; never enqueue an
    // extra frame here (a frozen reduced-motion sample can otherwise self-loop).
    this.shadowsDirty = true
  }

  rotate(horizontal: number, vertical = 0): void {
    if (this.transition) return
    this.pointerCancel()
    this.controls.rotateLeft(horizontal)
    this.controls.rotateUp(vertical)
    this.controls.update()
    this.requestRender()
  }

  zoom(closer: boolean): void {
    if (this.transition) return
    this.pointerCancel()
    if (this.mode === 'walk') {
      this.fovTarget = THREE.MathUtils.clamp(this.fovTarget + (closer ? -5 : 5), 44, 82)
      if (this.reducedMotion) {
        this.camera.fov = this.fovTarget
        this.camera.updateProjectionMatrix()
      }
      this.requestRender()
      return
    }
    if (closer) this.controls.dollyIn(0.9)
    else this.controls.dollyOut(0.9)
    this.controls.update()
    this.requestRender()
  }

  private onWheel = (event: WheelEvent): void => {
    if (this.mode !== 'walk' || this.transition) return
    event.preventDefault()
    this.zoom(event.deltaY < 0)
  }

  pointerDown(event: PointerEvent): void {
    if (!event.isPrimary) { this.pointerStart = null; return }
    if (this.transition || event.button !== 0) return
    this.pointerStart = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false }
  }

  pointerMove(event: PointerEvent): void {
    if (this.pointerStart) {
      if (Math.hypot(event.clientX - this.pointerStart.x, event.clientY - this.pointerStart.y) > 6) {
        this.pointerStart.moved = true
        if (this.hovered || this.hoverMesh) {
          this.clearHover()
          this.hovered = null
          this.emitState()
        }
      }
      return
    }
    if (event.pointerType !== 'mouse' || this.transition || this.walk.moving) return
    // 高轮询率鼠标（125-1000Hz）逐事件全场景射线太重：只记最新坐标，每帧最多拾取一次
    this.pointerPending = { x: event.clientX, y: event.clientY }
    if (!this.pickFrame) {
      this.pickFrame = window.requestAnimationFrame(() => {
        this.pickFrame = 0
        const pending = this.pointerPending
        this.pointerPending = null
        if (pending) this.updateHover(pending.x, pending.y)
      })
    }
  }

  pointerUp(event: PointerEvent): void {
    const gesture = this.pointerStart
    if (gesture?.id !== event.pointerId) return
    this.pointerStart = null
    if (!gesture.moved && event.type !== 'pointercancel') {
      const hit = this.pick(event.clientX, event.clientY)
      if (hit) {
        if (hit.kind === 'book') {
          const section = hit.object?.userData.journalSection
          const volume = getShelfBook(hit.object?.userData.shelfBookId) ?? getShelfBook(section) ?? getShelfBook('diary')!
          this.shelfBookId = volume.id
          if (volume.kind === 'journal') this.journalSection = volume.id as 'diary' | 'daily' | 'album'
        }
        this.activate(hit.kind)
      }
    }
  }

  pointerCancel(): void {
    cancelAnimationFrame(this.pickFrame)
    this.pickFrame = 0
    this.pointerPending = null
    this.pointerStart = null
    if (this.hovered || this.hoverMesh) {
      this.clearHover()
      this.hovered = null
      this.emitState()
    }
  }

  /** Sampled by the optional touch overlay at <=8Hz, never by the render loop.
   * Reuse real picking so a hint cannot reveal or activate an object through a wall.
   * Books deliberately keep their own per-volume picking/selection semantics.
   */
  getInteractionHotspots(): NestHotspot[] {
    if (this.disposed || this.view !== 'inside' || this.phase !== 'inside'
      || this.transition || this.bookOpen || this.pointerStart
      || this.walkLookPointerId !== null || this.walk.moving) return []
    const rect = this.renderer.domElement.getBoundingClientRect()
    if (rect.width < 100 || rect.height < 100) return []
    this.camera.updateWorldMatrix(true, false)
    // Sampling can precede the next render (especially in reduced-motion mode).
    // Refresh descendants too: raycasting does not update their world matrices.
    this.room.group.updateWorldMatrix(true, true)
    const candidates: Array<[NestHotspot['kind'], string, THREE.Object3D | undefined, number]> = [
      ['cat', '摸摸麦麦', this.room.catHead, 0],
      ['tea', '喝杯茶', this.room.teaGroup, 0.05],
      ['lamp', this.lightsOn ? '关灯' : '开灯', this.decor.lampShade, 0],
      ['curtain', this.curtainsOpen ? '拉上窗帘' : '拉开窗帘', this.decor.curtains[0], 0],
    ]
    const result: NestHotspot[] = []
    const point = new THREE.Vector3()
    for (const [kind, label, anchor, lift] of candidates) {
      if (!anchor) continue
      let visible = true
      for (let node: THREE.Object3D | null = anchor; node; node = node.parent) {
        if (!node.visible) { visible = false; break }
      }
      if (!visible) continue
      anchor.localToWorld(point.set(0, lift, 0)).project(this.camera)
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || point.z < -1 || point.z > 1) continue
      const x = (point.x + 1) * rect.width / 2
      const y = (1 - point.y) * rect.height / 2
      // Reserve a full touch target/label; never clamp offscreen targets into view.
      if (x < 48 || x > rect.width - 48 || y < 36 || y > rect.height - 48) continue
      if (this.pick(rect.left + x, rect.top + y)?.kind !== kind) continue
      if (result.some((other) => Math.abs(other.x - x) < 96 && Math.abs(other.y - y) < 52)) continue
      result.push({ kind, label, x, y })
    }
    return result
  }

  private updateHover(clientX: number, clientY: number): void {
    const hit = this.pick(clientX, clientY)
    const next = hit?.kind ?? null
    if (next !== this.hovered || (hit?.object ?? null) !== this.hoverMesh) {
      this.setHover(hit?.object ?? null)
      this.hovered = next
      this.emitState()
    }
  }

  private pick(clientX: number, clientY: number): PickedInteraction | null {
    if (this.transition) return null
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.pointer.set(((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1)
    this.ray.setFromCamera(this.pointer, this.camera)
    const hits = this.ray.intersectObject(this.view === 'inside' ? this.room.group : this.house.group, true)
    const swingDistance = hits.find(({ object }) => this.interactionKind(object) === 'swing')?.distance ?? Infinity
    for (const hit of hits) {
      let object: THREE.Object3D | null = hit.object
      let visible = true
      let kind: NestInteraction | null = null
      let visual: THREE.Mesh | null = null
      while (object) {
        if (!object.visible) { visible = false; break }
        if (!kind && object.userData.interactive) kind = object.userData.kind as NestInteraction
        if (!visual && object instanceof THREE.Mesh && object.material) {
          const materials = Array.isArray(object.material) ? object.material : [object.material]
          if (materials.some((material) => material.visible)) visual = object
        }
        object = object.parent
      }
      if (!visible) continue
      if (kind) return {
        kind,
        // fireHit 是不可见网格，沿父链找不到可见材质，兜底指到火焰本体才有 hover 辉光
        object: visual ?? (kind === 'lamp' ? this.decor.lampShade
          : kind === 'chime' ? this.house.chimeCap
          : kind === 'fire' ? this.decor.firePatch
          : null),
      }
      const mesh = hit.object as THREE.Mesh
      if (!mesh.isMesh) continue
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      if (materials.some((material) => material.visible && !material.transparent)
        && !canPassPickBlocker(hit.object, 'swing', hit.distance, swingDistance)) return null
    }
    return null
  }

  private interactionKind(object: THREE.Object3D): NestInteraction | null {
    let current: THREE.Object3D | null = object
    while (current) {
      if (!current.visible) return null
      if (current.userData.interactive) return current.userData.kind as NestInteraction
      current = current.parent
    }
    return null
  }

  private setHover(mesh: THREE.Mesh | null): void {
    if (mesh === this.hoverMesh) return
    this.clearHover()
    if (!mesh) return
    const original = mesh.material
    const materials = (Array.isArray(original) ? original : [original]).map((material) => material.clone())
    mesh.material = Array.isArray(original) ? materials : materials[0]!
    this.hoverMesh = mesh
    this.hoverMaterials = original
    this.refreshHover()
    this.requestRender()
  }

  private refreshHover(): void {
    if (!this.hoverMesh || !this.hoverMaterials) return
    const sources = Array.isArray(this.hoverMaterials) ? this.hoverMaterials : [this.hoverMaterials]
    const current = this.hoverMesh.material
    const materials = Array.isArray(current) ? current : [current]
    materials.forEach((material, index) => {
      const source = sources[index]!
      const mapChanged = 'map' in material && 'map' in source && material.map !== source.map
      material.copy(source)
      if (mapChanged) material.needsUpdate = true
      if (material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshPhongMaterial) {
        material.emissive.multiplyScalar(material.emissiveIntensity).add(HOVER_GLOW)
        material.emissiveIntensity = 1
      } else if ('color' in material && material.color instanceof THREE.Color) {
        material.color.multiplyScalar(1.18)
      }
    })
  }

  private clearHover(): void {
    if (!this.hoverMesh || !this.hoverMaterials) {
      this.hoverMesh = null
      this.hoverMaterials = null
      return
    }
    const current = this.hoverMesh.material
    for (const material of Array.isArray(current) ? current : [current]) material.dispose()
    this.hoverMesh.material = this.hoverMaterials
    this.hoverMesh = null
    this.hoverMaterials = null
    this.requestRender()
  }

  /** Last-resort mobile fallback after the effect ladder. Never change camera or restore automatically. */
  degradeMobileRendering(): boolean {
    if (this.disposed || !this.deviceCapabilities.isMobile || this.mobileRenderScale < 1) return false
    this.mobileRenderScale = 0.75
    const size = this.renderer.getSize(new THREE.Vector2())
    this.renderer.setPixelRatio(this.renderer.getPixelRatio() * this.mobileRenderScale)
    this.renderer.setSize(size.x, size.y, false)
    this.requestRender()
    return true
  }

  resize(width: number, height: number): void {
    if (!width || !height || this.disposed) return
    // Keep device selection consistent with construction; refresh only screen DPR.
    const caps = this.deviceCapabilities ?? detectDeviceCapabilities()
    const pixelRatio = getRenderPixelRatio({ ...caps, devicePixelRatio: window.devicePixelRatio || 1 },
      width, height, this.renderer.capabilities.maxTextureSize) * (this.mobileRenderScale ?? 1)
    this.renderer.setPixelRatio(pixelRatio)
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    if (this.mode !== 'walk') this.resetView()
    this.requestRender()
  }

  start(): void {
    if (this.running || this.disposed) return
    this.running = true
    this.lastFrame = 0
    this.requestRender()
  }

  /** 暂停渲染循环，保留场景状态以便之后继续。 */
  stop(): void {
    if (!this.running) return
    this.running = false
    if (this.pendingInteraction === 'yarn') this.pendingInteraction = null
    this.updateCatToys(0)
    cancelAnimationFrame(this.frameId)
    this.frameId = 0
    window.clearTimeout(this.idleTimer)
    this.idleTimer = 0
  }

  /** Capture a fresh scene only, with no simulation step or DOM/private overlays. */
  capturePhoto(): Promise<Blob> {
    if (this.disposed || document.hidden || this.bookOpen || this.transition || this.view !== 'inside') {
      return Promise.reject(new Error('请回到屋内，等场景停稳后再拍摄。'))
    }
    return captureScenePhoto(this.renderer.domElement, () => this.renderer.render(this.scene, this.camera))
  }

  /** 当前是否处于运行状态。 */
  isRunning(): boolean { return this.running }

  /** 阅读遮罩后的背景已停稳；按需重绘仍可刷新尺寸或恢复可见性。 */
  isReadingPaused(): boolean {
    return this.bookOpen && !this.transition
      && this.room.bookCover.rotation.z === Number(this.room.bookCover.userData.openRotationZ)
  }

  private requestRender = (): void => {
    if (!this.running || this.disposed || document.hidden || this.frameId) return
    window.clearTimeout(this.idleTimer)
    this.idleTimer = 0
    this.frameId = requestAnimationFrame(this.frame)
  }

  private frame = (now: number): void => this.renderFrame(now)

  private renderFrame(now: number): void {
    this.frameId = 0
    if (this.disposed || document.hidden || !this.running) return
    this.frameInterval = this.lastFrame ? Math.max(0, (now - this.lastFrame) / 1000) : 0
    const dt = Math.min(this.frameInterval, 0.05)
    this.lastFrame = now
    if (!this.reducedMotion) this.elapsed += dt
    const t = this.reducedMotion ? 0 : this.elapsed
    if (this.feedbackTime > 0) {
      this.feedbackTime = Math.max(0, this.feedbackTime - dt)
      if (!this.feedbackTime) { this.feedback = null; this.emitState() }
    }
    if (this.transition) {
      this.transition.elapsed += dt
      const p = Math.min(1, this.transition.elapsed / this.transition.duration)
      this.renderer.domElement.style.opacity = String(1 - Math.sin(p * Math.PI) * 0.96)
      if (p >= 0.5 && !this.transition.switched) {
        this.transition.switched = true
        this.applyView(this.transition.target, this.transition.mode, this.transition.spot)
      }
      if (p === 1) {
        this.phase = this.transition.target
        this.transition = null
        this.controls.enabled = true
        this.renderer.domElement.style.opacity = '1'
        this.finishTransition()
      }
    }
    if (this.mode === 'walk' && !this.transition && this.walk.update(dt) && this.spot !== null) {
      this.spot = null
      this.hovered = null
      this.emitState()
    }
    this.controls.dampingFactor = 1 - Math.exp(-Math.max(dt, 1 / 240) / 0.075)
    this.controls.update(dt)
    if (Math.abs(this.camera.fov - this.fovTarget) > 0.01) {
      this.camera.fov = this.reducedMotion ? this.fovTarget : THREE.MathUtils.damp(this.camera.fov, this.fovTarget, 16, dt)
      this.camera.updateProjectionMatrix()
    }
    const motion = !this.reducedMotion
    if (this.roomFestivalMotionTime >= 0) {
      if (!motion || this.view !== 'inside') {
        this.roomFestivalMotionTime = -1
        this.resetRoomFestivalScale()
      } else {
        this.roomFestivalMotionTime += dt
        if (this.roomFestivalMotionTime >= 0.36) {
          this.roomFestivalMotionTime = -1
          this.resetRoomFestivalScale()
        } else {
          const settle = 1 + 0.08 * Math.exp(-10 * this.roomFestivalMotionTime) * Math.sin(20 * this.roomFestivalMotionTime)
          const selected = this.roomFestival === 'spring' ? 'spring' : 'winter'
          for (const theme of this.roomFestivals.group.children) theme.scale.setScalar(theme.name.endsWith(selected) ? settle : 1)
        }
      }
    }
    for (const key of ACTIVITY_KEYS) {
      this.activity[key] = Math.max(0, this.activity[key] - dt)
    }
    // 停稳后相位归零，下一次点击从竖直位置起摆
    if (this.activity.swing === 0) this.swingPhase = 0
    // 火焰强度随时间衰减，没有新的火焰添加时逐渐回到基础
    if (this.activity.fire <= 0) {
      this.fireIntensity = THREE.MathUtils.damp(this.fireIntensity, 1, 0.8, dt)
    }
    const chimeTime = 3.8 - this.activity.chime
    const chimeStrength = motion && this.view === 'far' ? this.activity.chime / 3.8 : 0
    const chimeAngle = Math.sin(chimeTime * 8) * chimeStrength * 0.17
    if (this.house.chime.rotation.z !== chimeAngle) this.shadowsDirty = true
    this.house.chime.rotation.z = chimeAngle
    this.house.chime.rotation.x = Math.sin(chimeTime * 6) * chimeStrength * 0.09
    this.house.chimeTubes.forEach((tube, index) => {
      tube.rotation.x = Math.sin(chimeTime * (9 + index * 0.5)) * chimeStrength * 0.16
      tube.rotation.z = Math.sin(chimeTime * 11 + index) * chimeStrength * 0.1
    })
    // 秋千：振幅随剩余时间线性衰减，停下时正好回到竖直。相位独立累加，
    // 摆动中再点续期时座椅从当前角度继续摆，不会瞬跳回竖直。
    if (motion && this.activity.swing > 0) this.swingPhase += dt * 2.4
    const swingStrength = motion ? this.activity.swing / SWING_DURATION : 0
    const swingAngle = Math.sin(this.swingPhase) * swingStrength * 0.42
    if (this.house.garden.swingPivot.rotation.x !== swingAngle) this.shadowsDirty = true
    this.house.garden.swingPivot.rotation.x = swingAngle
    this.walk.followSwing(swingAngle)
    // 摇树：树冠带相位差的轻摆，随剩余时间衰减归零
    if (motion && this.activity.tree > 0) {
      const decay = this.activity.tree / 1.4
      this.house.treeCrowns.forEach((crown, index) => {
        const wobble = Math.sin((1.4 - this.activity.tree) * 9 + index * 1.3) * 0.05 * decay
        if (crown.rotation.z !== wobble) { crown.rotation.z = wobble; this.shadowsDirty = true }
      })
    } else if (this.house.treeCrowns.some((crown) => crown.rotation.z !== 0)) {
      for (const crown of this.house.treeCrowns) crown.rotation.z = 0
      this.shadowsDirty = true
    }
    // 鸟浴盆：小鸟扑棱翅膀 + 低头喝水，水面涟漪从中心扩散淡出
    const bathProgress = 1 - this.activity.birdbath / 2.6
    const bathActive = motion && this.activity.birdbath > 0
    this.house.garden.birds.forEach((bird, index) => {
      const flap = bathActive
        ? Math.sin(bathProgress * Math.PI * 9 + index * 1.7) * 0.55 * Math.sin(bathProgress * Math.PI)
        : 0
      bird.wings.forEach((wing) => {
        const angle = Number(wing.userData.restZ) + flap * Number(wing.userData.side)
        if (wing.rotation.z !== angle) this.shadowsDirty = true
        wing.rotation.z = angle
      })
      const headAngle = bathActive
        ? -0.55 * Math.max(0, Math.sin(bathProgress * Math.PI * 4 + index * 2.1)) * Math.sin(bathProgress * Math.PI)
        : 0
      const birdY = Number(bird.group.userData.restY)
        + (bathActive ? Math.abs(Math.sin(bathProgress * Math.PI * 6 + index)) * 0.012 : 0)
      if (bird.head.rotation.x !== headAngle || bird.group.position.y !== birdY) this.shadowsDirty = true
      bird.head.rotation.x = headAngle
      bird.group.position.y = birdY
    })
    const ripple = this.house.garden.birdbathRipple
    if (bathActive) {
      // 一圈涟漪从盆心扩到盆沿再淡掉，循环两次
      const p = (bathProgress * 1.6) % 1
      ripple.scale.setScalar(0.34 + p * 0.72)
      ripple.material.opacity = 0.5 * (1 - p)
      ripple.visible = true
    } else if (ripple.visible) {
      ripple.visible = false
      ripple.material.opacity = 0
      ripple.scale.setScalar(1)
    }
    this.house.smoke.forEach((sprite) => {
      const offset = Number(sprite.userData.phase ?? 0)
      const p = (t / 6 + offset) % 1
      const origin = sprite.userData.origin as THREE.Vector3 | undefined
      if (origin) sprite.position.copy(origin)
      sprite.position.x += Math.sin(p * 4 + offset) * p * 0.2
      sprite.position.y += p * 1.2
      sprite.scale.setScalar(0.16 + p * 0.45)
      sprite.material.opacity = 0.2 * Math.sin(p * Math.PI)
    })
    this.house.fireflies.forEach((sprite) => {
      const seed = sprite.userData.seed as { a: number; r: number; y: number; sp: number }
      const angle = seed.a + t * seed.sp * 0.3
      sprite.position.set(Math.cos(angle) * seed.r, seed.y - 0.5 + Math.sin(t * 0.7 + seed.a) * 0.08, Math.sin(angle) * seed.r)
      sprite.material.opacity = 0.3 + Math.sin(t + seed.a) * 0.12
    })
    const attention = this.activity.cat > 0
    const previousAttention = this.catAttention
    this.catAttention = motion
      ? THREE.MathUtils.damp(this.catAttention, attention ? 1 : 0, attention ? 9 : 6, dt)
      : attention ? 0.65 : 0
    if (!attention && this.catAttention < 0.0005) this.catAttention = 0
    applyCatMotion(this.room, t, this.catAttention, motion)
    if (motion && (this.catAttention > 0 || previousAttention > 0)) this.shadowsDirty = true
    // 待机呼吸/摆尾也在动但幅度极小：累计形变超过可见阈值才标脏，影子能跟上又不会 24Hz 常驻重绘
    if (
      Math.abs(this.room.cat.scale.y - this.catShadowBaseline.scale) > 0.006 ||
      Math.abs(this.room.catTail.rotation.y - this.catShadowBaseline.tail) > 0.05 ||
      Math.abs(this.catAttention - this.catShadowBaseline.attention) > 0.06
    ) {
      this.catShadowBaseline.scale = this.room.cat.scale.y
      this.catShadowBaseline.tail = this.room.catTail.rotation.y
      this.catShadowBaseline.attention = this.catAttention
      this.shadowsDirty = true
    }
    const approach = (current: number, target: number, response: number): number => {
      if (!motion || Math.abs(current - target) < 0.0005) return target
      return THREE.MathUtils.damp(current, target, response, dt)
    }
    // 每帧一次小分配可接受：视觉回归靠覆写 Date 构造器冻结光照时段，这里不能用 Date.now() 绕过
    this.clockDate = new Date()
    this.timeOfDay = gardenTime(this.clockDate, this.timeOfDay)
    const timeOfDay = this.timeOfDay
    if (this.roomFestivalMode === 'seasonal') {
      const festival = seasonalRoomFestival(this.clockDate)
      if (festival !== this.roomFestival) {
        this.roomFestival = festival
        this.roomFestivals.setSelected(festival)
        this.emitState()
        this.requestRender()
      }
    }
    this.gardenLightLevel = approach(this.gardenLightLevel, this.gardenLightsOn ? timeOfDay.lamps : 0, 12)
    this.house.garden.lights.forEach((light) => {
      light.intensity = Number(light.userData.onIntensity) * this.gardenLightLevel
    })
    this.house.garden.lamps.forEach((lamp) => {
      const material = (this.hoverMesh === lamp ? this.hoverMaterials : lamp.material) as THREE.MeshStandardMaterial
      material.emissiveIntensity = this.gardenLightLevel * 0.9
    })
    this.house.garden.lightPools.forEach((pool) => { pool.material.opacity = this.gardenLightLevel * 0.6 })
    const cover = this.room.bookCover
    const coverAngle = approach(cover.rotation.z, this.bookOpen ? Number(cover.userData.openRotationZ) : 0, 10)
    const curtains = approach(this.curtainProgress, this.curtainsOpen ? 0 : 1, 7)
    if (coverAngle !== cover.rotation.z || curtains !== this.curtainProgress) this.shadowsDirty = true
    cover.rotation.z = coverAngle
    this.curtainProgress = curtains
    this.updateAtmosphere(this.clockDate, dt)
    this.decor.curtains.forEach((panel) => {
      const { openX, closedX, openScaleX, closedScaleX } = panel.userData
      panel.position.x = THREE.MathUtils.lerp(openX, closedX, curtains)
      panel.scale.x = THREE.MathUtils.lerp(openScaleX, closedScaleX, curtains)
    })
    const teaProgress = 1 - this.activity.tea / 3.2
    const teaLift = motion && this.activity.tea > 0
      ? THREE.MathUtils.smoothstep(teaProgress, 0, 0.28) * (1 - THREE.MathUtils.smoothstep(teaProgress, 0.65, 1))
      : 0
    if (this.room.teaGroup.position.y !== this.teaRest.y + teaLift * 0.29) this.shadowsDirty = true
    this.room.teaGroup.position.copy(this.teaRest)
    this.room.teaGroup.position.y += teaLift * 0.29
    this.room.teaGroup.position.z += teaLift * 0.12
    this.room.teaGroup.rotation.x = teaLift * 0.13
    this.room.teaSteam.visible = motion && this.activity.tea > 0
    const steamMaterial = this.room.teaSteam.material as THREE.PointsMaterial
    steamMaterial.opacity = 0.28 * THREE.MathUtils.smoothstep(this.activity.tea, 0, 0.5)
    if (motion && this.activity.tea > 0) {
      const positions = this.room.teaSteam.geometry.getAttribute('position')
      for (let i = 0; i < positions.count; i++) {
        const p = (t * 0.3 + i / positions.count) % 1
        positions.setXYZ(i, Math.sin(p * 6 + i) * 0.018 * p, p * 0.24, Math.cos(i * 1.1) * 0.012)
      }
      positions.needsUpdate = true
    }
    this.updateCatToys(dt)
    if (this.artwork) {
      const artTurn = motion && this.activity.art > 0 ? Math.sin(this.activity.art * 16) * this.activity.art * 0.035 : 0
      if (this.artwork.rotation.z !== artTurn) this.shadowsDirty = true
      this.artwork.rotation.z = artTurn
    }
    // 浇水：叶尖慢慢抬起再回落，像刚喝饱水的样子；平时保留原来的轻摆
    const plantProgress = 1 - this.activity.plant / 2.2
    const plantLift = motion && this.activity.plant > 0
      ? Math.sin(THREE.MathUtils.clamp(plantProgress, 0, 1) * Math.PI) * 0.1
      : 0
    const pinwheel = this.decor.pinwheel
    const pinwheelRest = pinwheel.userData.turned ? Math.PI / 4 : 0
    const pinwheelTurn = pinwheelRest + (motion && this.quality !== 'low' && this.canShowCatExpression() && this.activity.plant > 0
      ? Math.sin(plantProgress * Math.PI * 4) * (1 - plantProgress) * 0.7 : 0)
    if (pinwheel.rotation.z !== pinwheelTurn) this.shadowsDirty = true
    pinwheel.rotation.z = pinwheelTurn
    this.decor.leaves.forEach((leaf, index) => {
      leaf.userData.restZ ??= leaf.rotation.z
      leaf.rotation.z = Number(leaf.userData.restZ)
        + (motion ? Math.sin(t * 0.8 + index) * 0.025 : 0)
        + plantLift * (index === 1 ? 1 : 0.6)
      const baseline = Number(leaf.userData.shadowRotationZ ?? leaf.userData.restZ)
      if (Math.abs(leaf.rotation.z - baseline) > 0.02 || (!motion && leaf.rotation.z !== baseline)) {
        leaf.userData.shadowRotationZ = leaf.rotation.z
        this.shadowsDirty = true
      }
    })
    this.decor.dust.visible = motion && this.quality !== 'low'
    this.decor.dust.rotation.y = t * 0.012
    const flare = motion && this.activity.fire > 0 ? 1 + Math.sin(this.activity.fire * Math.PI / 1.1) * 0.22 : 1
    const fireIntensityMultiplier = this.fireIntensity // 火焰强度倍数
    this.decor.fireLight.intensity = (1.35 + (motion ? Math.sin(t * 4.5) * 0.09 : 0)) * flare * fireIntensityMultiplier
    ;(this.decor.firePatch.material as THREE.MeshBasicMaterial).opacity = 0.18 * flare * fireIntensityMultiplier
    this.decor.firePlanes.forEach((sprite, index) => {
      sprite.userData.restHeight ??= sprite.scale.y
      sprite.scale.y = Number(sprite.userData.restHeight) * flare * fireIntensityMultiplier * (1 + (motion ? Math.sin(t * 5 + index) * 0.07 : 0))
    })
    const channel = TV_CHANNELS[this.tvChannel]!
    // Animate the source material so clearing hover keeps the current channel and light state.
    const tv = (this.hoverMesh === this.decor.tvScreen ? this.hoverMaterials : this.decor.tvScreen.material) as THREE.MeshBasicMaterial
    const map = this.tvChannel === 0 ? null : this.decor.tvMaps[this.tvChannel]!
    if (tv.map !== map) { tv.map = map; tv.needsUpdate = true }
    tv.color.setHex(channel.color)
    this.decor.tvLight.color.setHex(channel.light)
    this.decor.tvLight.intensity = channel.bright
    this.decor.lampLight.intensity = approach(this.decor.lampLight.intensity, this.lightsOn ? 1.8 : 0, 14)
    const shade = (this.hoverMesh === this.decor.lampShade ? this.hoverMaterials : this.decor.lampShade.material) as THREE.MeshStandardMaterial
    shade.emissive.setHex(0xe2b676)
    shade.emissiveIntensity = this.decor.lampLight.intensity / 1.8 * 0.38
    this.decor.lampGlow.material.opacity = this.decor.lampLight.intensity / 1.8 * 0.55
    // 时钟指针只需每分钟更新。
    if (this.clockDate.getMinutes() !== this.clockMinute) {
      this.clockMinute = this.clockDate.getMinutes()
      this.decor.hourHand.rotation.z = -(this.clockDate.getHours() % 12 + this.clockMinute / 60) * Math.PI / 6
      this.decor.minuteHand.rotation.z = -this.clockMinute * Math.PI / 30
    }
    this.refreshHover()
    this.shadowElapsed += dt
    // 增强层回调放在动画计算之后，保证叠加的姿态不会被主循环覆盖。
    this.onFrame(dt)
    // Navigation can invalidate a shadow in onFrame; flush after all transforms.
    if (this.shadowsDirty && (this.reducedMotion || this.shadowElapsed >= 1 / 24)) this.refreshShadows()
    this.renderer.render(this.scene, this.camera)
    if (this.emittedMusicPhase !== (timeOfDay.isDay ? 'day' : 'night')) this.emitState()
    this.scheduleNextFrame()
  }

  private scheduleNextFrame(): void {
    if (!this.running || this.disposed || document.hidden) return
    if (this.isReadingPaused()) {
      // OrbitControls.update() can queue a change frame before the cover settles.
      // Cancel that frame too, so its damping cannot keep the obscured scene alive.
      cancelAnimationFrame(this.frameId)
      this.frameId = 0
      window.clearTimeout(this.idleTimer)
      this.idleTimer = 0
      this.lastFrame = 0
      return
    }
    if (!this.reducedMotion || this.transition || this.walk.moving || this.feedbackTime > 0
      || this.hasActiveActivity()) this.requestRender()
    else if (!this.frameId) {
      // A minute refresh is a one-shot, not an extremely slow animation frame.
      this.lastFrame = 0
      this.frameInterval = 0
      const nextMinute = this.clockDate.getTime() + millisecondsUntilNextMinute(this.clockDate)
      this.idleTimer = window.setTimeout(this.requestRender, Math.max(0, nextMinute - new Date().getTime()))
    }
  }

  /** 用固定键表循环代替每帧 Object.values() 分配 */
  private hasActiveActivity(): boolean {
    for (const key of ACTIVITY_KEYS) {
      if (this.activity[key] > 0) return true
    }
    return false
  }

  private onMotionChange = (): void => this.syncMotionPreference()

  private syncMotionPreference(): void {
    this.reducedMotion = this.motionPreference.matches
    this.shadowsDirty = true
    if (this.reducedMotion) {
      // Keep an active pet reaction as a static pose; clear the other in-flight
      // effects so re-enabling motion cannot replay an old outdoor/enhanced action.
      for (const key of ACTIVITY_KEYS) {
        if (key !== 'cat') this.activity[key] = 0
      }
      this.swingPhase = 0
      this.catAttention = 0
      this.fireIntensity = 1
      this.catInteractionMood = null
      this.catFurnitureInteractions.length = 0
    }
    this.walk.setReducedMotion(this.reducedMotion)
    this.controls.enableDamping = !this.reducedMotion
    if (this.reducedMotion && this.transition) {
      const { target, mode, spot } = this.transition
      this.transition = null
      this.applyView(target, mode, spot)
      this.phase = target
      this.controls.enabled = true
      this.renderer.domElement.style.opacity = '1'
      this.finishTransition()
    }
    this.lastFrame = 0
    this.requestRender()
  }

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.roomFestivalMotionTime = -1
      this.resetRoomFestivalScale()
      if (this.pendingInteraction === 'yarn') this.pendingInteraction = null
      this.updateCatToys(0)
      this.walk.stop()
      cancelAnimationFrame(this.frameId)
      this.frameId = 0
      window.clearTimeout(this.idleTimer)
      this.idleTimer = 0
    } else {
      this.lastFrame = 0
      this.requestRender()
    }
  }

  dispose(): void {
    this.disposed = true
    this.running = false
    this.updateCatToys(0)
    cancelAnimationFrame(this.frameId)
    cancelAnimationFrame(this.pickFrame)
    this.pickFrame = 0
    window.clearTimeout(this.idleTimer)
    this.idleTimer = 0
    this.motionPreference.removeEventListener('change', this.onMotionChange)
    document.removeEventListener('visibilitychange', this.onVisibilityChange)
    window.removeEventListener('blur', this.stopMoving)
    this.renderer.domElement.removeEventListener('wheel', this.onWheel)
    this.clearHover()
    this.walk.dispose()
    this.controls.removeEventListener('change', this.requestRender)
    this.controls.dispose()
    this.canvas.removeEventListener('pointerdown', this.onCanvasPointerDownGuard, true)
    this.canvas.removeEventListener('pointermove', this.onCanvasPointerMoveGuard, true)
    this.canvas.removeEventListener('pointerup', this.onCanvasPointerGoneGuard, true)
    this.canvas.removeEventListener('pointercancel', this.onCanvasPointerGoneGuard, true)
    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    const textures = new Set<THREE.Texture>()
    this.scene.traverse((object) => {
      const mesh = object as THREE.Mesh
      // Sprite 的 geometry 是 three 模块级共享单例，释放会影响全局，跳过
      if (!(object as { isSprite?: boolean }).isSprite && mesh.geometry) geometries.add(mesh.geometry)
      if (mesh.material) {
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          materials.add(material)
          for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value)
        }
      }
      if (object instanceof THREE.Light && 'shadow' in object) {
        (object as THREE.PointLight | THREE.DirectionalLight).shadow?.dispose()
      }
      if (object instanceof THREE.InstancedMesh) object.dispose()
      if (object instanceof THREE.SkinnedMesh) object.skeleton.dispose()
    })
    this.decor.tvMaps.forEach((texture) => textures.add(texture))
    this.decor.artworks.forEach(({ map }) => textures.add(map))
    Object.values(this.decor.windowPhaseMaps).forEach((texture) => textures.add(texture))
    this.catFurnitureInteractions.length = 0
    this.catPresentationCue = null
    geometries.forEach((geometry) => geometry.dispose())
    materials.forEach((material) => material.dispose())
    textures.forEach((texture) => texture.dispose())
    this.renderer.dispose()
  }

  // Public accessors for enhanced scene integration
  getScene(): THREE.Scene { return this.scene }
  getRenderer(): THREE.WebGLRenderer { return this.renderer }
  getCamera(): THREE.PerspectiveCamera { return this.camera }
  getHouse(): ReturnType<typeof buildHouse> { return this.house }
  getRoom(): ReturnType<typeof buildRoom> { return this.room }
  getDecor(): ReturnType<typeof buildRoomDecor> { return this.decor }
  getView(): View { return this.view }
  getMode(): NestMode { return this.mode }
  getFrameDate(): Date { return this.clockDate }
  getInteractionRevision(): number { return this.interaction?.revision ?? 0 }
  getFrameInterval(): number { return this.frameInterval }
  isReducedMotion(): boolean { return this.reducedMotion }
}
