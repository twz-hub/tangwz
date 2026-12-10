import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export const GARDEN_SHRUBS = [
  [-2.55, 0.12],
  [-2.73, 0.48],
  [-2.1, 0.65],
  [1.48, -1.85],
] as const

export const GRASS_PATCH_COUNT = 40
export const GRASS_BLADES_PER_PATCH = 7

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

/** A curved, tapered leaf surface centered on its basal stem. */
export function createCurvedBladeGeometry(lengthSegments = 12, widthSegments = 6): THREE.BufferGeometry {
  const positions: number[] = []
  const indices: number[] = []
  for (let i = 0; i <= lengthSegments; i++) {
    const t = i / lengthSegments
    const taper = 0.025 + 0.975 * Math.sin(Math.PI * t) ** 0.82
    const curveX = 0.13 * t * t
    const curveZ = 0.085 * t * t
    for (let j = 0; j <= widthSegments; j++) {
      const across = j / widthSegments * 2 - 1
      positions.push(
        curveX + across * 0.5 * taper,
        t + 0.025 * Math.sin(Math.PI * t),
        curveZ + 0.038 * Math.sin(Math.PI * t) * (1 - across * across),
      )
    }
  }
  const row = widthSegments + 1
  for (let i = 0; i < lengthSegments; i++) {
    for (let j = 0; j < widthSegments; j++) {
      const a = i * row + j
      const b = a + row
      indices.push(a, b, a + 1, a + 1, b, b + 1)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  return geometry
}

/** Orient a local +Y blade outward and up without introducing shear. */
export function orientBlade(
  object: THREE.Object3D,
  position: THREE.Vector3,
  azimuth: number,
  lean: number,
  width: number,
  length: number,
): void {
  const direction = new THREE.Vector3(
    Math.sin(azimuth) * Math.sin(lean),
    Math.cos(lean),
    Math.cos(azimuth) * Math.sin(lean),
  ).normalize()
  const widthAxis = new THREE.Vector3(Math.cos(azimuth), 0, -Math.sin(azimuth))
  const normal = new THREE.Vector3().crossVectors(widthAxis, direction).normalize()
  const basis = new THREE.Matrix4().makeBasis(widthAxis, direction, normal)
  object.position.copy(position)
  object.quaternion.setFromRotationMatrix(basis)
  object.scale.set(width, length, 1)
  object.updateMatrix()
}

/** Keep ground cover away from architecture, paths and outdoor interaction footprints. */
export function isGrassPointClear(x: number, z: number): boolean {
  if (x * x + z * z > 3.86 * 3.86 || x * x + z * z < 1.15 * 1.15) return false
  if (Math.abs(x) < 1.62 && z > -1.76 && z < 1.03) return false
  if (z > 1.48 && z < 3.25 && Math.abs(x) < 0.76) return false
  if (((x - 2.16) / 0.96) ** 2 + ((z - 0.34) / 1.24) ** 2 < 1.12) return false
  if (((x + 1.8) / 1.12) ** 2 + ((z - 1.9) / 1.06) ** 2 < 1.12) return false
  if ((x - 2.12) ** 2 / 0.85 ** 2 + (z - 0.1) ** 2 / 0.52 ** 2 < 1) return false
  if (Math.abs(x - 2.3) < 0.98 && z > 1.75 && z < 2.64) return false
  if ((x - 0.98) ** 2 + (z - 2.62) ** 2 < 0.48 ** 2) return false
  if ((x + 2.4) ** 2 + (z - 0.48) ** 2 < 0.62 ** 2) return false
  if (GARDEN_SHRUBS.some(([sx, sz]) => (x - sx) ** 2 + (z - sz) ** 2 < 0.38 ** 2)) return false
  if (Math.abs(z + 2.47) < 0.17 && Math.abs(x) < 1.56) return false
  if (Math.abs(x - 2.68) < 0.17 && Math.abs(z + 1.1) < 0.78) return false
  if (Math.abs(x + 0.67) < 0.22 && Math.abs(z - 2.62) < 0.22) return false
  if (Math.abs(x - 0.75) < 0.22 && Math.abs(z - 1.65) < 0.22) return false
  if (Math.abs(x - 2.56) < 0.22 && Math.abs(z + 0.82) < 0.22) return false
  if (Math.hypot(x + 2.73, z - 0.82) < 0.29 || Math.hypot(x + 2.48, z - 0.95) < 0.29) return false
  return true
}

const TREE_CROWNS: Array<[number, number, number, number]> = [
  [0.02, 1.61, -0.04, 0.48],
  [-0.36, 1.3, 0.12, 0.38],
  [0.35, 1.42, -0.13, 0.4],
  [-0.19, 1.63, -0.29, 0.36],
  [0.25, 1.75, 0.15, 0.32],
  [-0.13, 1.33, 0.39, 0.29],
]

const CANOPY_LOBES: Array<{ offset: [number, number, number]; radius: [number, number, number]; layer: number }> = [
  { offset: [0, 0, 0], radius: [0.59, 0.42, 0.52], layer: 1 },
  { offset: [-0.43, -0.1, 0.045], radius: [0.4, 0.34, 0.4], layer: 0 },
  { offset: [0.4, -0.12, -0.055], radius: [0.42, 0.34, 0.38], layer: 2 },
  { offset: [-0.13, 0.2, -0.33], radius: [0.37, 0.34, 0.38], layer: 2 },
  { offset: [0.16, 0.28, 0.14], radius: [0.34, 0.34, 0.37], layer: 1 },
  { offset: [-0.12, -0.29, 0.28], radius: [0.33, 0.27, 0.34], layer: 0 },
]

const CANOPY_COLORS = [0x617d68, 0x799477, 0x91a482].map((color) => new THREE.Color(color))

function createTaperedBranch(
  points: THREE.Vector3[],
  baseRadius: number,
  tipRadius: number,
  radialSegments = 8,
  tubularSegments = 12,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points)
  const frames = curve.computeFrenetFrames(tubularSegments, false)
  const positions = new Float32Array((tubularSegments + 1) * radialSegments * 3)
  const indices: number[] = []
  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments
    const radius = tipRadius + (baseRadius - tipRadius) * (1 - t) ** 1.2
    const center = curve.getPointAt(t)
    for (let j = 0; j < radialSegments; j++) {
      const angle = j / radialSegments * Math.PI * 2
      const offset = frames.normals[i]!.clone().multiplyScalar(Math.cos(angle))
        .addScaledVector(frames.binormals[i]!, Math.sin(angle))
      const vertex = center.clone().addScaledVector(offset, radius)
      const index = (i * radialSegments + j) * 3
      positions[index] = vertex.x
      positions[index + 1] = vertex.y
      positions[index + 2] = vertex.z
    }
  }
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * radialSegments + j
      const b = i * radialSegments + (j + 1) % radialSegments
      const c = (i + 1) * radialSegments + (j + 1) % radialSegments
      const d = (i + 1) * radialSegments + j
      indices.push(a, b, d, b, c, d)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function createLobedCanopy(scale: number, seed: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  for (let index = 0; index < CANOPY_LOBES.length; index++) {
    const lobe = CANOPY_LOBES[index]!
    const geometry = new THREE.SphereGeometry(1, 18, 12)
    const position = geometry.getAttribute('position')
    const phase = seed * 1.7 + index * 2.13
    for (let vertex = 0; vertex < position.count; vertex++) {
      const x = position.getX(vertex)
      const y = position.getY(vertex)
      const z = position.getZ(vertex)
      const longitude = Math.atan2(z, x)
      const latitude = Math.asin(THREE.MathUtils.clamp(y, -1, 1))
      const wave = 0.075 * Math.sin(longitude * 3 + phase) * Math.cos(latitude * 2)
        + 0.038 * Math.sin(longitude * 5 - phase * 0.7 + latitude * 3)
        + 0.025 * Math.cos(latitude * 5 + longitude * 2 + phase)
      const radius = 1 + wave
      position.setXYZ(vertex, x * radius, y * radius, z * radius)
    }
    geometry.computeVertexNormals()
    const color = CANOPY_COLORS[lobe.layer]!
    const colors = new Float32Array(position.count * 3)
    for (let vertex = 0; vertex < position.count; vertex++) {
      colors[vertex * 3] = color.r
      colors[vertex * 3 + 1] = color.g
      colors[vertex * 3 + 2] = color.b
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(...lobe.offset).multiplyScalar(scale),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, seed * 0.21 + index * 0.61, 0)),
      new THREE.Vector3(...lobe.radius).multiplyScalar(scale),
    )
    geometry.applyMatrix4(matrix)
    parts.push(geometry)
  }
  const merged = mergeGeometries(parts)
  parts.forEach((part) => part.dispose())
  if (!merged) throw new Error('Unable to merge garden canopy lobes')
  return merged
}

/** Curved, tapered trunk and forks feed a layered canopy; each foliage lobe remains independently animated. */
export function createGardenTree(bark: THREE.MeshStandardMaterial): { group: THREE.Group; crowns: THREE.Mesh[] } {
  const group = new THREE.Group()
  group.name = 'nest-garden-tree'
  const branchPaths = [
    [[0.01, 0.52, 0], [-0.1, 0.86, 0.08], [-0.34, 1.16, 0.13]],
    [[0.01, 0.62, 0], [0.16, 0.93, -0.06], [0.34, 1.23, -0.13]],
    [[0.02, 0.77, -0.01], [-0.08, 1.08, -0.14], [-0.17, 1.46, -0.24]],
    [[0, 0.7, 0.02], [-0.18, 0.99, 0.13], [-0.39, 1.27, 0.11]],
    [[0.02, 0.87, -0.04], [0.16, 1.12, 0.05], [0.3, 1.48, 0.16]],
    [[0.01, 0.91, 0.03], [-0.02, 1.2, 0.24], [-0.1, 1.44, 0.34]],
  ]
  const branchParts = [
    createTaperedBranch([
      new THREE.Vector3(0.025, 0.015, 0),
      new THREE.Vector3(0.005, 0.57, 0.018),
      new THREE.Vector3(0.035, 1.3, -0.015),
    ], 0.104, 0.018, 12, 18),
    ...branchPaths.map((path, index) => createTaperedBranch(
      path.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      0.043 - index * 0.0015,
      0.008,
    )),
  ]
  const branchGeometry = mergeGeometries(branchParts)
  branchParts.forEach((part) => part.dispose())
  if (!branchGeometry) throw new Error('Unable to merge garden branches')
  const branches = new THREE.Mesh(branchGeometry, bark)
  branches.name = 'nest-garden-tree-branches'
  branches.castShadow = branches.receiveShadow = true
  group.add(branches)

  const foliage = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.97, vertexColors: true })
  const crowns = TREE_CROWNS.map(([x, y, z, scale], index) => {
    const crown = new THREE.Mesh(createLobedCanopy(scale, index + 1), foliage)
    crown.position.set(x, y, z)
    crown.name = `nest-tree-crown-${index}`
    crown.userData = { clickThroughFor: ['swing'], interactive: true, kind: 'tree', dynamic: true }
    crown.castShadow = crown.receiveShadow = true
    group.add(crown)
    return crown
  })
  return { group, crowns }
}

/** Nine curved leaves per shrub give volume without reverting to single round blobs. */
export function createGardenShrubs(): THREE.InstancedMesh {
  const leafMaterial = new THREE.MeshStandardMaterial({
    color: 0x738c70,
    roughness: 0.94,
    side: THREE.DoubleSide,
  })
  const mesh = new THREE.InstancedMesh(
    createCurvedBladeGeometry(10, 5),
    leafMaterial,
    GARDEN_SHRUBS.length * 9,
  )
  mesh.name = 'nest-garden-shrubs'
  const random = seededRandom(9127)
  const transform = new THREE.Object3D()
  const position = new THREE.Vector3()
  const color = new THREE.Color()
  let instance = 0
  for (const [shrubIndex, [x, z]] of GARDEN_SHRUBS.entries()) {
    const phase = shrubIndex * 0.73
    for (let leaf = 0; leaf < 9; leaf++) {
      const layer = leaf < 6 ? 0 : 1
      const azimuth = phase + leaf * GOLDEN_ANGLE + (random() - 0.5) * 0.24
      const lean = layer ? 0.24 + random() * 0.25 : 0.62 + random() * 0.28
      const length = layer ? 0.27 + random() * 0.08 : 0.31 + random() * 0.12
      const radius = layer ? 0.055 + random() * 0.065 : random() * 0.08
      position.set(x + Math.cos(azimuth) * radius, -1.005, z + Math.sin(azimuth) * radius)
      orientBlade(transform, position, azimuth, lean, 0.12 + random() * 0.06, length)
      mesh.setMatrixAt(instance, transform.matrix)
      color.setHSL(0.27 + (random() - 0.5) * 0.035, 0.18 + random() * 0.08, 0.39 + random() * 0.13)
      mesh.setColorAt(instance, color)
      instance++
    }
  }
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.castShadow = mesh.receiveShadow = true
  mesh.computeBoundingBox()
  mesh.computeBoundingSphere()
  return mesh
}

function seededRandom(initialSeed: number): () => number {
  let seed = initialSeed >>> 0
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
