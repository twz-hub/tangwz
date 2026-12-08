import * as THREE from 'three'
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  catHeadCheekScale, catHeadFrontSurfaceZ, catHeadMuzzleProjectionZ, catMuzzleTintWeight, catTorsoTaperScale,
} from './cat-features.ts'

type Volume = {
  center: THREE.Vector3
  radii: THREE.Vector3
  inverse: THREE.Matrix4
  scale: number
  bone: number
  color: THREE.Color
  form?: 'head' | 'torso'
}

// Bake a smooth union once; the existing animation pivots become skeletal controls.
export function fuseCatSurface(
  group: THREE.Group, material: THREE.Material, controls: THREE.Object3D[],
  sources: THREE.Mesh[], tail: THREE.Mesh, ears: THREE.Mesh[],
  options: { resolution?: number; prebaked?: THREE.BufferGeometry } = {},
): THREE.SkinnedMesh {
  group.updateMatrixWorld(true)
  const bones = controls.map((control, i) => {
    const bone = new THREE.Bone()
    bone.name = `Maimai_Joint_${i}`
    control.add(bone)
    return bone
  })
  const volumes: Volume[] = []
  const owner = (object: THREE.Object3D): number => {
    let current: THREE.Object3D | null = object
    while (current) {
      const index = controls.indexOf(current)
      if (index >= 0) return index
      current = current.parent
    }
    return 0
  }
  const add = (
    center: THREE.Vector3,
    radii: THREE.Vector3,
    matrix: THREE.Matrix4,
    bone: number,
    color: THREE.Color,
    form?: Volume['form'],
  ) => {
    const inverse = matrix.clone().invert()
    const scale = new THREE.Vector3().setFromMatrixScale(inverse)
    volumes.push({
      center, radii, inverse, scale: Math.max(scale.x, scale.y, scale.z), bone, color,
      ...(form ? { form } : {}),
    })
  }
  for (const source of sources) {
    source.geometry.computeBoundingBox()
    const bounds = source.geometry.boundingBox!
    const sourceMaterial = Array.isArray(source.material) ? source.material[0] : source.material
    const color = sourceMaterial instanceof THREE.MeshStandardMaterial || sourceMaterial instanceof THREE.MeshPhysicalMaterial
      ? sourceMaterial.color
      : new THREE.Color(0xffffff)
    add(
      bounds.getCenter(new THREE.Vector3()),
      bounds.getSize(new THREE.Vector3()).multiplyScalar(0.5),
      source.matrixWorld,
      owner(source),
      color,
      source.name === 'nest-cat-head' ? 'head'
        : source.name === 'Maimai_Body' ? 'torso'
          : undefined,
    )
  }
  const markingColor = sources.reduce((darkest, source) => {
    const sourceMaterial = Array.isArray(source.material) ? source.material[0] : source.material
    const color = sourceMaterial instanceof THREE.MeshStandardMaterial || sourceMaterial instanceof THREE.MeshPhysicalMaterial
      ? sourceMaterial.color
      : new THREE.Color(0xffffff)
    return color.r + color.g + color.b < darkest.r + darkest.g + darkest.b ? color : darkest
  }, new THREE.Color(0xffffff))
  for (const ear of ears) {
    const coatColor = material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshPhysicalMaterial
      ? material.color
      : new THREE.Color(0xffffff)
    const innerPinna = new THREE.Color(0xe0a0a4)
    for (let i = 0; i < 8; i++) {
      const t = i / 7
      const inner = THREE.MathUtils.smoothstep(t, 0.02, 0.2) * (1 - THREE.MathUtils.smoothstep(t, 0.55, 0.9))
      const pinnaColor = coatColor.clone().lerp(innerPinna, inner * 0.94)
      add(new THREE.Vector3(-0.012 * t, 0.125 * t, 0.025),
        new THREE.Vector3(0.064 * (1 - t) + 0.009, 0.025, 0.014 * (1 - t) + 0.004),
        ear.matrixWorld, owner(ear), pinnaColor)
    }
  }
  const path = (tail.geometry as THREE.TubeGeometry).parameters.path
  const tailMaterial = Array.isArray(tail.material) ? tail.material[0] : tail.material
  const tailColor = tailMaterial instanceof THREE.MeshStandardMaterial || tailMaterial instanceof THREE.MeshPhysicalMaterial
    ? tailMaterial.color
    : new THREE.Color(0xffffff)
  for (let i = 0; i <= 40; i++) {
    const t = i / 40
    const taper = THREE.MathUtils.smoothstep(t, 0.08, 1)
    const radius = THREE.MathUtils.lerp(0.03, 0.017, taper)
    const tipShade = THREE.MathUtils.smoothstep(t, 0.8, 1)
    const segmentColor = tailColor.clone().lerp(markingColor, tipShade)
    add(path.getPointAt(t), new THREE.Vector3().setScalar(radius), tail.matrixWorld, owner(tail), segmentColor)
  }
  const point = new THREE.Vector3()
  const local = new THREE.Vector3()
  const distances = new Float64Array(volumes.length)
  const distance = (p: THREE.Vector3, v: Volume) => {
    local.copy(p).applyMatrix4(v.inverse).sub(v.center)
    if (v.form === 'head') {
      const headX = local.x
      local.x /= catHeadCheekScale(local.y)
      local.z -= catHeadMuzzleProjectionZ(headX, local.y)
    } else if (v.form === 'torso') {
      const normalizedY = local.y / v.radii.y
      local.x /= catTorsoTaperScale(normalizedY)
      local.z /= 1 - THREE.MathUtils.clamp(normalizedY, -1, 1) * 0.045
    }
    // Ellipsoid distance approximation, corrected for the source's local scaling.
    local.divide(v.radii)
    const k0 = local.length()
    const k1 = local.divide(v.radii).length()
    return k1 > 1e-8 ? k0 * (k0 - 1) / k1 / v.scale : -Math.min(v.radii.x, v.radii.y, v.radii.z) / v.scale
  }
  const geometry = options.prebaked ?? bakeGeometry()
  function bakeGeometry(): THREE.BufferGeometry {
  // 低端机按档位降分辨率，避免 68 万体素同步烘焙在弱设备上卡数秒
  const resolution = options.resolution ?? 88
  const extent = 0.64
  const offset = new THREE.Vector3(0.08, 0.46, 0.06)
  const extractor = new MarchingCubes(resolution, material, false, false, 100000)
  extractor.isolation = 0
  for (let z = 0; z < resolution; z++) for (let y = 0; y < resolution; y++) for (let x = 0; x < resolution; x++) {
    point.set(x, y, z).multiplyScalar(2 / resolution).subScalar(1).multiplyScalar(extent).add(offset)
    let d = 10
    for (const volume of volumes) {
      const next = distance(point, volume)
      const h = Math.max(0.018 - Math.abs(d - next), 0) / 0.018
      d = Math.min(d, next) - h * h * 0.0045
    }
    extractor.field[x + resolution * (y + resolution * z)] = -d
  }
  extractor.update()
  const raw = new THREE.BufferGeometry()
  raw.setAttribute('position', new THREE.BufferAttribute((extractor.geometry.getAttribute('position').array as Float32Array).slice(0, extractor.count * 3), 3))
  raw.scale(extent, extent, extent).translate(offset.x, offset.y, offset.z)
  const geometry = mergeVertices(raw, 1e-5)
  raw.dispose()
  extractor.geometry.dispose()
  // Taubin smoothing removes voxel ripples without steadily shrinking the silhouette.
  const vertices = geometry.getAttribute('position') as THREE.BufferAttribute
  const adjacent = Array.from({ length: vertices.count }, () => new Set<number>())
  const triangles = geometry.index!
  for (let i = 0; i < triangles.count; i += 3) {
    const face = [triangles.getX(i), triangles.getX(i + 1), triangles.getX(i + 2)]
    for (const a of face) for (const b of face) if (a !== b) adjacent[a]!.add(b)
  }
  const next = new Float32Array(vertices.array.length)
  for (let pass = 0; pass < 12; pass++) {
    const factor = pass % 2 === 0 ? 0.5 : -0.53
    for (let i = 0; i < vertices.count; i++) {
      const neighbors = adjacent[i]!
      for (let axis = 0; axis < 3; axis++) {
        let sum = 0
        neighbors.forEach((j) => { sum += vertices.array[j * 3 + axis]! })
        const current = vertices.array[i * 3 + axis]!
        next[i * 3 + axis] = current + factor * (sum / Math.max(1, neighbors.size) - current)
      }
    }
    vertices.array.set(next)
  }
  const headVolume = volumes.find((volume) => volume.form === 'head')
  if (headVolume) {
    // Coarse MarchingCubes plus Taubin smoothing can erase the muzzle relief.
    // Restore only the local residual toward the authored head surface.
    const headMatrix = headVolume.inverse.clone().invert()
    for (let i = 0; i < vertices.count; i++) {
      point.fromBufferAttribute(vertices, i)
      local.copy(point).applyMatrix4(headVolume.inverse).sub(headVolume.center)
      const front = THREE.MathUtils.smoothstep(local.z, 0.08, 0.13)
      const muzzleMask = THREE.MathUtils.smoothstep(
        catMuzzleTintWeight(local.x, local.y), 0.10, 0.50,
      ) * front
      if (muzzleMask < 1e-4) continue
      local.z = THREE.MathUtils.lerp(
        local.z, catHeadFrontSurfaceZ(local.x, local.y), muzzleMask,
      )
      point.copy(local).add(headVolume.center).applyMatrix4(headMatrix)
      vertices.array[i * 3] = point.x
      vertices.array[i * 3 + 1] = point.y
      vertices.array[i * 3 + 2] = point.z
    }
  }
  geometry.computeVertexNormals()
  const indices: number[] = [], weights: number[] = []
  const position = geometry.getAttribute('position')
  const colors = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i)
    let minimum = Infinity
    volumes.forEach((volume, j) => { distances[j] = distance(point, volume); minimum = Math.min(minimum, distances[j]!) })
    const influences = new Array<number>(bones.length).fill(0)
    let colorWeight = 0, red = 0, green = 0, blue = 0
    volumes.forEach((volume, j) => {
      influences[volume.bone] = Math.max(influences[volume.bone]!, Math.exp(-(distances[j]! - minimum) * 110))
      const blend = Math.exp(-Math.max(0, distances[j]! - minimum) * 88)
      colorWeight += blend
      red += volume.color.r * blend
      green += volume.color.g * blend
      blue += volume.color.b * blend
    })
    colors[i * 3] = red / colorWeight
    colors[i * 3 + 1] = green / colorWeight
    colors[i * 3 + 2] = blue / colorWeight
    const sorted = influences.map((weight, bone) => ({ weight, bone })).sort((a, b) => b.weight - a.weight).slice(0, 4)
    const sum = sorted.reduce((total, entry) => total + entry.weight, 0)
    sorted.forEach((entry) => { indices.push(entry.bone); weights.push(entry.weight / sum) })
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4))
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4))
  return geometry
  }
  // Empty control geometry keeps facial children visible without rendering old shells.
  const oldGeometry = new Set<THREE.BufferGeometry>()
  const empty = new THREE.BufferGeometry()
  for (const mesh of [...sources, tail, ...ears]) {
    oldGeometry.add(mesh.geometry)
    mesh.geometry = empty
  }
  const stillUsed = new Set<THREE.BufferGeometry>()
  group.traverse((object) => { if (object instanceof THREE.Mesh) stillUsed.add(object.geometry) })
  oldGeometry.forEach((geometry) => { if (!stillUsed.has(geometry)) geometry.dispose() })
  const surface = new THREE.SkinnedMesh(geometry, material)
  surface.name = 'Maimai_ContinuousCoat'
  surface.frustumCulled = false
  group.add(surface)
  group.updateMatrixWorld(true)
  surface.bind(new THREE.Skeleton(bones))
  return surface
}
