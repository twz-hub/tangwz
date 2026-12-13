import * as THREE from 'three'

type BatchableMesh = THREE.Mesh<THREE.BufferGeometry, THREE.Material>
type AttributeEntry = [string, THREE.BufferAttribute]
type TypedArrayConstructor = new (length: number) => THREE.TypedArray

function mergeTransformedMeshes(
  meshes: BatchableMesh[],
  inverse: THREE.Matrix4,
  attributeEntries: AttributeEntry[],
): THREE.BufferGeometry {
  let totalVertices = 0
  let totalIndices = 0
  const firstGeom = meshes[0]!.geometry
  const primaryAttr = attributeEntries[0]![0]
  const relativeMatrices = new Array<THREE.Matrix4>(meshes.length)

  for (let m = 0; m < meshes.length; m++) {
    const mesh = meshes[m]!
    const geometry = mesh.geometry
    totalVertices += geometry.attributes[primaryAttr]!.count
    if (geometry.index) totalIndices += geometry.index.count
    relativeMatrices[m] = new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld)
  }

  const merged = new THREE.BufferGeometry()
  if (firstGeom.index) {
    // Three.js reserves index 65535 for primitive restart, matching arrayNeedsUint32 (max >= 65535).
    const IndexCtor = totalVertices > 65535 ? Uint32Array : Uint16Array
    const mergedIndex = new IndexCtor(totalIndices)
    let indexOffset = 0
    let vertexOffset = 0
    for (let m = 0; m < meshes.length; m++) {
      const geometry = meshes[m]!.geometry
      const index = geometry.index!
      const src = index.array
      const count = index.count
      for (let i = 0; i < count; i++) mergedIndex[indexOffset + i] = src[i]! + vertexOffset
      indexOffset += count
      vertexOffset += geometry.attributes[primaryAttr]!.count
    }
    merged.setIndex(new THREE.BufferAttribute(mergedIndex, 1))
  }

  const normalMatrix = new THREE.Matrix3()
  const scratch = new THREE.Vector3()

  for (const [name, sample] of attributeEntries) {
    const itemSize = sample.itemSize
    const ArrayCtor = sample.array.constructor as TypedArrayConstructor
    const out = new ArrayCtor(totalVertices * itemSize)

    if (name === 'position' && sample.array instanceof Float32Array && itemSize === 3 && out instanceof Float32Array) {
      let dest = 0
      for (let m = 0; m < meshes.length; m++) {
        const attr = meshes[m]!.geometry.attributes.position as THREE.BufferAttribute
        const src = attr.array as Float32Array
        const e = relativeMatrices[m]!.elements
        const e0 = e[0]!, e1 = e[1]!, e2 = e[2]!, e3 = e[3]!
        const e4 = e[4]!, e5 = e[5]!, e6 = e[6]!, e7 = e[7]!
        const e8 = e[8]!, e9 = e[9]!, e10 = e[10]!, e11 = e[11]!
        const e12 = e[12]!, e13 = e[13]!, e14 = e[14]!, e15 = e[15]!
        const len = attr.count * 3
        for (let i = 0; i < len; i += 3) {
          const x = src[i]!, y = src[i + 1]!, z = src[i + 2]!
          const w = 1 / (e3 * x + e7 * y + e11 * z + e15)
          out[dest++] = (e0 * x + e4 * y + e8 * z + e12) * w
          out[dest++] = (e1 * x + e5 * y + e9 * z + e13) * w
          out[dest++] = (e2 * x + e6 * y + e10 * z + e14) * w
        }
      }
    } else if (name === 'normal' && sample.array instanceof Float32Array && itemSize === 3 && out instanceof Float32Array) {
      let dest = 0
      for (let m = 0; m < meshes.length; m++) {
        const attr = meshes[m]!.geometry.attributes.normal as THREE.BufferAttribute
        const src = attr.array as Float32Array
        normalMatrix.getNormalMatrix(relativeMatrices[m]!)
        const e = normalMatrix.elements
        const e0 = e[0]!, e1 = e[1]!, e2 = e[2]!
        const e3 = e[3]!, e4 = e[4]!, e5 = e[5]!
        const e6 = e[6]!, e7 = e[7]!, e8 = e[8]!
        const len = attr.count * 3
        for (let i = 0; i < len; i += 3) {
          const x = src[i]!, y = src[i + 1]!, z = src[i + 2]!
          const nx = e0 * x + e3 * y + e6 * z
          const ny = e1 * x + e4 * y + e7 * z
          const nz = e2 * x + e5 * y + e8 * z
          const length = Math.hypot(nx, ny, nz) || 1
          out[dest++] = nx / length
          out[dest++] = ny / length
          out[dest++] = nz / length
        }
      }
    } else if (name === 'tangent' && sample.array instanceof Float32Array && itemSize >= 3 && out instanceof Float32Array) {
      let dest = 0
      for (let m = 0; m < meshes.length; m++) {
        const attr = meshes[m]!.geometry.attributes.tangent as THREE.BufferAttribute
        const src = attr.array as Float32Array
        const e = relativeMatrices[m]!.elements
        const e0 = e[0]!, e1 = e[1]!, e2 = e[2]!
        const e4 = e[4]!, e5 = e[5]!, e6 = e[6]!
        const e8 = e[8]!, e9 = e[9]!, e10 = e[10]!
        const len = attr.count * itemSize
        for (let i = 0; i < len; i += itemSize) {
          const x = src[i]!, y = src[i + 1]!, z = src[i + 2]!
          const tx = e0 * x + e4 * y + e8 * z
          const ty = e1 * x + e5 * y + e9 * z
          const tz = e2 * x + e6 * y + e10 * z
          const length = Math.hypot(tx, ty, tz) || 1
          out[dest++] = tx / length
          out[dest++] = ty / length
          out[dest++] = tz / length
          for (let k = 3; k < itemSize; k++) out[dest++] = src[i + k]!
        }
      }
    } else {
      let vertexOffset = 0
      for (let m = 0; m < meshes.length; m++) {
        const attr = meshes[m]!.geometry.attributes[name] as THREE.BufferAttribute
        const len = attr.count * itemSize
        const src = attr.array.length === len ? attr.array : attr.array.subarray(0, len)
        ;(out as Float32Array).set(src as ArrayLike<number>, vertexOffset * itemSize)
        vertexOffset += attr.count
      }
      if (name === 'position' || name === 'normal' || name === 'tangent') {
        const mergedAttr = new THREE.BufferAttribute(out, itemSize, sample.normalized)
        mergedAttr.gpuType = sample.gpuType
        let offset = 0
        for (let m = 0; m < meshes.length; m++) {
          const count = (meshes[m]!.geometry.attributes[name] as THREE.BufferAttribute).count
          const mat = relativeMatrices[m]!
          if (name === 'normal') normalMatrix.getNormalMatrix(mat)
          for (let i = offset; i < offset + count; i++) {
            scratch.fromBufferAttribute(mergedAttr, i)
            if (name === 'position') scratch.applyMatrix4(mat)
            else if (name === 'normal') scratch.applyNormalMatrix(normalMatrix)
            else scratch.transformDirection(mat)
            mergedAttr.setXYZ(i, scratch.x, scratch.y, scratch.z)
          }
          offset += count
        }
        merged.setAttribute(name, mergedAttr)
        continue
      }
    }

    const mergedAttr = new THREE.BufferAttribute(out, itemSize, sample.normalized)
    mergedAttr.gpuType = sample.gpuType
    merged.setAttribute(name, mergedAttr)
  }

  merged.computeBoundingSphere()
  return merged
}

/** Batch only identical opaque materials; dynamic subtrees and hit targets keep their identity. */
export function batchStaticMeshes(root: THREE.Object3D): number {
  root.updateWorldMatrix(true, true)
  const inverse = root.matrixWorld.clone().invert()
  const buckets = new Map<string, { meshes: BatchableMesh[]; attributes: AttributeEntry[] }>()
  const meshProto = THREE.Mesh.prototype
  const visit = (object: THREE.Object3D): void => {
    if (object !== root && (!object.visible || object.userData.dynamic)) return
    if (object !== root && object instanceof THREE.Mesh && object.children.length === 0
      && !(object instanceof THREE.SkinnedMesh) && !(object instanceof THREE.InstancedMesh)
      && !Array.isArray(object.material) && object.material.visible && !object.material.transparent
      && !object.customDepthMaterial && !object.customDistanceMaterial
      && !object.userData.hitTestOnly
      && object.raycast === meshProto.raycast
      && object.onBeforeRender === meshProto.onBeforeRender
      && object.onAfterRender === meshProto.onAfterRender
      && object.onBeforeShadow === meshProto.onBeforeShadow
      && object.onAfterShadow === meshProto.onAfterShadow
      && object.matrixWorld.determinant() > 0) {
      const geometry = object.geometry as THREE.BufferGeometry
      const attributes = Object.entries(geometry.attributes).sort(([a], [b]) => a.localeCompare(b))
      const firstAttr = attributes[0]?.[1]
      if (attributes.length > 0
        && geometry.drawRange.start === 0 && geometry.drawRange.count === Infinity
        && Object.keys(geometry.morphAttributes).length === 0
        && attributes.every(([, attribute]) => attribute instanceof THREE.BufferAttribute && attribute.count === firstAttr!.count)) {
        const typedAttributes = attributes as AttributeEntry[]
        const key = [
          object.material.uuid, object.castShadow, object.receiveShadow, object.renderOrder,
          object.layers.mask, object.frustumCulled, !!object.userData.interactive, object.userData.kind ?? '',
          JSON.stringify(object.userData.clickThroughFor ?? null),
          !!geometry.index,
          ...typedAttributes.map(([name, a]) => `${name}:${a.itemSize}:${a.normalized}:${a.gpuType}:${a.array.constructor.name}`),
        ].join('|')
        const bucket = buckets.get(key)
        if (bucket) bucket.meshes.push(object)
        else buckets.set(key, { meshes: [object], attributes: typedAttributes })
      }
    }
    for (const child of object.children) visit(child)
  }
  visit(root)
  let saved = 0
  const replaced = new Set<THREE.BufferGeometry>()
  for (const { meshes, attributes } of buckets.values()) {
    if (meshes.length < 2) continue
    const geometry = mergeTransformedMeshes(meshes, inverse, attributes)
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
      ...(Array.isArray(first.userData.clickThroughFor)
        ? { clickThroughFor: [...first.userData.clickThroughFor] }
        : first.userData.clickThroughFor
          ? { clickThroughFor: first.userData.clickThroughFor }
          : {}),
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
