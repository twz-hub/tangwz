import * as THREE from 'three'
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

export type NestSpot = 'entry' | 'sofa' | 'cat' | 'art' | 'yarn' | 'window' | 'fire' | 'table' | 'bed' | 'garden' | 'swing' | 'bench'

export const isGardenSpot = (spot: NestSpot): boolean => ['garden', 'swing', 'bench'].includes(spot)

export function resolveVisitRequest(
  transitionSwitched: boolean,
  transitionSpot: NestSpot,
  selectedSpot: NestSpot,
): { transitionSpot: NestSpot; queuedSpot: NestSpot | null } {
  return transitionSwitched
    ? { transitionSpot, queuedSpot: selectedSpot }
    : { transitionSpot: selectedSpot, queuedSpot: null }
}

const EYE_HEIGHT = 1.52
const LYING_HEIGHT = 0.72
const LOOK_RADIUS = 0.02
const WALK_SPEED = 1.65
const WALK_RESPONSE = 22
const STAND_DURATION = 0.24
const BODY_RADIUS = 0.23

const STATIONS: Record<NestSpot, { position: [number, number, number]; lookAt: [number, number, number]; lying?: boolean }> = {
  entry: { position: [1.32, EYE_HEIGHT, 2.45], lookAt: [-1.05, 1.05, -1.45] },
  sofa: { position: [-1.5, 1.12, 1.48], lookAt: [-0.86, 1.64, -2.9] },
  cat: { position: [0.18, 1.15, 0.64], lookAt: [-0.58, 0.98, 1.42] },
  // 专用互动站位：竖屏也正对挂画，并把毛线球与猫一起留在视野中央。
  art: { position: [-2.2, EYE_HEIGHT, -0.75], lookAt: [-3.05, 2.14, -2.91] },
  yarn: { position: [-3.25, EYE_HEIGHT, -0.9], lookAt: [-1.05, 0.2, 1.05] },
  window: { position: [1.55, EYE_HEIGHT, -1.05], lookAt: [2.55, 1.97, -2.85] },
  fire: { position: [-2.55, 1.28, -1.35], lookAt: [-3.05, 0.7, -2.62] },
  table: { position: [0.09, 1.32, 0.78], lookAt: [-0.82, 0.65, -0.1] },
  bed: { position: [3.2, LYING_HEIGHT, -1.8], lookAt: [3.2, 2.4, -2.6], lying: true },
  garden: { position: [0, 0.52, 2.5], lookAt: [1.9, -0.1, 0.5] },
  swing: { position: [2.3, 0.27, 2.15], lookAt: [1.5, 0.3, 3.5] },
  bench: { position: [2.12, 0.12, 0.1], lookAt: [1.1, 0.3, 1.8] },
}

/** The same OrbitControls handles mouse/touch looking around a tiny eye-level pivot. */
export class RoomWalkthrough {
  private movement = new THREE.Vector2()
  private velocity = new THREE.Vector2()
  private forward = new THREE.Vector3()
  private right = new THREE.Vector3()
  private delta = new THREE.Vector3()
  private point = new THREE.Vector2()
  private eye = new THREE.Vector3()
  private active = false
  private outdoor = false
  private outdoorSeat: NestSpot | null = null
  private get standingHeight(): number { return this.outdoor ? 0.52 : EYE_HEIGHT }
  private seated = false
  private lying = false
  private reducedMotion = false
  private posture: { from: number; elapsed: number } | null = null
  private obstacles: THREE.Box2[]
  private outdoorObstacles: THREE.Box2[]
  private camera: THREE.PerspectiveCamera
  private controls: OrbitControls

  constructor(
    camera: THREE.PerspectiveCamera,
    controls: OrbitControls,
    obstacles: THREE.Box3[],
    outdoorObstacles: THREE.Box3[] = [],
  ) {
    this.camera = camera
    this.controls = controls
    this.controls.addEventListener('change', this.keepEyePosition)
    this.obstacles = obstacles.map((box) => new THREE.Box2(
      new THREE.Vector2(box.min.x, box.min.z),
      new THREE.Vector2(box.max.x, box.max.z),
    ))
    this.outdoorObstacles = outdoorObstacles.map((box) => new THREE.Box2(
      new THREE.Vector2(box.min.x, box.min.z),
      new THREE.Vector2(box.max.x, box.max.z),
    ))
  }

  get moving(): boolean { return this.movement.lengthSq() > 0 || this.posture !== null }
  get isLying(): boolean { return this.lying }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced
    if (!reduced || !this.posture) return
    const targetHeight = this.lying ? LYING_HEIGHT : this.standingHeight
    this.delta.set(0, targetHeight - this.camera.position.y, 0)
    this.translate(this.delta)
    this.posture = null
  }

  enter(spot: NestSpot, lookAtOverride?: THREE.Vector3): void {
    this.outdoor = isGardenSpot(spot)
    this.outdoorSeat = spot === 'swing' || spot === 'bench' ? spot : null
    this.stop()
    this.posture = null
    this.active = true
    this.controls.enableZoom = false
    // A zero-width distance clamp treats rounding noise as zoom on every idle frame.
    this.controls.minDistance = LOOK_RADIUS - 1e-7
    this.controls.maxDistance = LOOK_RADIUS + 1e-7
    this.controls.minPolarAngle = 0.3
    this.controls.maxPolarAngle = Math.PI - 0.3
    this.controls.minAzimuthAngle = -Infinity
    this.controls.maxAzimuthAngle = Infinity
    this.controls.rotateSpeed = 1.05
    this.camera.fov = this.camera.aspect < 1 ? 76 : 68
    this.camera.near = 0.04
    this.camera.updateProjectionMatrix()
    const station = STATIONS[spot]
    this.camera.position.fromArray(station.position)
    this.eye.copy(this.camera.position)
    // A visit can face a moving object without moving its collision-safe station.
    // Invalid/coincident targets retain the established default view direction.
    if (lookAtOverride && lookAtOverride.toArray().every(Number.isFinite)
      && lookAtOverride.distanceToSquared(this.camera.position) > 1e-8) {
      this.forward.copy(lookAtOverride)
    } else this.forward.fromArray(station.lookAt)
    this.forward.sub(this.camera.position).normalize()
    this.controls.target.copy(this.camera.position).addScaledVector(this.forward, LOOK_RADIUS)
    this.controls.update()
    this.seated = spot === 'sofa'
    this.lying = station.lying === true
  }

  setMovement(forward: number, sideways: number): void {
    if (!this.active) return
    this.movement.set(sideways, forward)
    if (this.movement.lengthSq() > 1) this.movement.normalize()
    if (this.movement.lengthSq() === 0) {
      this.velocity.set(0, 0)
      return
    }
    if (this.seated) {
      // Clear the cushion immediately so releasing input cannot leave the eye inside it.
      this.delta.set(-1.5 - this.camera.position.x, 0, 0.68 - this.camera.position.z)
      this.translate(this.delta)
      this.seated = false
    }
    if (this.outdoorSeat) {
      const x = this.outdoorSeat === 'swing' ? 1.45 : 1.9
      const z = this.outdoorSeat === 'swing' ? 2.65 : 0.95
      this.delta.set(x - this.camera.position.x, 0, z - this.camera.position.z)
      this.translate(this.delta)
      this.outdoorSeat = null
    }
    if (this.lying) {
      // Stand up from lying position - move to window side (completely clear of bed collision box)
      this.delta.set(1.55 - this.camera.position.x, 0, -1.05 - this.camera.position.z)
      this.translate(this.delta)
      this.lying = false
    }
    const targetHeight = this.lying ? LYING_HEIGHT : this.standingHeight
    if (!this.posture && Math.abs(this.camera.position.y - targetHeight) > 1e-6) {
      if (this.reducedMotion) {
        this.delta.set(0, targetHeight - this.camera.position.y, 0)
        this.translate(this.delta)
      } else {
        this.posture = { from: this.camera.position.y, elapsed: 0 }
      }
    }
  }

  stop(): void {
    this.movement.set(0, 0)
    this.velocity.set(0, 0)
  }

  followSwing(angle: number): void {
    if (!this.active || this.outdoorSeat !== 'swing') return
    const y = 0.27 + 1.6 * (1 - Math.cos(angle))
    const z = 2.15 - 1.6 * Math.sin(angle)
    this.delta.set(0, y - this.camera.position.y, z - this.camera.position.z)
    this.translate(this.delta)
  }

  leave(): void {
    this.stop()
    this.posture = null
    this.active = false
  }

  dispose(): void {
    this.leave()
    this.controls.removeEventListener('change', this.keepEyePosition)
  }

  private keepEyePosition = (): void => {
    if (!this.active) return
    // OrbitControls supplies the look rotation; its tiny orbit must not push the eye into furniture.
    this.camera.getWorldDirection(this.forward)
    this.camera.position.copy(this.eye)
    this.controls.target.copy(this.eye).addScaledVector(this.forward, LOOK_RADIUS)
  }

  update(dt: number): boolean {
    if (!this.active || !this.moving || dt <= 0 || !Number.isFinite(dt)) return false
    let changed = false
    if (this.posture) {
      this.posture.elapsed = Math.min(STAND_DURATION, this.posture.elapsed + dt)
      const progress = this.posture.elapsed / STAND_DURATION
      const eased = progress * progress * (3 - 2 * progress)
      const targetHeight = this.lying ? LYING_HEIGHT : this.standingHeight
      const height = this.posture.from + (targetHeight - this.posture.from) * eased
      this.delta.set(0, height - this.camera.position.y, 0)
      changed = this.delta.y !== 0
      this.translate(this.delta)
      if (this.posture.elapsed === STAND_DURATION) this.posture = null
    }
    if (this.movement.lengthSq() === 0) return changed

    // Integrating the velocity response keeps travel distance consistent across frame rates.
    const decay = Math.exp(-WALK_RESPONSE * dt)
    const responseIntegral = -Math.expm1(-WALK_RESPONSE * dt) / WALK_RESPONSE
    const targetX = this.movement.x * WALK_SPEED
    const targetY = this.movement.y * WALK_SPEED
    const sideways = targetX * dt + (this.velocity.x - targetX) * responseIntegral
    const forward = targetY * dt + (this.velocity.y - targetY) * responseIntegral
    this.velocity.set(
      targetX + (this.velocity.x - targetX) * decay,
      targetY + (this.velocity.y - targetY) * decay,
    )
    this.camera.getWorldDirection(this.forward)
    this.forward.y = 0
    this.forward.normalize()
    this.right.crossVectors(this.forward, this.camera.up).normalize()
    this.delta.copy(this.forward).multiplyScalar(forward)
      .addScaledVector(this.right, sideways)
    // Small swept steps prevent a delayed frame from jumping through a thin obstacle.
    const steps = Math.max(1, Math.ceil(this.delta.length() / 0.06))
    this.delta.divideScalar(steps)
    for (let i = 0; i < steps; i++) {
      const x = this.camera.position.x + this.delta.x
      if (this.canStand(x, this.camera.position.z)) {
        this.camera.position.x = x
        this.controls.target.x += this.delta.x
        changed ||= this.delta.x !== 0
      }
      const z = this.camera.position.z + this.delta.z
      if (this.canStand(this.camera.position.x, z)) {
        this.camera.position.z = z
        this.controls.target.z += this.delta.z
        changed ||= this.delta.z !== 0
      }
    }
    this.eye.copy(this.camera.position)
    return changed
  }

  private canStand(x: number, z: number): boolean {
    if (this.outdoor) {
      if (Math.hypot(x, z) > 3.85) return false
      if (x > -1.54 && x < 1.54 && z > -1.76 && z < 1.06) return false
      // 门廊台阶（z 1.06-1.45）是有意可行走的低平台，测试锁定了这条门前景观路
      // The bench is rotated: its world-axis box used to block the clear path beside it.
      const dx = x - 2.12, dz = z - 0.1
      const localX = Math.cos(0.65) * dx + Math.sin(0.65) * dz
      const localZ = -Math.sin(0.65) * dx + Math.cos(0.65) * dz
      if (Math.abs(localX) < 0.73 && Math.abs(localZ) < 0.43) return false
      // Only solid posts and the seat block walking, not the entire swing frame opening.
      if (Math.hypot(x - 1.6, z - 2.15) < 0.24 || Math.hypot(x - 3.0, z - 2.15) < 0.24) return false
      if (Math.abs(x - 2.3) < 0.41 && Math.abs(z - 2.15) < 0.34) return false
      this.point.set(x, z)
      if (this.outdoorObstacles.some((box) => box.distanceToPoint(this.point) < BODY_RADIUS)) return false
      return true
    }
    // 左右墙内表面在 ±3.99：x 向边界留出身体半径，贴墙时眼睛不探进墙体（near=0.04 会把贴脸墙面裁穿）。
    // 前后墙内表面在 ±2.99，±2.8 已有富余，不用改
    const xLimit = 4.0 - BODY_RADIUS
    if (x < -xLimit || x > xLimit || z < -2.8 || z > 2.8) return false
    this.point.set(x, z)
    // A circular body can pass diagonal corners that an expanded square incorrectly blocks.
    return !this.obstacles.some((box) => box.distanceToPoint(this.point) < BODY_RADIUS)
  }

  private translate(delta: THREE.Vector3): void {
    this.camera.position.add(delta)
    this.controls.target.add(delta)
    this.eye.copy(this.camera.position)
  }
}
