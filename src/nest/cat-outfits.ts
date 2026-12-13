import * as THREE from 'three'

import type { CatModel } from './build-cat.ts'

export const CAT_OUTFITS = ['none', 'bow', 'scarf'] as const
export type CatOutfit = typeof CAT_OUTFITS[number]

/** Minimal part of buildCat required by the outfit attachment point. */
export type CatOutfitTarget = Pick<CatModel, 'rig'>

export const CAT_OUTFIT_OPTIONS: ReadonlyArray<{
  id: CatOutfit
  label: string
  description: string
}> = [
  { id: 'none', label: '不装扮', description: '保持麦麦原来的样子' },
  { id: 'bow', label: '小领结', description: '胸前一枚珊瑚粉小领结' },
  { id: 'scarf', label: '软围巾', description: '胸前一条鼠尾草绿围巾' },
]

export interface CatOutfitController {
  /** Attached to cat.rig.torso; pass this subtree to the scene resource tracker. */
  readonly group: THREE.Group
  readonly selected: CatOutfit
  /** Invalid external state safely selects none; returns whether the input was whitelisted. */
  setSelected(value: unknown): boolean
  /** Detaches the subtree. GPU resources remain owned by the scene's TrackedResources. */
  dispose(): void
}

export function normalizeCatOutfit(value: unknown): CatOutfit {
  return value === 'bow' || value === 'scarf' ? value : 'none'
}

function markAsCat(object: THREE.Object3D): void {
  Object.assign(object.userData, { kind: 'cat', interactive: true, dynamic: true })
}

function makeMesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  name: string,
  parent: THREE.Object3D,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = name
  mesh.castShadow = true
  mesh.receiveShadow = true
  markAsCat(mesh)
  parent.add(mesh)
  return mesh
}

/**
 * Build two tiny, static outfit groups under the torso rig. The controller root is hidden for
 * the default `none` state; switching only changes visibility and never allocates per frame.
 * Call TrackedResources.track(controller.group) after creation and let that scene owner release
 * the GPU objects. dispose() is intentionally only a detach operation to avoid double disposal.
 */
export function createCatOutfits(cat: CatOutfitTarget): CatOutfitController {
  const group = new THREE.Group()
  group.name = 'nest-cat-outfits'
  group.visible = false
  markAsCat(group)

  const bow = new THREE.Group()
  bow.name = 'nest-cat-outfit-bow'
  bow.visible = false
  markAsCat(bow)
  const bowMaterial = new THREE.MeshToonMaterial({ color: 0xd66f83 })
  for (const [side, rotation] of [[-1, -0.28], [1, 0.28]] as const) {
    const loop = makeMesh(new THREE.SphereGeometry(1, 10, 6), bowMaterial,
      `Maimai_Outfit_BowLoop_${side}`, bow)
    loop.position.set(side * 0.043, 0.225, 0.15)
    loop.scale.set(0.057, 0.038, 0.018)
    loop.rotation.z = rotation
  }
  const bowKnot = makeMesh(new THREE.SphereGeometry(1, 8, 6), bowMaterial, 'Maimai_Outfit_BowKnot', bow)
  bowKnot.position.set(0, 0.225, 0.17)
  bowKnot.scale.set(0.025, 0.027, 0.018)
  group.add(bow)

  const scarf = new THREE.Group()
  scarf.name = 'nest-cat-outfit-scarf'
  scarf.visible = false
  markAsCat(scarf)
  const scarfMaterial = new THREE.MeshToonMaterial({ color: 0x789487, side: THREE.DoubleSide })
  const collar = makeMesh(new THREE.TorusGeometry(0.12, 0.024, 5, 16), scarfMaterial,
    'Maimai_Outfit_ScarfCollar', scarf)
  collar.position.set(0, 0.185, 0.035)
  collar.rotation.x = Math.PI / 2

  const flapShape = new THREE.Shape()
  flapShape.moveTo(-0.075, 0.245)
  flapShape.lineTo(0.075, 0.245)
  flapShape.lineTo(0.064, 0.105)
  flapShape.lineTo(0.02, 0.13)
  flapShape.lineTo(-0.022, 0.105)
  flapShape.lineTo(-0.064, 0.13)
  flapShape.closePath()
  const flap = makeMesh(new THREE.ShapeGeometry(flapShape), scarfMaterial, 'Maimai_Outfit_ScarfTail', scarf)
  // buildCat's baked bib reaches ~0.161 in torso-local Z. Keep the whole flat tail
  // in front of that surface rather than burying it inside the chest.
  flap.position.z = 0.17
  group.add(scarf)

  // Every mesh is a dynamic cat target so it is neither statically merged nor a separate kind
  // in the scene's picking/hover logic. Geometry and materials are fixed-size, instance-owned.
  cat.rig.torso.add(group)

  let selected: CatOutfit = 'none'
  let disposed = false
  const setSelected = (value: unknown): boolean => {
    if (disposed) return false
    const valid = value === 'none' || value === 'bow' || value === 'scarf'
    selected = normalizeCatOutfit(value)
    group.visible = selected !== 'none'
    bow.visible = selected === 'bow'
    scarf.visible = selected === 'scarf'
    return valid
  }

  return {
    group,
    get selected() { return selected },
    setSelected,
    dispose() {
      if (disposed) return
      disposed = true
      group.visible = false
      group.removeFromParent()
    },
  }
}
