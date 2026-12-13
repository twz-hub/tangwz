import * as THREE from 'three'

export type CatToyKind = 'wand' | 'yarn'
export interface CatToySample {
  kind: CatToyKind | null
  x: number
  z: number
  /** A small, non-penetrating bounce above the authored rest height. */
  lift: number
  turn: number
  lure: number
}
const DAMPING = 3.8
const FREQUENCY = 9
const DURATION = 2.4
const LIMIT = 0.2

/** Exact damped spring integration, independent of render rate. No wall clock,
 * random source, navigation or scene mutation; repeated kicks retain inertia.
 * The energy bound limits every future displacement, not just the current frame.
 */
export class CatToyController {
  private kind: CatToyKind | null = null
  private x = 0
  private z = 0
  private vx = 0
  private vz = 0
  private remaining = 0
  private readonly sample: CatToySample = { kind: null, x: 0, z: 0, lift: 0, turn: 0, lure: 0 }

  kick(kind: CatToyKind, motion = true): void {
    if (kind !== 'wand' && kind !== 'yarn') return
    if (kind !== this.kind) this.reset()
    this.kind = kind
    this.remaining = motion ? DURATION : 0
    if (!motion) {
      this.x = this.z = this.vx = this.vz = 0
    } else {
      this.vx = this.boundVelocity(this.x, this.vx + (kind === 'yarn' ? 1.45 : 1.15))
      this.vz = this.boundVelocity(this.z, this.vz + 0.55)
    }
    this.write(!motion)
  }

  private boundVelocity(position: number, velocity: number): number {
    const spring = Math.sqrt(FREQUENCY * FREQUENCY + DAMPING * DAMPING)
    const max = spring * Math.sqrt(Math.max(0, LIMIT * LIMIT - position * position))
    return Math.max(-max, Math.min(max, velocity))
  }

  update(dt: number, motion = true, active = true): CatToySample {
    if (!active) { this.reset(); return this.sample }
    if (!motion) {
      // Do not replay old velocity when a quality/motion gate opens again.
      this.x = this.z = this.vx = this.vz = this.remaining = 0
      this.write(this.kind !== null)
      return this.sample
    }
    if (!Number.isFinite(dt) || dt <= 0 || this.remaining <= 0) return this.sample
    const step = Math.min(dt, this.remaining)
    const decay = Math.exp(-DAMPING * step)
    const sin = Math.sin(FREQUENCY * step)
    const cos = Math.cos(FREQUENCY * step)
    const bx = (this.vx + DAMPING * this.x) / FREQUENCY
    const bz = (this.vz + DAMPING * this.z) / FREQUENCY
    const nextX = decay * (this.x * cos + bx * sin)
    const nextZ = decay * (this.z * cos + bz * sin)
    this.vx = decay * (-this.x * FREQUENCY * sin + bx * FREQUENCY * cos) - DAMPING * nextX
    this.vz = decay * (-this.z * FREQUENCY * sin + bz * FREQUENCY * cos) - DAMPING * nextZ
    this.x = nextX
    this.z = nextZ
    this.remaining -= step
    if (this.remaining <= 1e-9) this.reset()
    else this.write(false)
    return this.sample
  }

  getSample(): CatToySample { return this.sample }
  reset(): void {
    this.kind = null
    this.x = this.z = this.vx = this.vz = this.remaining = 0
    this.write(false)
  }
  private write(staticFeedback: boolean): void {
    const sample = this.sample
    sample.kind = this.kind
    sample.x = this.x
    sample.z = this.z
    sample.lift = Math.abs(this.z) * 0.12
    sample.turn = staticFeedback ? 0.22 : this.x / 0.14
    // A second, lagging pendulum channel derived from spring momentum.
    sample.lure = staticFeedback ? -0.16 : (this.x - this.vx / FREQUENCY) * 1.5
  }
}

export interface CatWand {
  group: THREE.Group
  string: THREE.Group
}

/** Small real geometry, no textures or invisible hit volume. All children retain
 * a distinct wand identity through batching and share normal scene disposal. */
export function createCatWand(): CatWand {
  const group = new THREE.Group()
  group.name = 'nest-cat-wand'
  group.position.set(-1.48, 0.12, 0.42)
  const wood = new THREE.MeshStandardMaterial({ color: 0xb89a76, roughness: 0.86 })
  const cord = new THREE.MeshStandardMaterial({ color: 0xe4d8c3, roughness: 1 })
  const felt = new THREE.MeshStandardMaterial({ color: 0xb7c7ac, roughness: 1 })
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.019, 0.66, 7), wood)
  rod.position.y = 0.33
  const string = new THREE.Group()
  string.position.y = 0.66
  const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.24, 5), cord)
  thread.position.y = -0.12
  const lure = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 7), felt)
  lure.scale.set(0.8, 1.3, 0.8)
  lure.position.y = -0.27
  string.add(thread, lure)
  group.add(rod, string)
  group.rotation.z = -0.34
  group.traverse(object => {
    object.userData = { ...object.userData, dynamic: true, interactive: true, kind: 'wand' }
    if (object instanceof THREE.Mesh) object.castShadow = true
  })
  return { group, string }
}
