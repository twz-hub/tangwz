import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** Batch only identical opaque materials; dynamic subtrees and hit targets keep their identity. */
export function batchStaticMeshes(root: THREE.Object3D): number {
  root.updateWorldMatrix(true, true)
  const inverse = root.matrixWorld.clone().invert()
  const buckets = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]>()
  const visit = (object: THREE.Object3D): void => {
    if (object !== root && (!object.visible || object.userData.dynamic)) return
    if (object !== root && object instanceof THREE.Mesh && object.children.length === 0
      && !(object instanceof THREE.SkinnedMesh) && !(object instanceof THREE.InstancedMesh)
      && !Array.isArray(object.material) && object.material.visible && !object.material.transparent
      && !object.customDepthMaterial && !object.customDistanceMaterial
      && object.matrixWorld.determinant() > 0) {
      const geometry = object.geometry as THREE.BufferGeometry
      const attributes = Object.entries(geometry.attributes).sort(([a], [b]) => a.localeCompare(b))
      if (geometry.drawRange.start === 0 && geometry.drawRange.count === Infinity
        && Object.keys(geometry.morphAttributes).length === 0
        && attributes.every(([, attribute]) => attribute instanceof THREE.BufferAttribute)) {
        const key = [
          object.material.uuid, object.castShadow, object.receiveShadow, object.renderOrder,
          object.layers.mask, object.frustumCulled, !!object.userData.interactive, object.userData.kind ?? '',
          JSON.stringify(object.userData.clickThroughFor ?? null),
          !!geometry.index,
          ...attributes.map(([name, a]) => `${name}:${a.itemSize}:${a.normalized}:${a.array.constructor.name}`),
        ].join('|')
        const bucket = buckets.get(key) ?? []
        bucket.push(object)
        buckets.set(key, bucket)
      }
    }
    for (const child of object.children) visit(child)
  }
  visit(root)
  let saved = 0
  const replaced = new Set<THREE.BufferGeometry>()
  for (const meshes of buckets.values()) {
    if (meshes.length < 2) continue
    const parts = meshes.map((mesh) => mesh.geometry.clone()
      .applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld)))
    const geometry = mergeGeometries(parts)
    parts.forEach((part) => part.dispose())
    if (!geometry) continue
    geometry.computeBoundingSphere()
    const first = meshes[0]!
    const batch = new THREE.Mesh(geometry, first.material)
    batch.name = 'nest-static-batch'
    batch.castShadow = first.castShadow
    batch.receiveShadow = first.receiveShadow
    batch.renderOrder = first.renderOrder
    batch.layers.mask = first.layers.mask
    batch.frustumCulled = first.frustumCulled
    batch.userData = {
      interactive: !!first.userData.interactive,
      kind: first.userData.kind,
      ...(first.userData.clickThroughFor ? { clickThroughFor: first.userData.clickThroughFor } : {}),
    }
    for (const mesh of meshes) {
      replaced.add(mesh.geometry)
      mesh.removeFromParent()
    }
    root.add(batch)
    saved += meshes.length - 1
  }
  // A cloned object elsewhere may still share an original geometry.
  let sceneRoot = root
  while (sceneRoot.parent) sceneRoot = sceneRoot.parent
  sceneRoot.traverse((object) => {
    if (object instanceof THREE.Mesh) replaced.delete(object.geometry)
  })
  replaced.forEach((geometry) => geometry.dispose())
  return saved
}
