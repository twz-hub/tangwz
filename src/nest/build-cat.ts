import * as THREE from 'three'
import { fuseCatSurface } from './cat-surface.ts'
import { addCatFur } from './cat-fur.ts'
import { takeCatBake } from './cat-bake.ts'

function fur(color: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.94 })
}

function irisTexture(): THREE.DataTexture {
  const size = 256
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size * 2 - 1
    const v = (y + 0.5) / size * 2 - 1
    const radius = Math.hypot(u, v)
    const angle = Math.atan2(v, u)
    const fibers = Math.sin(angle * 97 + radius * 12) * 0.045
      + Math.sin(angle * 163 - radius * 7) * 0.025
    const rim = THREE.MathUtils.smoothstep(radius, 0.78, 1)
    const shade = 0.92 + fibers - rim * 0.3
    const index = (y * size + x) * 4
    data[index] = Math.round(122 * shade)
    data[index + 1] = Math.round(155 * shade)
    data[index + 2] = Math.round(168 * shade)
    data[index + 3] = 255
  }
  const texture = new THREE.DataTexture(data, size, size)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

export type CatQuality = 'low' | 'medium' | 'high'

/** 外壳烘焙分辨率与毛发量按设备档位降级，低端机进 /nest 不再卡数秒 */
const BAKE_RESOLUTION: Record<CatQuality, number> = { low: 56, medium: 72, high: 88 }
const FUR_STRANDS: Record<CatQuality, number> = { low: 30000, medium: 46000, high: 65000 }

export function buildCat(quality: CatQuality = 'high'): {
  group: THREE.Group
  head: THREE.Mesh
  tail: THREE.Mesh
  eyes: THREE.Group[]
  paw: THREE.Group
  ears: THREE.Mesh[]
} {
  const group = new THREE.Group()
  group.name = 'nest-cat'
  group.userData.dynamic = true

  const coat = fur(0xe8e9ea)
  coat.name = 'Maimai_WhiteCoat'
  const darkCoat = fur(0xededed)
  darkCoat.name = 'Maimai_FaintMarkings'
  const white = fur(0xfff9f5)
  const pink = fur(0xf2c2c2)
  const noseMaterial = fur(0xd9a0a0)
  const dark = fur(0x252b30)
  const iris = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, map: irisTexture(), roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.12,
  })
  const eyeRim = fur(0xe8e9ea)
  const lip = fur(0x8c7275)

  const eyes: THREE.Group[] = []
  const ears: THREE.Mesh[] = []
  const paw = new THREE.Group()

  const sphere = new THREE.SphereGeometry(1, 28, 20)
  const shellParts: THREE.Mesh[] = []
  const ellipsoid = (
    material: THREE.Material,
    scale: [number, number, number],
    position: [number, number, number],
    parent: THREE.Object3D = group,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(sphere, material)
    mesh.scale.set(...scale)
    mesh.position.set(...position)
    parent.add(mesh)
    if (material === coat || material === darkCoat || (material === white && parent === group)) shellParts.push(mesh)
    return mesh
  }

  const curve = (
    points: [number, number, number][],
    radius: number,
    material: THREE.Material,
    parent: THREE.Object3D = group,
  ): THREE.Mesh => {
    const path = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)))
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(path, 20, radius, 7, false), material)
    parent.add(mesh)
    return mesh
  }

  // A slender seated silhouette; keep the existing animation pivots.
  ellipsoid(coat, [0.165, 0.285, 0.16], [0, 0.32, -0.025]).name = 'Maimai_Body'
  ellipsoid(white, [0.115, 0.20, 0.055], [0, 0.36, 0.105]).name = 'Maimai_Chest'
  ellipsoid(coat, [0.105, 0.15, 0.095], [0, 0.53, 0.025]).name = 'Maimai_Neck'

  for (const side of [-1, 1]) {
    ellipsoid(coat, [0.095, 0.17, 0.125], [side * 0.105, 0.18, -0.07])
    ellipsoid(darkCoat, [0.058, 0.045, 0.09], [side * 0.13, 0.05, 0.08])

    const frontLeg = side === 1 ? paw : new THREE.Group()
    frontLeg.name = side === 1 ? 'nest-cat-paw' : 'nest-cat-resting-paw'
    frontLeg.position.set(side * 0.073, 0.365, 0.14)
    group.add(frontLeg)

    ellipsoid(coat, [0.041, 0.19, 0.045], [0, -0.14, 0], frontLeg)
    ellipsoid(darkCoat, [0.052, 0.043, 0.075], [0, -0.32, 0.052], frontLeg)

    if (side === 1) {
      ellipsoid(pink, [0.028, 0.004, 0.034], [0, -0.362, 0.054], frontLeg)
    }

    for (const offset of [-0.018, 0.018]) {
      curve([
        [offset, -0.304, 0.10],
        [offset, -0.318, 0.132],
      ], 0.0018, darkCoat, frontLeg)
    }
  }

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.185, 32, 24), coat)
  head.name = 'nest-cat-head'
  head.geometry.scale(0.84, 0.91, 0.89)
  // Narrow the lower cheeks into a soft wedge without changing face attachment coordinates.
  const positions = head.geometry.getAttribute('position')
  for (let i = 0; i < positions.count; i++) {
    const y = positions.getY(i)
    if (y < 0) positions.setX(i, positions.getX(i) * (1 + y * 1.6))
  }
  head.geometry.computeVertexNormals()
  head.position.set(0, 0.625, 0.065)
  head.userData.baseY = head.position.y
  group.add(head)
  shellParts.push(head)

  const earShape = new THREE.Shape()
  earShape.moveTo(-0.071, 0)
  earShape.quadraticCurveTo(-0.058, 0.075, -0.015, 0.135)
  earShape.quadraticCurveTo(0.012, 0.15, 0.072, 0.015)
  earShape.closePath()
  const earGeometry = new THREE.ExtrudeGeometry(earShape, {
    depth: 0.052, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.009, bevelSegments: 3,
  })

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeometry, darkCoat)
    ear.name = `Maimai_Ear_${side}`
    ear.scale.set(0.86, 1.02, 1)
    ear.position.set(side * 0.104, 0.105, -0.018)
    ear.rotation.z = side * -0.22
    ear.userData.baseRotationZ = ear.rotation.z
    ears.push(ear)
    head.add(ear)

    const innerShape = new THREE.Shape()
    innerShape.moveTo(-0.045, 0.012)
    innerShape.quadraticCurveTo(-0.044, 0.05, -0.011, 0.115)
    innerShape.quadraticCurveTo(-0.002, 0.125, 0.009, 0.1)
    innerShape.quadraticCurveTo(0.025, 0.055, 0.045, 0.018)
    innerShape.quadraticCurveTo(0, -0.004, -0.045, 0.012)
    const innerGeometry = new THREE.ExtrudeGeometry(innerShape, {
      depth: 0.002, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.002, bevelSegments: 4, curveSegments: 20,
    })
    const innerVertices = innerGeometry.getAttribute('position')
    for (let i = 0; i < innerVertices.count; i++) {
      const y = innerVertices.getY(i)
      const x = innerVertices.getX(i)
      // Curl the rim forward instead of leaving a rigid planar pink insert.
      const width = Math.max(0.008, 0.048 * (1 - y / 0.14))
      innerVertices.setZ(i, innerVertices.getZ(i) + 0.008 * Math.min(1, (x / width) ** 2))
    }
    innerGeometry.computeVertexNormals()
    const inside = new THREE.Mesh(innerGeometry, pink)
    inside.name = `Maimai_InnerEar_${side}`
    inside.scale.set(0.74, 0.82, 1)
    inside.position.set(0, 0.014, 0.054)
    ear.add(inside)

    // White cheek patches
    shellParts.push(ellipsoid(white, [0.048, 0.034, 0.03], [side * 0.037, -0.049, 0.157], head))

    const eye = new THREE.Group()
    eye.name = `nest-cat-eye-${side === -1 ? 'left' : 'right'}`
    eye.position.set(side * 0.072, 0.018, 0.134)
    eye.rotation.y = side * 0.42
    eye.rotation.z = side * 0.12
    head.add(eye)
    eyes.push(eye)

    // A curved skin annulus overlaps the iris edge and blends back into the face.
    const lidPositions: number[] = []
    const lidIndices: number[] = []
    const segments = 64
    for (let ring = 0; ring < 4; ring++) {
      const t = ring / 3
      for (let i = 0; i <= segments; i++) {
        const angle = i / segments * Math.PI * 2
        const sin = Math.sin(angle)
        const x = Math.cos(angle) * (0.032 + t * 0.014)
        const y = sin * ((sin > 0 ? 0.023 : 0.025) + t * 0.017)
        const z = 0.009 * (1 - t) - 0.018 * t * t
        lidPositions.push(x, y, z)
        if (ring < 3 && i < segments) {
          const a = ring * (segments + 1) + i
          const b = a + segments + 1
          lidIndices.push(a, b, a + 1, a + 1, b, b + 1)
        }
      }
    }
    const lidGeometry = new THREE.BufferGeometry()
    lidGeometry.setAttribute('position', new THREE.Float32BufferAttribute(lidPositions, 3))
    lidGeometry.setIndex(lidIndices)
    lidGeometry.computeVertexNormals()
    const eyelid = new THREE.Mesh(lidGeometry, coat)
    eyelid.name = `Maimai_Eyelids_${side}`
    eye.add(eyelid)

    ellipsoid(eyeRim, [0.036, 0.033, 0.009], [0, 0, -0.003], eye).name = 'Maimai_EyeSocket'
    const irisGeometry = new THREE.SphereGeometry(1, 48, 32)
    const irisPositions = irisGeometry.getAttribute('position')
    const irisUvs = irisGeometry.getAttribute('uv')
    for (let i = 0; i < irisPositions.count; i++) {
      irisUvs.setXY(i, irisPositions.getX(i) * 0.5 + 0.5, irisPositions.getY(i) * 0.5 + 0.5)
    }
    const irisMesh = new THREE.Mesh(irisGeometry, iris)
    irisMesh.name = 'Maimai_Iris'
    irisMesh.scale.set(0.033, 0.030, 0.011)
    irisMesh.position.z = 0.001
    eye.add(irisMesh)
    ellipsoid(dark, [0.010, 0.021, 0.003], [0, 0.001, 0.012], eye).name = 'Maimai_Pupil'
    ellipsoid(white, [0.0035, 0.0035, 0.002], [-0.006, 0.01, 0.015], eye).name = 'Maimai_EyeHighlight'

    // Whiskers
    for (let i = 0; i < 3; i++) {
      const y = -0.04 - i * 0.018
      curve([
        [side * 0.062, y, 0.178],
        [side * 0.16, y + (1 - i) * 0.015, 0.18],
        [side * 0.215, y + (1 - i) * 0.033, 0.16],
      ], 0.0009, darkCoat, head).name = `Maimai_Whisker_${side}_${i}`
    }

  }

  // White chin/muzzle area
  shellParts.push(ellipsoid(white, [0.032, 0.028, 0.024], [0, -0.065, 0.175], head))

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.017, 3), noseMaterial)
  nose.name = 'Maimai_Nose'
  nose.rotation.z = Math.PI
  nose.rotation.x = Math.PI / 2
  nose.position.set(0, -0.039, 0.19)
  head.add(nose)

  curve([[0, -0.047, 0.197], [0, -0.06, 0.207], [0, -0.069, 0.207]], 0.0012, lip, head).name = 'Maimai_Philtrum'
  for (const side of [-1, 1]) {
    curve([[0, -0.069, 0.207], [side * 0.013, -0.074, 0.205], [side * 0.027, -0.065, 0.198]], 0.0012, lip, head).name = `Maimai_Smile_${side}`
  }

  // Long, thin tail with a faint gray rounded tip.
  const tail = curve([
    [0, 0, 0], [0.14, -0.035, -0.045], [0.26, -0.09, 0.04],
    [0.31, -0.12, 0.21], [0.28, -0.12, 0.35], [0.18, -0.1, 0.4],
  ], 0.026, coat)
  tail.name = 'nest-cat-tail'
  tail.position.set(0.1, 0.165, -0.11)

  ellipsoid(darkCoat, [0.028, 0.027, 0.028], [0.18, -0.1, 0.4], tail)

  const surface = fuseCatSurface(group, coat, [group, head, paw, tail, ...ears], shellParts, tail, ears, {
    resolution: BAKE_RESOLUTION[quality],
    prebaked: takeCatBake(quality),
  })
  addCatFur(surface, FUR_STRANDS[quality])

  group.traverse((object) => {
    object.userData = { ...object.userData, interactive: true, kind: 'cat', dynamic: true }
    if (!(object instanceof THREE.Mesh)) return
    object.castShadow = object.receiveShadow = true
    if (object.name === 'Maimai_ShortFur') object.castShadow = object.receiveShadow = false
  })

  return { group, head, tail, eyes, paw, ears }
}
