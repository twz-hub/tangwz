import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { ROOM_GROWTH_DECORATIONS, type RoomGrowthDecorationId } from './room-growth.ts'

export interface RoomGrowthDecor {
  group: THREE.Group
  items: Record<RoomGrowthDecorationId, THREE.Group>
}

/** Three tiny, noninteractive upper-left-wall accents; no floor or collision footprint.
 * Attach before scene resource tracking. Each instance owns its geometry/materials.
 */
export function createRoomGrowthDecor(): RoomGrowthDecor {
  const group = new THREE.Group()
  group.name = 'nest-room-growth'
  const wood = new THREE.MeshStandardMaterial({ color: 0xb49b7c, roughness: 0.94 })
  const clay = new THREE.MeshStandardMaterial({ color: 0xbb8d78, roughness: 0.96 })
  const green = new THREE.MeshStandardMaterial({ color: 0x789581, roughness: 1 })
  const cloth = new THREE.MeshStandardMaterial({ color: 0xd4c5a8, roughness: 1 })
  const cube = new THREE.BoxGeometry(1, 1, 1)
  const leafGeometry = new THREE.SphereGeometry(1, 8, 6)
  const potGeometry = new THREE.CylinderGeometry(0.065, 0.045, 0.12, 10)
  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Group,
    position: [number, number, number], scale: [number, number, number] = [1, 1, 1]) => {
    const item = new THREE.Mesh(geometry, material)
    item.position.set(...position)
    item.scale.set(...scale)
    item.receiveShadow = true
    // Visibility must survive batching; never add kind/picking/collision metadata.
    item.userData.dynamic = true
    item.raycast = () => {}
    parent.add(item)
    return item
  }
  const items = {} as RoomGrowthDecor['items']
  for (const [id, z] of [['wall-sprig', -1.72], ['keepsake-shelf', -0.87], ['woven-banner', 0.03]] as const) {
    const item = new THREE.Group()
    item.name = `nest-room-growth-${id}`
    item.position.set(-3.945, 2.48, z)
    // Local x runs along the wall; local z points into the room.
    item.rotation.y = Math.PI / 2
    item.userData.dynamic = true
    item.visible = false
    group.add(item)
    items[id] = item
  }
  const sprig = items['wall-sprig']
  mesh(cube, wood, sprig, [0, 0, 0], [0.025, 0.42, 0.025])
  for (const [x, y, angle] of [[-0.075, -0.11, -0.7], [0.075, -0.025, 0.7], [-0.075, 0.07, -0.7], [0.05, 0.16, 0.6]]) {
    const leaf = mesh(leafGeometry, green, sprig, [x!, y!, 0.035], [0.045, 0.105, 0.025])
    leaf.rotation.z = angle!
  }
  const shelf = items['keepsake-shelf']
  mesh(cube, wood, shelf, [0, -0.13, 0.055], [0.5, 0.045, 0.16])
  for (const x of [-0.16, 0.16]) mesh(cube, wood, shelf, [x, -0.19, 0.025], [0.035, 0.12, 0.065])
  mesh(potGeometry, clay, shelf, [-0.10, -0.045, 0.065])
  mesh(leafGeometry, green, shelf, [-0.10, 0.08, 0.065], [0.075, 0.10, 0.055])
  mesh(potGeometry, cloth, shelf, [0.11, -0.06, 0.065], [0.8, 0.75, 0.8])
  const banner = items['woven-banner']
  mesh(cube, cloth, banner, [0, -0.015, 0.015], [0.34, 0.42, 0.025])
  mesh(cube, wood, banner, [0, 0.22, 0.025], [0.44, 0.025, 0.035])
  for (const y of [-0.12, -0.055, 0.01]) mesh(cube, green, banner, [0, y, 0.032], [0.27, 0.012, 0.01])
  for (const x of [-0.12, 0, 0.12]) mesh(cube, cloth, banner, [x, -0.255, 0.015], [0.018, 0.055, 0.018])
  // Merge only within each independently visible keepsake, by shared material.
  // Bake local transforms, retaining the parent wall transform and exact shape.
  for (const item of Object.values(items)) {
    const byMaterial = new Map<THREE.Material, THREE.Mesh[]>()
    for (const child of [...item.children] as THREE.Mesh[]) {
      const material = child.material as THREE.Material
      const peers = byMaterial.get(material) ?? []
      peers.push(child)
      byMaterial.set(material, peers)
    }
    for (const [material, peers] of byMaterial) {
      const transformed = peers.map(child => {
        child.updateMatrix()
        return child.geometry.clone().applyMatrix4(child.matrix)
      })
      const geometry = mergeGeometries(transformed, false)
      for (const temporary of transformed) temporary.dispose()
      if (!geometry) throw new Error('Room growth geometries must remain compatible')
      mesh(geometry, material, item, [0, 0, 0])
      for (const child of peers) item.remove(child)
    }
  }
  // Source shapes are construction-only; final buffers are tracked with the scene.
  cube.dispose()
  leafGeometry.dispose()
  potGeometry.dispose()
  group.userData.dynamic = true
  return { group, items }
}

/** Already-unlocked and selected IDs come from the local state, not from stored meshes. */
export function applyRoomGrowthDecor(decor: RoomGrowthDecor, ids: readonly unknown[]): boolean {
  let changed = false
  for (const { id } of ROOM_GROWTH_DECORATIONS) {
    const visible = ids.includes(id)
    if (decor.items[id].visible === visible) continue
    decor.items[id].visible = visible
    changed = true
  }
  return changed
}
