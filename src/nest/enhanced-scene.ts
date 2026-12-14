import * as THREE from 'three'

import {
  AdaptivePerformanceGovernor,
  createPerformanceMonitor,
  detectDeviceCapabilities,
  selectPreset,
  type PerformanceMonitor,
} from './device-detection.ts'
import { haloTexture, shadowBlobTexture } from './helpers.ts'
import type { CatFactory, RoomCore } from './build-room.ts'
import { CatNavigationController, type CatNavigationSample } from './cat-navigation.ts'
import { applyCatLocomotion, applyCatRoutinePose } from './cat-motion.ts'
import { applyCatExpression } from './cat-expression.ts'
import { sampleCatRoutine, sampleCatAftercare, sampleCatDailyBehavior, type CatCareKind, type CatPresentationSnapshot, type CatPresentationCue, type CatRoutineSample } from './cat-routine.ts'
import { sampleRoomWeather, type RoomWeatherSample } from './room-weather.ts'
import { sampleCatSeasonalActivity, type CatSeasonalActivity } from './cat-seasonal-activity.ts'
import type { ShelfBookId } from './bookshelf-catalog.ts'
import type { RoomAmbienceId } from './room-ambience.ts'
import type { FurnitureLayoutId } from './furniture-editor.ts'
import { NestScene, type NestInteraction, type NestMode, type NestSpot, type NestState } from './scene.ts'
import { TrackedResources } from './resource-manager.ts'
import type { CatBehavior, CatMood, EnhancedSceneConfig } from './types.ts'

// 每帧标记更新的临时向量，避免为每个锚点 new 一个 Vector3
const markerWorld = new THREE.Vector3()
const catShadowWorld = new THREE.Vector3()
const catNavigationWorld = new THREE.Vector3()
const catNavigationLocal = new THREE.Vector3()

export function updateCatContactShadow(room: RoomCore, shadow: THREE.Mesh, sample: CatNavigationSample, intensity = 1): void {
  room.cat.getWorldPosition(catShadowWorld)
  const local = room.group.worldToLocal(catShadowWorld)
  const height = Math.max(0, local.y - sample.supportY)
  shadow.position.set(local.x, sample.supportY + 0.002, local.z)
  shadow.scale.set(0.66 + height * 0.16, 0.48 + height * 0.12, 1)
  ;(shadow.material as THREE.MeshBasicMaterial).opacity = 0.3 * Math.max(0, intensity) / (1 + height * 3)
}

/** 增强系统的可选启动参数。 */
export interface EnhancedOptions {
  /** 依据设备能力自动套用性能档位。 */
  autoConfig?: boolean
  /** 帧率过低时自动降级增强效果。 */
  adaptivePerformance?: boolean
  /** 输出调试信息到控制台。 */
  debug?: boolean
}

/** 增强系统的性能统计快照。 */
export interface EnhancedPerformanceStats {
  fps: number
  avgFps: number
  minFps: number
  limited: boolean
  preset: 'low' | 'medium' | 'high'
}

/** 一个可交互物件的提示标记。 */
interface Marker {
  sprite: THREE.Sprite
  anchor: THREE.Object3D
  offset: THREE.Vector3
  size: number
  phase: number
}

/** A deterministic action choice derived from scene time, not retained RNG state. */
interface CatAction {
  behavior: CatBehavior
  mood: CatMood
  duration: number
}

const CAT_REACTION_SECONDS = 2.4

const CAT_AUTONOMOUS_ACTIONS: readonly CatAction[] = [
  { behavior: 'idle', mood: 'calm', duration: 4.5 },
  { behavior: 'lookAround', mood: 'curious', duration: 3.2 },
  { behavior: 'groom', mood: 'calm', duration: 3.6 },
  { behavior: 'stretch', mood: 'playful', duration: 2.4 },
  { behavior: 'play', mood: 'playful', duration: 3 },
  { behavior: 'idle', mood: 'calm', duration: 6 },
]

function nextCatAction(time: number): CatAction {
  const phase = Math.floor(Math.max(0, Number.isFinite(time) ? time : 0) / 4)
  return CAT_AUTONOMOUS_ACTIONS[phase % CAT_AUTONOMOUS_ACTIONS.length]!
}

function catPhase(time: number, period: number): number {
  return ((time % period) + period) % period
}

/** Closed, smooth attack/hold/release. All accents are derived from this sample. */
function catAccent(phase: number, start: number, attack: number, hold: number, release: number): number {
  const age = phase - start
  if (age <= 0 || age >= attack + hold + release) return 0
  const value = Math.min(1, age / attack, (attack + hold + release - age) / release)
  return value * value * (3 - 2 * value)
}

type CatInteractionMood = 'calm' | 'curious' | 'affectionate' | 'playful'

const CAT_INTERACTION_BEHAVIORS: Record<CatInteractionMood, CatBehavior> = {
  calm: 'groom',
  curious: 'lookAround',
  affectionate: 'stretch',
  playful: 'play',
}

const DEFAULT_CONFIG: EnhancedSceneConfig = {
  enhancedFurniture: true,
  interactiveItems: true,
  postEffects: true,
  enhancedCatAnimation: true,
  enhancedExterior: true,
  aoIntensity: 1,
  dustParticleCount: 180,
  interactionMarkers: true,
  debug: false,
}

/**
 * 在 NestScene 之上叠加增强表现层：交互提示、猫咪状态机、尘埃粒子与接触阴影。
 * 所有新增资源都登记在 TrackedResources 中，dispose 时统一释放。
 */
export class EnhancedNestScene {
  private readonly nest: NestScene
  private readonly resources = new TrackedResources()
  private readonly options: Required<EnhancedOptions>
  private config: EnhancedSceneConfig
  private presetName: 'low' | 'medium' | 'high' = 'high'
  private readonly monitor: PerformanceMonitor = createPerformanceMonitor()
  private readonly governor: AdaptivePerformanceGovernor
  private readonly markers: Marker[] = []
  private dust: THREE.Points | null = null
  private dustPositions: Float32Array | null = null
  private readonly contactShadows: THREE.Mesh[] = []
  private catContactShadow: THREE.Mesh | null = null
  private catBehavior: CatBehavior = 'idle'
  private catMood: CatMood = 'calm'
  private catTimer = 0
  private catBlend = 0
  private catReactionRemaining = 0
  private catToyReactionActive = false
  private catRoutine?: CatRoutineSample
  private catFrameDate?: Date
  private catWeather?: RoomWeatherSample
  private catDailyBehaviorEnabled = false
  private catSeasonalActivity: CatSeasonalActivity | null = null
  private elapsed = 0
  private readonly catNavigation = new CatNavigationController(20261212)
  private catNavigationSample: CatNavigationSample = this.catNavigation.getSample()
  private catNavigationPrevious = { x: NaN, y: NaN, z: NaN, yaw: NaN, pose: '', blend: NaN }
  private disposed = false
  private careKind: CatCareKind | null = null
  private careAge = 10
  private careRevision = 0
  private presentation: CatPresentationSnapshot = Object.freeze({
    available: false, routine: 'wake', behavior: 'idle', mood: 'calm', cause: 'routine', cue: null,
  })
  private presentationMinuteKey?: number
  private readonly onCatPresentation: (snapshot: CatPresentationSnapshot) => void

  constructor(
    canvas: HTMLCanvasElement,
    reducedMotion: boolean,
    catFactory: CatFactory,
    onState: (state: NestState) => void = () => {},
    options: EnhancedOptions = {},
    onCatPresentation: (snapshot: CatPresentationSnapshot) => void = () => {},
  ) {
    this.onCatPresentation = onCatPresentation
    this.options = { autoConfig: false, adaptivePerformance: false, debug: false, ...options }
    this.nest = new NestScene(canvas, reducedMotion, catFactory, onState, (deltaTime) => this.update(deltaTime))
    this.config = { ...DEFAULT_CONFIG }

    if (this.options.autoConfig) {
      const preset = selectPreset(detectDeviceCapabilities())
      this.presetName = preset.name
      this.config = { ...this.config, ...preset.config }
    }

    this.governor = new AdaptivePerformanceGovernor(
      { name: this.presetName, config: this.config },
      {
        onDowngrade: (step) => {
          this.config = { ...this.config, ...step }
          this.refreshEffects()
        },
        onLowFps: () => { this.nest.degradeMobileRendering() },
      },
    )

    this.buildContactShadows()
    this.buildDust()
    this.buildMarkers()
    this.refreshEffects()

    if (this.options.debug) {
      console.info('[nest] enhanced scene ready', this.config, this.resources.getStats())
    }
  }

  /** 暴露内部场景，供渲染循环或调试使用。 */
  getScene(): THREE.Scene { return this.nest.getScene() }
  getCamera(): THREE.PerspectiveCamera { return this.nest.getCamera() }
  getRenderer(): THREE.WebGLRenderer { return this.nest.getRenderer() }
  getNestScene(): NestScene { return this.nest }
  /** Last real enhanced frame only; clearing a presentation also invalidates its clock sample. */
  getFrameDate(): Date | undefined { return !this.disposed && !document.hidden ? this.catFrameDate : undefined }

  start(): void { this.nest.start() }
  stop(): void { this.nest.stop() }
  isRunning(): boolean { return this.nest.isRunning() }
  capturePhoto(): Promise<Blob> { return this.nest.capturePhoto() }

  // 以下方法直接透传给内部 NestScene，方便调用方只依赖增强版类型。
  enterNest(): void { this.nest.enterNest() }
  inspectRoom(): void { this.nest.inspectRoom() }
  leaveNest(): void { this.nest.leaveNest() }
  setMode(mode: NestMode): void { this.nest.setMode(mode) }
  visit(spot: NestSpot): void { this.nest.visit(spot) }
  setMovement(forward: number, sideways: number): void { this.nest.setMovement(forward, sideways) }
  stopMoving(): void { this.nest.stopMoving() }
  activate(kind: NestInteraction, fromAtlas = false): void { this.nest.activate(kind, fromAtlas) }
  playCatToy(kind: 'wand' | 'yarn'): boolean {
    this.syncCatToyAvailability()
    return this.nest.playCatToy(kind)
  }
  setRoomGrowth(ids: readonly string[]): void { this.nest.setRoomGrowth(ids) }
  setFurnitureLayout(layout: FurnitureLayoutId): void { this.nest.setFurnitureLayout(layout) }
  setCatOutfit(outfit: 'none' | 'bow' | 'scarf'): void { this.nest.setCatOutfit(outfit) }
  setRoomFestival(festival: 'none' | 'spring' | 'winter'): void { this.nest.setRoomFestival(festival) }
  setSeasonalRoomFestivals(enabled: boolean): void { this.nest.setSeasonalRoomFestivals(enabled) }

  private syncCatToyAvailability(): void {
    const pose = this.catNavigationSample?.pose
    this.nest.setCatToyAvailability?.(pose !== 'jump' && pose !== 'walk',
      this.config.enhancedCatAnimation && this.presetName !== 'low')
  }
  reactToVisitor(mood: CatInteractionMood): boolean { return this.nest.reactToVisitor(mood) }
  setRoomTimeMode(mode: 'auto' | 'day' | 'night'): void { this.nest.setRoomTimeMode(mode) }
  setRoomAmbience(value: unknown): boolean { return this.nest.setRoomAmbience(value) }
  getRoomAmbience(): RoomAmbienceId { return this.nest.getRoomAmbience() }
  setRoomWeatherLink(enabled: boolean): void { this.nest.setRoomWeatherLink(enabled) }
  setRoomWeatherPreview(mode: 'auto' | 'rain' | 'cloud' | 'snow'): void { this.nest.setRoomWeatherPreview(mode) }
  setRoomLightDetail(enabled: boolean): void { this.nest.setRoomLightDetail(enabled) }
  selectShelfBook(id: ShelfBookId): void { this.nest.selectShelfBook(id) }
  rotate(horizontal: number, vertical = 0): void { this.nest.rotate(horizontal, vertical) }
  zoom(closer: boolean): void { this.nest.zoom(closer) }
  pointerDown(event: PointerEvent): void { this.nest.pointerDown(event) }
  pointerMove(event: PointerEvent): void { this.nest.pointerMove(event) }
  pointerUp(event: PointerEvent): void { this.nest.pointerUp(event) }
  pointerCancel(): void { this.nest.pointerCancel() }
  resize(width: number, height: number): void { this.nest.resize(width, height) }
  resetView(): void { this.nest.resetView() }

  /** 每帧调用，驱动增强动画与性能统计。 */
  update(deltaTime: number): void {
    if (this.disposed) return
    const dt = Number.isFinite(deltaTime) && deltaTime > 0 ? deltaTime : 0
    const motion = !this.nest.isReducedMotion()
    const interval = this.nest.getFrameInterval?.() ?? dt
    if (!motion || this.nest.isReadingPaused?.() || interval <= 0) {
      this.monitor.reset?.()
      this.governor?.reset()
    } else {
      this.monitor.update(interval)
      if (this.options.adaptivePerformance) {
        this.governor.update(this.monitor.fps)
        this.presetName = this.governor.currentPreset.name
      }
    }
    if (motion) this.elapsed += dt
    const interactionMood = this.nest.consumeCatInteractionMood()
    const furniture = this.nest.consumeCatFurnitureInteraction?.() ?? null
    if (this.catToyReactionActive && this.nest.isCatToyPlaying?.() === false) {
      this.catReactionRemaining = 0
      this.catTimer = 0
      this.catToyReactionActive = false
    }
    const navigationActive = typeof this.nest.canAnimateCat === 'function' && this.nest.canAnimateCat()
    const animate = motion && this.config.enhancedCatAnimation && this.presetName !== 'low'
      && (typeof this.nest.canAnimateCat !== 'function' || navigationActive)
    if (!animate) {
      this.catReactionRemaining = 0
      this.catToyReactionActive = false
    } else if (interactionMood || furniture) {
      // Only the reaction owned by the toy should end when the toy stops.
      this.catToyReactionActive = (furniture === 'wand' || furniture === 'yarn')
        && (!interactionMood || interactionMood === 'playful')
      this.catReactionRemaining = CAT_REACTION_SECONDS
    } else {
      this.catReactionRemaining = Math.max(0, (this.catReactionRemaining ?? 0) - dt)
    }
    this.catFrameDate = this.nest.getFrameDate?.()
    this.catDailyBehaviorEnabled = !!this.catFrameDate
    const date = this.catFrameDate ?? new Date()
    this.catRoutine = sampleCatRoutine(date)
    if (!animate || this.catRoutine.activity === 'sleep') { this.careKind = null; this.careAge = 10 }
    else if (interactionMood || furniture) {
      const kind = furniture === 'wand' || furniture === 'yarn' ? furniture
        : interactionMood ? 'cat' : furniture === 'cat' || furniture === 'feed' ? furniture : null
      this.careKind = kind
      this.careAge = kind ? 0 : 10
    }
    const aftercare = sampleCatAftercare(this.careKind, this.careAge)
    if (this.catNavigation) {
      this.catNavigationSample = this.catNavigation.update(dt, {
        active: navigationActive && this.config.enhancedCatAnimation,
        reducedMotion: !motion,
        lowPerformance: this.presetName === 'low',
        reaction: this.catReactionRemaining > 0,
        routine: this.catRoutine,
      })
      // The base sampler resets channels every frame; restore the frozen rig too.
      this.applyCatNavigation()
      if (this.config.enhancedCatAnimation && !(this.catReactionRemaining > 0) && !aftercare) {
        applyCatRoutinePose(this.nest.getRoom(), this.catRoutine, this.catNavigationSample, this.elapsed, motion && this.presetName !== 'low')
      }
    }
    const furnitureMood: CatInteractionMood | null = furniture
      ? furniture === 'yarn' || furniture === 'wand' ? 'playful' : furniture === 'bed' || furniture === 'sofa' ? 'affectionate' : 'curious'
      : null
    if (!interactionMood && !(this.catReactionRemaining > 0)) this.careAge = Math.min(18, this.careAge + dt)
    this.updateCat(dt, interactionMood ?? furnitureMood, animate)
    if (typeof this.nest.canShowCatExpression === 'function') {
      applyCatExpression(this.nest.getRoom(), this.catMood, this.catBehavior, this.elapsed,
        motion && this.presetName !== 'low', {
          active: this.config.enhancedCatAnimation && this.nest.canShowCatExpression(),
          reaction: this.catReactionRemaining > 0,
          careKind: this.careKind,
          careAge: this.careAge,
        })
    }
    this.applySeasonalActivity(date, navigationActive && motion && !sampleCatAftercare(this.careKind, this.careAge))
    this.publishCatPresentation()
    this.syncCatToyAvailability()
    if (this.catContactShadow) {
      const scale = this.nest.getRoomContactShadowScale?.() ?? 1
      updateCatContactShadow(this.nest.getRoom(), this.catContactShadow, this.catNavigationSample, this.config.aoIntensity * scale)
    }
    this.updateDust(motion ? dt : 0)
    this.updateMarkers(motion ? dt : 0)
  }

  getPerformanceStats(): EnhancedPerformanceStats {
    return {
      fps: this.monitor.fps,
      avgFps: this.monitor.avgFps,
      minFps: this.monitor.minFps,
      limited: this.governor.limited,
      preset: this.presetName,
    }
  }

  getCatPresentation(): CatPresentationSnapshot { return this.presentation }

  /** Called only for a genuine eligible revision by the owning view. */
  noteCatPresentationInteraction(kind: CatCareKind, revision: number): void {
    if (this.disposed || !Number.isSafeInteger(revision) || revision <= (this.careRevision ?? 0)) return
    this.careRevision = revision
    if (!['cat', 'feed', 'wand', 'yarn'].includes(kind) || !(this.nest.canShowCatExpression?.() ?? false)
      || document.hidden || !this.config.enhancedCatAnimation || this.nest.isReducedMotion?.() || this.presetName === 'low') {
      this.careKind = null
      this.careAge = 10
      return
    }
    this.careKind = kind
    this.careAge = 0
  }

  /** Clear on hide/modal/scene invalidation; never reset the revision watermark. */
  clearCatPresentation(): void {
    this.catFrameDate = undefined
    this.presentationMinuteKey = undefined
    this.careKind = null
    this.careAge = 10
    this.catReactionRemaining = 0
    this.catTimer = 0
    this.careRevision = Math.max(this.careRevision ?? 0, this.nest.getInteractionRevision?.() ?? 0)
    if (this.presentation?.available) {
      this.presentation = Object.freeze({ ...this.presentation, available: false, cue: null })
      this.onCatPresentation?.(this.presentation)
    }
    this.nest.setCatPresentationCue?.(null)
  }

  private publishCatPresentation(): void {
    const available = !this.disposed && !document.hidden && this.config.enhancedCatAnimation
      && (this.nest.canShowCatExpression?.() ?? false)
    const aftercare = sampleCatAftercare(this.careKind, this.careAge)
    const safe = !['walk', 'jump'].includes(this.catNavigationSample?.pose ?? 'walk')
      && this.catNavigationSample?.support !== 'air'
    const cause = this.careKind && this.careAge < 2.4 ? 'interaction'
      : aftercare && safe && !(this.catReactionRemaining > 0) ? 'aftercare' : 'routine'
    let cue: CatPresentationCue = this.catBehavior === 'sleep' && this.catNavigationSample?.routineActivity === 'sleep' ? 'rest'
      : this.careKind === 'feed' && this.careAge < 2.4 ? 'feed'
        : this.catRoutine?.activity === 'feed' && this.catNavigationSample?.routineActivity === 'feed' ? 'feed'
          : this.catBehavior === 'play' ? 'play' : 'observe'
    if (cause === 'aftercare' && aftercare) cue = aftercare.cue
    else if (cause === 'interaction') cue = this.careKind === 'cat' ? 'pet' : this.careKind === 'feed' ? 'feed' : 'play'
    const next: CatPresentationSnapshot = {
      available, routine: this.catRoutine?.activity ?? 'wake', behavior: this.catBehavior,
      mood: this.catMood, cause, cue: available ? cue : null,
    }
    const previous = this.presentation
    // Existing static/reduced-motion frames already tick each minute. Reuse them
    // for the calendar and daypart suggestion, without a new UI clock or loop.
    const minuteKey = this.catFrameDate && Math.floor(this.catFrameDate.getTime() / 60_000)
    const newMinute = !Object.is(minuteKey, this.presentationMinuteKey)
    if (newMinute) this.presentationMinuteKey = minuteKey
    if (!newMinute && previous && previous.available === next.available && previous.routine === next.routine
      && previous.behavior === next.behavior && previous.mood === next.mood
      && previous.cause === next.cause && previous.cue === next.cue) return
    this.presentation = Object.freeze(next)
    this.nest.setCatPresentationCue?.(next.cue)
    this.onCatPresentation?.(this.presentation)
  }

  /** 当前猫咪情绪，供 UI 展示。 */
  getCatMood(): CatMood { return this.catMood }

  private applySeasonalActivity(date: Date, navigationActive: boolean): void {
    this.catSeasonalActivity = null
    if (navigationActive && this.presetName !== 'low' && this.config.enhancedCatAnimation
      && this.catReactionRemaining <= 0 && this.catRoutine?.activity === 'wake'
      && (this.catBehavior === 'idle' || this.catBehavior === 'lookAround')
      && this.catNavigation.isStationarySit() && this.catNavigationSample.pose === 'sit'
      && !this.catNavigationSample.routineActivity && !this.nest.isCatReacting?.()) {
      this.catSeasonalActivity = sampleCatSeasonalActivity(date)
    }
    this.nest.setCatSeasonalActivity?.(this.catSeasonalActivity)
    if (!this.catSeasonalActivity) return

    const activity = this.catSeasonalActivity
    const room = this.nest.getRoom()
    // Base motion and final expression are resampled first on every frame, so
    // these small local accents never accumulate or alter navigation/limbs.
    room.catHead.rotation.z += activity.headTilt
    room.catTail.rotation.y += activity.tailSway
    for (let index = 0; index < room.catEars.length; index++) {
      room.catEars[index]!.rotation.z += index % 2 === 0 ? activity.earTilt : -activity.earTilt
    }
  }

  /** 当前猫咪行为，供 UI 展示。 */
  getCatBehavior(): CatBehavior { return this.catBehavior }

  /** 手动覆盖配置，替代自动档位。 */
  applyConfig(config: Partial<EnhancedSceneConfig>): void {
    this.config = { ...this.config, ...config }
    this.governor.currentPreset = { name: this.presetName, config: this.config }
    this.refreshEffects()
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.markers.forEach((marker) => marker.sprite.removeFromParent())
    this.markers.length = 0
    this.contactShadows.forEach((shadow) => shadow.removeFromParent())
    this.contactShadows.length = 0
    this.catContactShadow = null
    this.dust?.removeFromParent()
    this.dust = null
    this.dustPositions = null
    this.resources.dispose()
    this.nest.dispose()
  }

  private applyCatNavigation(): void {
    const room = this.nest.getRoom()
    const sample = this.catNavigationSample
    room.group.localToWorld(catNavigationWorld.set(sample.position.x, sample.position.y, sample.position.z))
    room.cat.parent?.worldToLocal(catNavigationLocal.copy(catNavigationWorld))
    room.cat.position.copy(catNavigationLocal)
    room.cat.rotation.y = sample.yaw - (room.cat.parent?.rotation.y ?? 0)
    applyCatLocomotion(room, sample)
    const changed = sample.position.x !== this.catNavigationPrevious.x
      || sample.position.y !== this.catNavigationPrevious.y
      || sample.position.z !== this.catNavigationPrevious.z
      || sample.yaw !== this.catNavigationPrevious.yaw || sample.pose !== this.catNavigationPrevious.pose
      || Math.abs(sample.poseBlend - this.catNavigationPrevious.blend) > 0.03
    if (changed) {
      this.catNavigationPrevious = { x: sample.position.x, y: sample.position.y, z: sample.position.z, yaw: sample.yaw, pose: sample.pose, blend: sample.poseBlend }
      this.nest.invalidateCatShadow()
    }
  }

  // ---- 配置应用 -------------------------------------------------------

  private refreshEffects(): void {
    const showShadows = this.config.enhancedFurniture && this.config.aoIntensity > 0
    for (const shadow of this.contactShadows) {
      shadow.visible = showShadows
      const material = shadow.material as THREE.MeshBasicMaterial
      material.opacity = 0.42 * this.config.aoIntensity
    }
    // postEffects 降级关闭后 updateDust 直接 return，尘埃必须一并隐藏，否则冻在半空
    this.setDustCount(this.config.postEffects ? this.config.dustParticleCount : 0)
    for (const marker of this.markers) marker.sprite.visible = this.config.interactionMarkers
  }

  // ---- 接触阴影 -------------------------------------------------------

  /** Furniture already has base contact blobs; only the moving cat needs an accent. */
  private buildContactShadows(): void {
    const room = this.nest.getRoom()
    const texture = shadowBlobTexture()
    this.resources.trackTexture(texture)
    const material = new THREE.MeshBasicMaterial({
      map: texture, color: 0x534c47, transparent: true, opacity: 0.3,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
    })
    this.resources.trackMaterial(material)
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material)
    shadow.name = 'nest-cat-contact-shadow'
    shadow.rotation.x = -Math.PI / 2
    shadow.scale.set(0.66, 0.48, 1)
    shadow.renderOrder = 1
    shadow.userData.dynamic = true
    shadow.raycast = () => {}
    room.group.add(shadow)
    updateCatContactShadow(room, shadow, this.catNavigationSample, this.config.aoIntensity)
    this.contactShadows.push(shadow)
    this.catContactShadow = shadow
    this.resources.track(shadow)
  }

  // ---- 尘埃粒子 -------------------------------------------------------

  /** 生成室内飘浮的尘埃点云。 */
  private buildDust(): void {
    const count = Math.max(0, Math.round(this.config.dustParticleCount))
    if (!count) return
    const geometry = new THREE.BufferGeometry()
    const positions = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 7.2
      positions[i * 3 + 1] = Math.random() * 2.6 + 0.15
      positions[i * 3 + 2] = (Math.random() - 0.5) * 5.4
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    const material = new THREE.PointsMaterial({
      color: 0xf3ead6,
      size: 0.028,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      sizeAttenuation: true,
    })
    const points = new THREE.Points(geometry, material)
    points.userData.dynamic = true
    points.frustumCulled = false
    this.nest.getRoom().group.add(points)
    this.dust = points
    this.dustPositions = positions
    this.resources.track(points)
  }

  /** 按配置调整可见的尘埃数量（通过 drawRange 而不重建缓冲）。 */
  private setDustCount(count: number): void {
    if (!this.dust) return
    const total = this.dustPositions ? this.dustPositions.length / 3 : 0
    const visible = Math.min(total, Math.max(0, Math.round(count)))
    const geometry = this.dust.geometry as THREE.BufferGeometry
    geometry.setDrawRange(0, visible)
    this.dust.visible = visible > 0
  }

  private updateDust(dt: number): void {
    if (!this.dust || !this.dustPositions || !this.config.postEffects || dt <= 0) return
    const positions = this.dustPositions
    const count = positions.length / 3
    for (let i = 0; i < count; i++) {
      const y = positions[i * 3 + 1]! + dt * 0.05
      positions[i * 3 + 1] = y > 2.9 ? 0.15 : y
      positions[i * 3] = positions[i * 3]! + Math.sin(this.elapsed * 0.4 + i) * dt * 0.012
    }
    const attribute = this.dust.geometry.getAttribute('position') as THREE.BufferAttribute
    attribute.needsUpdate = true
  }

  // ---- 交互提示标记 ---------------------------------------------------

  /** 为可交互物件创建脉动的提示标记。 */
  private buildMarkers(): void {
    const texture = haloTexture()
    this.resources.trackTexture(texture)
    const room = this.nest.getRoom()
    const decor = this.nest.getDecor()
    const house = this.nest.getHouse()

    // 每个可交互种类只保留一个标记，避免猫身上十几块部件各挂一个光点。
    const byKind = new Map<string, { anchor: THREE.Object3D; offset: [number, number, number]; size: number }>()
    const collect = (root: THREE.Object3D, offset: [number, number, number], size = 0.16): void => {
      root.traverse((object) => {
        const kind = object.userData.kind
        if (!object.userData.interactive || typeof kind !== 'string') return
        if (byKind.has(kind)) return
        byKind.set(kind, { anchor: object, offset, size })
      })
    }
    // Float a small cue above Maimai; an overlay on the face reads as a blown highlight.
    collect(room.cat, [0, 0.82, 0], 0.075)
    collect(decor.lampShade, [0, 0.34, 0])
    collect(decor.tvScreen, [0, 0.3, 0])
    collect(decor.fireHit, [0, 0.34, 0])
    collect(house.chime, [0, 0.3, 0])
    collect(house.porchLantern, [0, 0.28, 0])
    // 鸟浴盆与室内绿植的标记：锚点都取组本身，偏移量让光点浮在盆沿/叶尖上方
    const birdbath = house.garden.group.getObjectByName('nest-birdbath')
    if (birdbath) collect(birdbath, [0, 0.95, 0])
    collect(decor.plant, [0, 0.62, 0])

    for (const { anchor, offset, size } of byKind.values()) {
      const material = new THREE.SpriteMaterial({
        map: texture,
        color: 0xbfe6d8,
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      const sprite = new THREE.Sprite(material)
      sprite.scale.setScalar(size)
      sprite.renderOrder = 20
      sprite.userData.dynamic = true
      this.nest.getScene().add(sprite)
      this.resources.track(sprite)
      this.markers.push({
        sprite,
        anchor,
        offset: new THREE.Vector3(...offset),
        size,
        phase: Math.random() * Math.PI * 2,
      })
    }
  }

  /** 沿父链判断锚点当前是否真的可见（远景时室内组会整体隐藏）。 */
  private isAnchorVisible(anchor: THREE.Object3D): boolean {
    let object: THREE.Object3D | null = anchor
    while (object) {
      if (!object.visible) return false
      object = object.parent
    }
    return true
  }

  private updateMarkers(dt: number): void {
    if (!this.config.interactionMarkers) return
    const cameraPosition = this.nest.getCamera().position
    for (const marker of this.markers) {
      if (!this.isAnchorVisible(marker.anchor)) {
        marker.sprite.visible = false
        continue
      }
      const world = marker.anchor.getWorldPosition(markerWorld).add(marker.offset)
      const distance = cameraPosition.distanceTo(world)
      // 标记只在靠近时淡入，远处的标记保持隐藏以免干扰画面。
      const target = distance < 3.4 ? 1 : 0
      const material = marker.sprite.material as THREE.SpriteMaterial
      const speed = target > material.opacity ? 6 : 2.4
      material.opacity = this.nest.isReducedMotion() ? target : THREE.MathUtils.damp(material.opacity, target, speed, dt)
      const pulse = this.nest.isReducedMotion() ? 1 : 1 + Math.sin(this.elapsed * 3 + marker.phase) * 0.16
      marker.sprite.scale.setScalar(marker.size * pulse)
      marker.sprite.position.copy(world)
      marker.sprite.visible = material.opacity > 0.02
    }
  }

  // ---- 猫咪状态机 -----------------------------------------------------

  /** 按状态机切换猫的行为，并用叠加偏移驱动局部骨骼。 */
  private updateCat(dt: number, pendingMood?: CatInteractionMood | null, active = true): void {
    // 互动情绪必须无条件消费：增强动画被配置关掉时，主循环写入的 mood 若不清空，
    // 重新开启的瞬间会把陈旧情绪一次性回放出来
    const interactionMood = pendingMood === undefined ? this.nest.consumeCatInteractionMood() : pendingMood
    if (!active || !this.config.enhancedCatAnimation || this.nest.isReducedMotion() || this.presetName === 'low') {
      // The base sampler resets owned channels before this overlay runs.
      // Consume the event but never select/replay a random pose in static mode.
      this.catBehavior = 'idle'
      this.catMood = interactionMood ?? 'calm'
      this.catTimer = 0
      this.catBlend = 0
      this.catReactionRemaining = 0
      this.catToyReactionActive = false
      return
    }
    const room = this.nest.getRoom()
    if (interactionMood) {
      this.catBehavior = CAT_INTERACTION_BEHAVIORS[interactionMood]
      this.catMood = interactionMood
      this.catTimer = 2.4
      this.catBlend = 0
    } else {
      this.catTimer -= dt
    }
    if (!interactionMood && this.catNavigationSample && ['walk', 'jump'].includes(this.catNavigationSample.pose)
      && !(this.catReactionRemaining > 0)) {
      this.catBehavior = 'idle'
      this.catMood = 'curious'
      this.catTimer = 0
      this.catBlend = 0
      return
    }
    const aftercare = sampleCatAftercare(this.careKind, this.careAge)
    if (!interactionMood && !(this.catReactionRemaining > 0) && aftercare
      && this.catNavigationSample?.support !== 'air' && !['walk', 'jump'].includes(this.catNavigationSample?.pose ?? 'walk')) {
      this.catBehavior = aftercare.behavior
      this.catMood = aftercare.mood
      this.catTimer = 0
      this.catBlend = 1
      applyCatPose(room, this.catBehavior, 0.65, this.elapsed, this.catNavigationSample)
      if (aftercare.cue === 'pet') {
        // A settled cheek tilt and relaxed tail outlive the initial nuzzle.
        room.catHead.rotation.z += Math.sin(this.elapsed * 0.7) * 0.045
        room.catTail.rotation.y *= 0.35
      }
      return
    }
    if (!interactionMood && !(this.catReactionRemaining > 0) && this.catDailyBehaviorEnabled && this.catFrameDate && this.catRoutine && !this.catRoutine.hold
      && (this.catNavigationSample?.pose === 'window-look'
        || (this.catNavigationSample?.pose === 'sit' && this.catNavigation.isStationarySit()))) {
      // Reuse the same real frame date as the routine; manual weather preview
      // only changes the illustration, never this cat behavior input.
      this.catWeather = sampleRoomWeather(this.catFrameDate, this.catWeather)
      const daily = sampleCatDailyBehavior(this.catFrameDate, this.catRoutine,
        this.careKind ?? null, this.careAge ?? 10, this.catWeather)
      this.catBehavior = daily.behavior
      this.catMood = daily.mood
      this.catTimer = 0
      this.catBlend = daily.blend
      applyCatPose(room, this.catBehavior, this.catBlend, this.elapsed, this.catNavigationSample)
      return
    }
    if (!interactionMood && !(this.catReactionRemaining > 0) && this.catRoutine?.hold) {
      const settled = this.catNavigationSample?.routineActivity === this.catRoutine.activity
      this.catBehavior = settled ? this.catRoutine.behavior : 'idle'
      this.catMood = settled && this.catRoutine.activity === 'sleep' ? 'sleepy' : 'calm'
      this.catTimer = 0
      this.catBlend = 0
      return
    }
    if (!interactionMood && this.catTimer <= 0) {
      const action = this.catRoutine
        ? { behavior: this.catRoutine.behavior, mood: this.catRoutine.activity === 'play' ? 'playful' as const : 'curious' as const, duration: 3.2 }
        : nextCatAction(this.elapsed)
      this.catBehavior = action.behavior
      this.catMood = action.mood
      this.catTimer = action.duration
      this.catBlend = 0
    }
    this.catBlend = Math.min(1, this.catBlend + dt)
    applyCatPose(room, this.catBehavior, this.catBlend, this.elapsed, this.catNavigationSample)
  }
}

/**
 * 把某个行为对应的姿态写到猫身上。
 *
 * applyCatMotion 必须先在每帧采样基础姿态：它会重写 root scale XYZ、
 * head position Y/rotation XYZ、tail rotation XYZ、eye scale Y、
 * paw rotation X/Z 与 ear rotation X/Z，包括增强层使用的通道。
 * 因此本层对伸展、睡眠、玩耍使用叠加/乘法，不可脱离基础采样逐帧调用。
 *
 * head rotation X/Y 与 ear rotation X 在基础采样中为零，本层直接赋值；
 * 每个行为仍显式写全，便于行为切换时清除上一段转头或压耳的姿势。
 * 关闭增强层/减少动态效果时，由基础采样恢复这些通道，而非保留旧姿态。
 *
 * eye scale Y 保留基础采样的眨眼和注意力，睡眠只能继续收窄，不能重新撑开。
 */
export function applyCatPose(
  room: RoomCore,
  behavior: CatBehavior,
  blend: number,
  t: number,
  navigation?: CatNavigationSample,
): void {
  const head = room.catHead
  const time = Number.isFinite(t) ? t : 0
  blend = Number.isFinite(blend) ? Math.max(0, Math.min(1, blend)) : 0

  switch (behavior) {
    case 'groom': {
      const phase = catPhase(time, 3.6)
      const lick = catAccent(phase, 0, 0.45, 0.27, 0.45)
        + catAccent(phase, 1.6, 0.38, 0.18, 0.42)
      head.rotation.y = Math.sin(catPhase(time, Math.PI * 2 / 1.7) * 1.7) * 0.12 * blend
      head.rotation.x = 0
      head.position.y += lick * 0.012 * blend
      room.catPaw.rotation.x += -lick * 0.18 * blend
      room.catEars.forEach((ear, index) => {
        ear.rotation.x = -lick * blend * (index === 0 ? 0.18 : 0.1)
      })
      break
    }
    case 'stretch': {
      const progress = Math.min(1, blend)
      const arc = Math.sin(progress * Math.PI)
      const reach = catAccent(progress, 0, 0.3, 0.2, 0.5)
      room.cat.scale.y += arc * 0.1
      head.position.y += arc * 0.06
      head.rotation.y = 0
      head.rotation.x = 0
      // A forepaw reaches, then relaxes; the rig sampler resets this channel each frame.
      room.catPaw.rotation.x += -0.22 * reach
      room.catEars.forEach((ear, index) => {
        ear.rotation.x = (index === 0 ? -1 : 1) * arc * 0.035
      })
      break
    }
    case 'lookAround': {
      // Keep navigation's pitched window gaze and reclined head unchanged.
      if (navigation?.pose !== 'window-look' && navigation?.pose !== 'lie') {
        // Unequal left/right glances each dwell, return to center, then rest.
        const phase = catPhase(time, 7.2)
        const glance = catAccent(phase, 0, 0.7, 0.8, 0.9)
          - catAccent(phase, 3.5, 0.6, 0.5, 0.85) * 0.75
        head.rotation.y = glance * 0.45 * blend
        head.rotation.x = catAccent(phase, 0.2, 0.65, 0.5, 0.8) * 0.045 * blend
      }
      room.catEars.forEach((ear) => { ear.rotation.x = 0 })
      break
    }
    case 'sleep': {
      room.cat.scale.y -= 0.08 * blend
      head.rotation.y = 0
      head.rotation.x = 0
      room.catEars.forEach((ear) => { ear.rotation.x = 0 })
      // 在主循环算出的眼睛尺度上继续收窄，睡着时几乎完全闭眼。
      room.catEyes.forEach((eye) => { eye.scale.y *= 1 - 0.95 * blend })
      break
    }
    case 'play': {
      const phase = catPhase(time, 2.4)
      const bat = catAccent(phase, 0, 0.18, 0.04, 0.28)
        + catAccent(phase, 0.62, 0.12, 0.03, 0.24) * 0.7
      room.catPaw.rotation.x += -bat * 0.5 * blend
      // A late tail response follows the double bat, then both limbs rest.
      room.catTail.rotation.y += catAccent(phase, 0.18, 0.3, 0.2, 0.7) * 0.16 * blend
      head.rotation.y = 0
      head.rotation.x = 0
      room.catEars.forEach((ear) => { ear.rotation.x = 0 })
      break
    }
    default: {
      // 回到待机时把独占的姿态归零，否则会保留上一段行为的残留角度。
      head.rotation.y = 0
      head.rotation.x = 0
      room.catEars.forEach((ear) => { ear.rotation.x = 0 })
      break
    }
  }
}

export function catBehaviorForMood(mood: CatInteractionMood): CatBehavior {
  return CAT_INTERACTION_BEHAVIORS[mood]
}
