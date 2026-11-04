import * as THREE from 'three'
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

export type NestSpot = 'entry' | 'sofa' | 'cat' | 'window' | 'fire' | 'table' | 'bed' | 'garden' | 'swing'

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
  window: { position: [1.55, EYE_HEIGHT, -1.05], lookAt: [2.55, 1.97, -2.85] },
  fire: { position: [-2.55, 1.28, -1.35], lookAt: [-3.05, 0.7, -2.62] },
  table: { position: [-0.78, 1.17, 0.76], lookAt: [-1.0, 0.63, -0.18] },
  bed: { position: [3.2, LYING_HEIGHT, -1.8], lookAt: [3.2, 2.4, -2.6], lying: true },
  garden: { position: [0, EYE_HEIGHT, 0], lookAt: [0, 1.2, -2.5] },
  swing: { position: [-2.3, 0.86, 1.2], lookAt: [-2.3, 1.2, -0.8] },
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
  private seated = false
  private lying = false
  private reducedMotion = false
  private posture: { from: number; elapsed: number } | null = null
  private obstacles: THREE.Box2[]
  private camera: THREE.PerspectiveCamera
  private controls: OrbitControls

  constructor(
    camera: THREE.PerspectiveCamera,
    controls: OrbitControls,
    obstacles: THREE.Box3[],
  ) {
    this.camera = camera
    this.controls = controls
    this.controls.addEventListener('change', this.keepEyePosition)
    this.obstacles = obstacles.map((box) => new THREE.Box2(
      new THREE.Vector2(box.min.x, box.min.z),
      new THREE.Vector2(box.max.x, box.max.z),
    ).expandByScalar(BODY_RADIUS))
  }

  get moving(): boolean { return this.movement.lengthSq() > 0 || this.posture !== null }
  get isLying(): boolean { return this.lying }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced
    if (!reduced || !this.posture) return
    const targetHeight = this.lying ? LYING_HEIGHT : EYE_HEIGHT
    this.delta.set(0, targetHeight - this.camera.position.y, 0)
    this.translate(this.delta)
    this.posture = null
  }

  enter(spot: NestSpot): void {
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
    this.controls.rotateSpeed = 0.65
    this.camera.fov = this.camera.aspect < 1 ? 76 : 68
    this.camera.near = 0.04
    this.camera.updateProjectionMatrix()
    const station = STATIONS[spot]
    this.camera.position.fromArray(station.position)
    this.eye.copy(this.camera.position)
    this.forward.fromArray(station.lookAt).sub(this.camera.position).normalize()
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
    if (this.lying) {
      // Stand up from lying position - move to window side (completely clear of bed collision box)
      this.delta.set(1.55 - this.camera.position.x, 0, -1.05 - this.camera.position.z)
      this.translate(this.delta)
      this.lying = false
    }
    const targetHeight = this.lying ? LYING_HEIGHT : EYE_HEIGHT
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
      const targetHeight = this.lying ? LYING_HEIGHT : EYE_HEIGHT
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
    if (x < -4.0 || x > 4.0 || z < -2.8 || z > 2.8) return false
    this.point.set(x, z)
    return !this.obstacles.some((box) => box.containsPoint(this.point))
  }

  private translate(delta: THREE.Vector3): void {
    this.camera.position.add(delta)
    this.controls.target.add(delta)
    this.eye.copy(this.camera.position)
  }
}
