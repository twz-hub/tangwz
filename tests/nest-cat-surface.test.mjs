import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import * as THREE from 'three'
import { buildCat } from '../src/nest/build-cat.ts'
import {
  catHeadCheekScale, catHeadFrontSurfaceZ, catHeadMuzzleProjectionZ, catTorsoTaperScale,
} from '../src/nest/cat-features.ts'

const FUR_STRANDS = { low: 42000, medium: 63000, high: 90000 }
const FUR_BUFFER_BUDGET = { low: 11_500_000, medium: 17_000_000, high: 24_000_000 }
const FUR_HASHES = {
  low: {
    position: '64dbde99e37039051fae6590c37ead65b1ab8fc3708e18d7c9bc1da2e5cdbb30',
    normal: 'c1ffab145295fceefc67ce6443666e54345a54e15f155953eeecaba9316874f2',
    skinIndex: '7d3677f09db7e3481dfe473df6beff8cd5e427401babfe89672ea1e5dda8b145',
    skinWeight: 'cb6e2298be4fb2d479148c089cce6e6a994fcf501123c164b710b2b9c2006938',
    color: 'ee48eae72864c56ff731ef708eda63b48a4de272b016e744d1574b98f4e189f5',
  },
  medium: {
    position: '8d6a1bffe56cd1ff7baae925779cd9ec78421ca4312e392887fe41428d19d599',
    normal: '80c7b67f06f0ea6064eed5dd2b43dd134dba5f8f69af3efc50875464e500f28c',
    skinIndex: '1727d6a09383e72902aa0314fc038153c992b8dee43e77470da893f6e2a3aaf3',
    skinWeight: '8271820de2fa8451a9027dea69e6ef33256cbe1d10bd8a55be76f1fff459eb9f',
    color: '1b001d09fb1d376a6788ec9497f265337d32968bf1092cb415ea983db6ad37c0',
  },
  high: {
    position: '2d23cb36bf02b9cb4a20499ae6a9fb3ea4701e293479619363974f45e3e7ed85',
    normal: 'a297f45fc93212597b3d429355efaa1f1bb50f50ee4be9815b2810ff84d6ece6',
    skinIndex: '7faf51591a161241cf448196523304537d0c282e482d8cf6a723b8ee98162abb',
    skinWeight: 'f02b3ae8e94d7116f5c98d6e87ecc4c4fce75c79dd831c78714285bb0a941ef6',
    color: 'e412d784ed3e0bb5fe0edb28782c003d66b4d43da1d636431071717bb0f8b72f',
  },
}

function hashFurAttributes(geometry) {
  return Object.fromEntries(['position', 'normal', 'skinIndex', 'skinWeight', 'color'].map((name) => {
    const attribute = geometry.getAttribute(name)
    const bytes = Buffer.from(attribute.array.buffer, attribute.array.byteOffset, attribute.array.byteLength)
    return [name, createHash('sha256').update(bytes).digest('hex')]
  }))
}

function percentile(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor((sorted.length - 1) * fraction)]
}

function measureFurRegions(geometry) {
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const regions = { face: [], head: [], paw: [], body: [] }
  for (let i = 0; i < position.count; i += 4) {
    const x = (position.getX(i) + position.getX(i + 1)) / 2
    const y = (position.getY(i) + position.getY(i + 1)) / 2
    const z = (position.getZ(i) + position.getZ(i + 1)) / 2
    const dx = (position.getX(i + 2) + position.getX(i + 3)) / 2 - x
    const dy = (position.getY(i + 2) + position.getY(i + 3)) / 2 - y
    const dz = (position.getZ(i + 2) + position.getZ(i + 3)) / 2 - z
    const length = Math.hypot(dx, dy, dz)
    const nx = normal.getX(i) + normal.getX(i + 1)
    const ny = normal.getY(i) + normal.getY(i + 1)
    const nz = normal.getZ(i) + normal.getZ(i + 1)
    const lift = (dx * nx + dy * ny + dz * nz) / Math.hypot(nx, ny, nz)
    const region = y > 0.47 && z > 0.12 ? 'face'
      : y > 0.43 && z > 0.1 ? 'head'
        : y > 0.13 && y < 0.23 && z > 0.19 && Math.abs(x) < 0.20 ? 'paw'
          : 'body'
    regions[region].push({ length, lift })
  }
  return Object.fromEntries(Object.entries(regions).map(([name, values]) => [name, {
    count: values.length,
    lengthP50: percentile(values.map((value) => value.length), 0.5),
    liftP10: percentile(values.map((value) => value.lift), 0.1),
    liftP50: percentile(values.map((value) => value.lift), 0.5),
    liftP90: percentile(values.map((value) => value.lift), 0.9),
  }]))
}

test('fur generation is deterministic at every quality and preserves valid skinned attributes', () => {
  for (const quality of ['low', 'medium', 'high']) {
    const cat = buildCat(quality)
    const fur = cat.group.getObjectByName('Maimai_ShortFur')
    const geometry = fur.geometry
    const position = geometry.getAttribute('position')
    const normal = geometry.getAttribute('normal')
    const skinIndex = geometry.getAttribute('skinIndex')
    const skinWeight = geometry.getAttribute('skinWeight')
    const color = geometry.getAttribute('color')

    assert.deepEqual(hashFurAttributes(geometry), FUR_HASHES[quality], `${quality} reviewed fur baseline`)
    assert.equal(position.count, normal.count)
    assert.equal(position.count, skinIndex.count)
    assert.equal(position.count, skinWeight.count)
    assert.equal(position.count, color.count)
    assert.equal(position.count % 4, 0)
    assert.equal(geometry.index.count, position.count / 4 * 6)
    assert.ok(position.count <= FUR_STRANDS[quality] * 4)
    assert.ok(position.array.every(Number.isFinite))
    assert.ok(normal.array.every(Number.isFinite))
    assert.ok(skinWeight.array.every(Number.isFinite))
    assert.ok(color.array.every(Number.isFinite))

    const bufferBytes = Object.values(geometry.attributes)
      .reduce((total, attribute) => total + attribute.array.byteLength, geometry.index.array.byteLength)
    assert.ok(bufferBytes <= FUR_BUFFER_BUDGET[quality],
      `${quality} fur buffers must stay within budget, got ${bufferBytes}`)
    const regions = measureFurRegions(geometry)
    assert.ok(regions.body.count > 30000 && regions.head.count > 1000)
    assert.ok(regions.face.count > FUR_STRANDS[quality] * 0.05, `${quality} fur should cover the face`)
    assert.ok(regions.body.lengthP50 > 0.0074 && regions.body.lengthP50 < 0.0081)
    assert.ok(regions.body.liftP10 > 0.0034 && regions.body.liftP50 > 0.0039 && regions.body.liftP50 < 0.0043)
    assert.ok(regions.body.liftP90 < 0.005)
    assert.ok(regions.head.lengthP50 > 0.0073 && regions.head.lengthP50 < 0.0081)
    assert.ok(regions.head.liftP10 > 0.0033 && regions.head.liftP50 > 0.0038 && regions.head.liftP50 < 0.0043)
    assert.ok(regions.head.liftP90 < 0.005)
    assert.ok(regions.face.lengthP50 > 0.0054 && regions.face.lengthP50 < 0.0063)
    assert.ok(regions.face.liftP10 > 0.001 && regions.face.liftP50 > 0.0024 && regions.face.liftP50 < 0.003)
    assert.ok(regions.face.liftP90 < 0.0046)
    assert.ok(regions.paw.count > 300, `${quality} fur should cover both front paws`)
    assert.ok(regions.paw.lengthP50 > 0.003 && regions.paw.lengthP50 < 0.0042,
      `${quality} paw fur should be shorter than body fur, got ${regions.paw.lengthP50}`)
    assert.ok(regions.paw.liftP50 > 0.0007 && regions.paw.liftP50 < 0.0018,
      `${quality} paw fibers should sit close enough to reveal toe grooves, got ${regions.paw.liftP50}`)
    assertRenderedMuzzleRelief(cat, quality)

    for (let i = 0; i < position.count; i++) {
      const sum = skinWeight.getX(i) + skinWeight.getY(i) + skinWeight.getZ(i) + skinWeight.getW(i)
      assert.ok(Math.abs(sum - 1) < 1e-6, `${quality} vertex ${i} weights must sum to one`)
      assert.ok(skinIndex.getX(i) < fur.skeleton.bones.length)
      assert.ok(skinIndex.getY(i) < fur.skeleton.bones.length)
      assert.ok(skinIndex.getZ(i) < fur.skeleton.bones.length)
      assert.ok(skinIndex.getW(i) < fur.skeleton.bones.length)
    }

    if (quality === 'low') {
      const eyeCenters = cat.eyes.map((eye) => eye.getWorldPosition(new THREE.Vector3()))
      let fibersInsideEyeClearance = 0
      for (let i = 0; i < position.count; i += 4) {
        const x = (position.getX(i) + position.getX(i + 1)) / 2
        const y = (position.getY(i) + position.getY(i + 1)) / 2
        const z = (position.getZ(i) + position.getZ(i + 1)) / 2
        if (y > 0.5 && z > 0.14 && eyeCenters.some((eye) =>
          Math.abs(x - eye.x) < 0.05 && Math.abs(y - eye.y) < 0.042)) fibersInsideEyeClearance++
      }
      assert.equal(fibersInsideEyeClearance, 0, 'fur roots must stay out of the actual eye openings')
      let fibersOnToeGrooves = 0
      for (let i = 0; i < position.count; i += 4) {
        const x = (position.getX(i) + position.getX(i + 1)) / 2
        const y = (position.getY(i) + position.getY(i + 1)) / 2
        const z = (position.getZ(i) + position.getZ(i + 1)) / 2
        const localX = x - Math.sign(x) * 0.06
        if (y > 0.16 && y < 0.185 && z > 0.19
          && [-0.018, 0.018].some((creaseX) => Math.abs(localX - creaseX) < 0.0045)) {
          fibersOnToeGrooves++
        }
      }
      assert.equal(fibersOnToeGrooves, 0, 'short fur should leave clean channels over the toe grooves')
      const repeated = buildCat(quality).group.getObjectByName('Maimai_ShortFur').geometry
      assert.deepEqual(hashFurAttributes(repeated), hashFurAttributes(geometry), 'same input must produce identical fur')
    }
  }
})

test('Maimai has layered eyes and symmetric facial details', () => {
  const cat = buildCat('low')
  cat.group.updateMatrixWorld(true)
  const coat = cat.group.getObjectByName('Maimai_ContinuousCoat')
  assert.ok(Math.abs(
    catHeadFrontSurfaceZ(0.057, 0.028) - expectedHeadFrontSurfaceZ(0.057, 0.028),
  ) < 1e-6, 'feature anchor should use the true head-mesh local dimensions')
  assert.ok(Math.abs(
    catHeadFrontSurfaceZ(0.037, -0.065) - expectedHeadFrontSurfaceZ(0.037, -0.065),
  ) < 1e-6, 'lower cheek anchors must share the modeled cheek profile')
  assert.ok(catHeadCheekScale(-0.05) > 1.11, 'the cheek line should carry its fullness at mid-face')
  assert.ok(catHeadCheekScale(-0.15) < 1.02, 'the chin should taper below the cheek mass')
  assert.ok(catHeadMuzzleProjectionZ(0.028, -0.061) > 0.016
    && catHeadMuzzleProjectionZ(0.028, -0.061) < 0.021,
  'the muzzle pads should read as shallow cheek volume rather than raised cushions')
  assert.ok(catHeadMuzzleProjectionZ(0, -0.061) < 0.013
    && catHeadMuzzleProjectionZ(0.028, -0.061) - catHeadMuzzleProjectionZ(0, -0.061) > 0.004,
  'the center groove should stay soft but defined')
  assert.ok(catTorsoTaperScale(0.75) < 0.91 && catTorsoTaperScale(-0.75) > 1.09,
    'the fused torso field should taper across the shoulder-to-haunch profile')
  assert.equal(cat.eyes.length, 2)
  assert.ok(Math.abs(cat.eyes[0].position.y - 0.018) < 1e-8,
    'eyes should sit lower on the head to balance the muzzle')
  assert.ok(Math.abs(cat.eyes[0].position.x + cat.eyes[1].position.x) < 1e-8)
  assert.ok(Math.abs(cat.eyes[0].position.y - cat.eyes[1].position.y) < 1e-8)
  assert.ok(Math.abs(cat.eyes[0].position.z - cat.eyes[1].position.z) < 0.0005,
    'eye depth may follow sub-millimeter asymmetry in the baked coat')

  for (const eye of cat.eyes) {
    const socket = eye.getObjectByName('Maimai_EyeSocket')
    const iris = eye.getObjectByName('Maimai_Iris')
    const eyelids = eye.children.find((child) => child.name.startsWith('Maimai_Eyelids_'))
    const pupil = eye.getObjectByName('Maimai_VerticalPupil')
    assert.ok(socket?.isMesh)
    assert.ok(iris?.isMesh)
    assert.ok(eyelids?.isMesh)
    assert.ok(pupil?.isMesh)
    assert.ok(iris.scale.x < catEarEyeWidth(eye), 'iris should stay within the softened eyelid')
    assert.ok(iris.scale.x / catEarEyeWidth(eye) >= 0.8,
      'iris should fill the eye aperture instead of leaving a glasses-like pale rim')
    const irisGeometryPosition = iris.geometry.getAttribute('position')
    let irisGeometryRadius = 0
    for (let i = 0; i < irisGeometryPosition.count; i++) {
      irisGeometryRadius = Math.max(irisGeometryRadius, Math.abs(irisGeometryPosition.getX(i)))
    }
    assert.ok(irisGeometryRadius > 0.95 && irisGeometryRadius <= 1,
      'iris geometry must remain unit-sized when the mesh scale carries the authored radius')
    assertSurfacePatchClearance(cat, socket, 0.00008, 0.00075, 'eye socket')
    assertSurfacePatchClearance(cat, iris, 0.00045, 0.0011, 'iris')
    assertSurfacePatchClearance(cat, eyelids, -0.00005, 0.00055, 'inner eyelid', 96)
    const surface = headSurfaceHit(cat, eye.position.x, eye.position.y)
    const lensCenter = eye.localToWorld(new THREE.Vector3(0, 0, socket.geometry.getAttribute('position').getZ(0)))
    const lensClearance = lensCenter.clone().sub(surface.point).dot(surface.normal)
    assert.ok(lensClearance > 0.0002 && lensClearance < 0.00055,
      `eye patch should follow the rendered head surface, gap=${lensClearance}`)
    const irisCenterZ = iris.geometry.getAttribute('position').getZ(0)
    const irisCenter = iris.localToWorld(new THREE.Vector3(0, 0, irisCenterZ))
    const pupilBack = pupil.localToWorld(new THREE.Vector3(0, 0, -1))
    assert.ok(irisCenter.sub(lensCenter).dot(surface.normal) > 0.0003,
      'the iris must keep enough depth separation from the pale eye patch to avoid overlap')
    assert.ok(iris.material.roughness >= 0.75 && iris.material.clearcoat < 0.01,
      'the iris should keep its matte painted finish instead of catching hard triangular highlights')
    assert.ok(pupilBack.sub(irisCenter).dot(surface.normal) > 0,
      'the slit pupil must remain visibly layered over the iris')
    assert.equal(iris.material.map.image.width, 256)
    assert.ok(eye.getObjectByName('Maimai_EyeCatchlight'))
    assert.ok(eye.getObjectByName('Maimai_EyeCatchlightSmall'))
  }
  assert.equal(cat.group.getObjectByName('Maimai_Cheek_1'), undefined)
  assert.equal(cat.group.getObjectByName('Maimai_Muzzle_-1'), undefined)
  assert.equal(cat.group.getObjectByName('Maimai_Muzzle_1'), undefined,
    'muzzle warmth should be painted into the continuous coat, not placed on floating pads')

  const color = coat.geometry.getAttribute('color')
  const position = coat.geometry.getAttribute('position')
  const sampledWarmth = (centerX) => {
    let total = 0, count = 0
    for (let i = 0; i < position.count; i++) {
      const point = cat.head.worldToLocal(
        new THREE.Vector3(position.getX(i), position.getY(i), position.getZ(i)).applyMatrix4(coat.matrixWorld),
      )
      if (point.z > 0.12 && Math.abs(point.x - centerX) < 0.009 && Math.abs(point.y + 0.057) < 0.008) {
        total += color.getX(i) - color.getZ(i)
        count++
      }
    }
    assert.ok(count > 0, `expected muzzle color samples around x=${centerX}`)
    return total / count
  }
  assert.ok(sampledWarmth(-0.016) > sampledWarmth(-0.06) + 0.008,
    'muzzle tint should fade into the white shell without a mesh boundary')

  const whiskers = []
  const toes = []
  cat.group.traverse((object) => {
    if (object.name.startsWith('Maimai_Whisker_')) whiskers.push(object)
    if (object.name.startsWith('Maimai_Toe_')) toes.push(object)
  })
  assert.equal(whiskers.length, 4)
  assert.equal(toes.length, 4)
  const toeVolumes = []
  cat.group.traverse((object) => {
    if (object.name.startsWith('Maimai_PawToeVolume_')) toeVolumes.push(object)
  })
  assert.equal(toeVolumes.length, 6, 'each front paw should carry three fused toe lobes')
  const ringSize = 8
  for (const toe of toes) {
    const toePosition = toe.geometry.getAttribute('position')
    for (const row of [3, 7, 11, 15, 19]) {
      const center = new THREE.Vector3()
      for (let side = 0; side < ringSize; side++) {
        center.add(new THREE.Vector3().fromBufferAttribute(toePosition, row * ringSize + side))
      }
      center.multiplyScalar(1 / ringSize)
      const worldCenter = toe.localToWorld(center)
      const hit = coatSurfaceHitAtWorld(cat, worldCenter.x, worldCenter.y, worldCenter.z + 0.1)
      const gap = worldCenter.sub(hit.point).dot(hit.normal)
      assert.ok(gap >= 0.0004 && gap <= 0.0015,
        `toe groove ${toe.name} should follow the final fused coat, gap=${gap}`)
    }
  }

  let lowestWhiskerTip = Infinity, highestWhiskerTip = -Infinity
  for (const whisker of whiskers) {
    const position = whisker.geometry.getAttribute('position')
    const rows = position.count / 6
    assert.equal(rows, 25, 'whiskers should remain tapered 25-ring curves')
    const centerAt = (row) => {
      const point = new THREE.Vector3()
      for (let side = 0; side < 6; side++) {
        const vertex = row * 6 + side
        point.x += position.getX(vertex) / 6
        point.y += position.getY(vertex) / 6
        point.z += position.getZ(vertex) / 6
      }
      return point
    }
    const start = centerAt(0), middle = centerAt(10), tip = centerAt(rows - 1)
    assert.ok(middle.y - (start.y + tip.y) / 2 > 0.004,
      'whiskers should arc away from the cheek rather than read as straight rods')
    lowestWhiskerTip = Math.min(lowestWhiskerTip, tip.y)
    highestWhiskerTip = Math.max(highestWhiskerTip, tip.y)
    const rootSurface = headSurfaceHit(cat, start.x, start.y)
    const rootClearance = whisker.localToWorld(start.clone()).sub(rootSurface.point).dot(rootSurface.normal)
    assert.ok(rootClearance >= -0.0002 && rootClearance <= 0.0009,
      `whisker roots should emerge from the cheek coat, gap=${rootClearance}`)
    const middleSurface = headSurfaceHit(cat, middle.x, middle.y)
    const middleClearance = whisker.localToWorld(middle.clone()).sub(middleSurface.point).dot(middleSurface.normal)
    assert.ok(middleClearance >= 0.0009 && middleClearance <= 0.0022,
      `whisker shafts should lift gradually from their roots, gap=${middleClearance}`)
  }
  assert.ok(highestWhiskerTip - lowestWhiskerTip > 0.05, 'whisker rows should fan vertically')

  const nose = cat.group.getObjectByName('Maimai_Nose')
  nose.geometry.computeBoundingBox()
  const noseSize = nose.geometry.boundingBox.getSize(new THREE.Vector3())
  const noseWidth = noseSize.x * nose.scale.x
  const noseHeight = noseSize.y * nose.scale.y
  assert.ok(noseHeight / noseWidth > 0.8 && noseHeight / noseWidth < 1.3,
    `nose silhouette should read as a soft inverted triangle, got ${noseWidth}x${noseHeight}`)
  const noseVertices = nose.geometry.getAttribute('position')
  let upperHalfWidth = 0, lowerHalfWidth = 0
  for (let i = 0; i < noseVertices.count; i++) {
    const x = Math.abs(noseVertices.getX(i)), y = noseVertices.getY(i)
    if (y > nose.geometry.boundingBox.max.y - 0.004) upperHalfWidth = Math.max(upperHalfWidth, x)
    if (y < nose.geometry.boundingBox.min.y + 0.004) lowerHalfWidth = Math.max(lowerHalfWidth, x)
  }
  assert.ok(upperHalfWidth > lowerHalfWidth * 1.8,
    'nose should keep a rounded broad bridge and a gently tapered lower point')
  const noseSurface = headSurfaceHit(cat, nose.position.x, nose.position.y)
  const noseFront = nose.localToWorld(new THREE.Vector3(0, 0, nose.geometry.boundingBox.max.z))
  const noseClearance = noseFront.sub(noseSurface.point).dot(noseSurface.normal)
  assert.ok(noseClearance >= 0.0005 && noseClearance < 0.002, 'nose should sit just proud of the actual head surface')

  const coatPosition = coat.geometry.getAttribute('position')
  const coatColor = coat.geometry.getAttribute('color')
  let top = -Infinity, innerEarTintVertices = 0
  for (let i = 0; i < coatPosition.count; i++) {
    const y = coatPosition.getY(i), z = coatPosition.getZ(i)
    top = Math.max(top, y)
    if (y > 0.64 && z > 0.08 && coatColor.getX(i) < 0.96 && coatColor.getX(i) > coatColor.getY(i) * 1.25) {
      innerEarTintVertices++
    }
  }
  assert.ok(top > 0.70 && top < 0.76, `fused ears should preserve their shorter rounded height, got ${top}`)
  assert.ok(innerEarTintVertices > 8, 'the rendered ear shell should retain a visible warm inner-pinna region')
})

function expectedHeadFrontSurfaceZ(x, y) {
  const rx = 0.185 * 0.98
  const ry = 0.185 * 0.95
  const rz = 0.185 * 0.94
  const cheekScale = 1 + Math.exp(-(((y + 0.05) / 0.052) ** 2)) * 0.12
  return rz * Math.sqrt(Math.max(0, 1 - (x / (rx * cheekScale)) ** 2 - (y / ry) ** 2))
    + catHeadMuzzleProjectionZ(x, y)
}

function catEarEyeWidth(eye) {
  const position = eye.getObjectByName('Maimai_EyeSocket').geometry.getAttribute('position')
  let maxX = 0
  for (let i = 0; i < position.count; i++) maxX = Math.max(maxX, Math.abs(position.getX(i)))
  return maxX
}

function headSurfaceHit(cat, x, y) {
  const head = cat.head
  const coat = cat.group.getObjectByName('Maimai_ContinuousCoat')
  const origin = new THREE.Vector3(x, y, 1).applyMatrix4(head.matrixWorld)
  const normal = new THREE.Vector3(0, 0, 1).transformDirection(head.matrixWorld)
  const [hit] = new THREE.Raycaster(origin, normal.clone().negate()).intersectObject(coat, false)
  assert.ok(hit, `expected rendered coat surface below face point (${x}, ${y})`)
  return { point: hit.point, normal }
}

function coatSurfaceHitAtWorld(cat, x, y, z) {
  const coat = cat.group.getObjectByName('Maimai_ContinuousCoat')
  const [hit] = new THREE.Raycaster(
    new THREE.Vector3(x, y, z),
    new THREE.Vector3(0, 0, -1),
  ).intersectObject(coat, false)
  assert.ok(hit, `expected rendered coat surface below world point (${x}, ${y})`)
  return hit
}

function assertRenderedMuzzleRelief(cat, quality) {
  const zAt = (x) => cat.head.worldToLocal(
    headSurfaceHit(cat, x, -0.061).point.clone(),
  ).z
  const left = zAt(-0.028)
  const center = zAt(0)
  const right = zAt(0.028)
  const relief = (left + right) / 2 - center
  assert.ok(relief > 0.0035 && relief < 0.011,
    `${quality} rendered mesh should preserve soft twin muzzle definition without pillow-like peaks, relief=${relief}`)
  assert.ok(Math.abs(left - right) < 0.004,
    `${quality} rendered muzzle lobes should remain symmetric, left=${left}, right=${right}`)
}

function assertSurfacePatchClearance(cat, mesh, min, max, label, vertexLimit = Infinity) {
  const position = mesh.geometry.getAttribute('position')
  let lowest = Infinity, highest = -Infinity
  for (let i = 0; i < Math.min(position.count, vertexLimit); i++) {
    const vertex = mesh.localToWorld(new THREE.Vector3().fromBufferAttribute(position, i))
    const local = cat.head.worldToLocal(vertex.clone())
    const surface = headSurfaceHit(cat, local.x, local.y)
    const gap = vertex.sub(surface.point).dot(surface.normal)
    lowest = Math.min(lowest, gap)
    highest = Math.max(highest, gap)
  }
  assert.ok(lowest >= min && highest <= max,
    `${label} should conform across its full surface, gap=${lowest}..${highest}`)
}

test('Maimai has one connected coat, normalized weights and deforming head/paw controls', () => {
  const cat = buildCat()
  const mesh = cat.group.getObjectByName('Maimai_ContinuousCoat')
  const geometry = mesh.geometry
  const fur = cat.group.getObjectByName('Maimai_ShortFur')
  assert.ok(fur?.isSkinnedMesh)
  assert.equal(fur.skeleton, mesh.skeleton)
  assert.ok(fur.geometry.attributes.position.count > 30000)
  const furWeights = fur.geometry.attributes.skinWeight
  for (let i = 0; i < furWeights.count; i++) {
    assert.ok(Math.abs(furWeights.getX(i)+furWeights.getY(i)+furWeights.getZ(i)+furWeights.getW(i)-1)<1e-6)
  }
  const pos = geometry.attributes.position
  const weights = geometry.attributes.skinWeight
  const parent = Array.from({length: pos.count}, (_, i) => i)
  const root = (i) => parent[i] === i ? i : (parent[i] = root(parent[i]))
  for(let i = 0; i < geometry.index.count; i += 3) {
    const a = geometry.index.getX(i)
    for(let j = 1; j < 3; j++) parent[root(geometry.index.getX(i+j))] = root(a)
  }
  assert.equal(new Set(parent.map((_, i) => root(i))).size, 1)
  for(let i = 0; i < pos.count; i++) {
    assert.ok(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i)))
    assert.ok(Math.abs(weights.getX(i)+weights.getY(i)+weights.getZ(i)+weights.getW(i)-1)<1e-6)
  }
  const findFurVertex = (bone, predicate) => {
    const fiberPosition = fur.geometry.getAttribute('position')
    const fiberIndices = fur.geometry.getAttribute('skinIndex')
    const fiberWeights = fur.geometry.getAttribute('skinWeight')
    let selected = -1, highestWeight = 0
    for (let i = 0; i < fiberPosition.count; i++) {
      let weight = 0
      for (let channel = 0; channel < 4; channel++) {
        if (fiberIndices.getComponent(i, channel) === bone) weight += fiberWeights.getComponent(i, channel)
      }
      if (weight <= highestWeight
        || !predicate(fiberPosition.getX(i), fiberPosition.getY(i), fiberPosition.getZ(i))) continue
      selected = i
      highestWeight = weight
    }
    assert.ok(selected >= 0, `fur should include a deforming sample for bone ${bone}`)
    return selected
  }
  const headFurSample = findFurVertex(1, (_x, y, z) => y > 0.5 && z > 0.12)
  const pawFurSample = findFurVertex(2, (x, y, z) => y < 0.42 && z > 0.1 && Math.abs(x) < 0.2)
  const headFurBefore = fur.getVertexPosition(headFurSample, new THREE.Vector3())
  const pawFurBefore = fur.getVertexPosition(pawFurSample, new THREE.Vector3())
  const before = Array.from({length:pos.count}, (_, i) => mesh.getVertexPosition(i,new THREE.Vector3()))
  cat.head.rotation.z = 0.25
  cat.paw.rotation.x = -0.9
  cat.group.updateMatrixWorld(true)
  mesh.skeleton.update()
  assert.ok(
    fur.getVertexPosition(headFurSample, new THREE.Vector3()).distanceTo(headFurBefore) > 0.005,
    'short fur over the head must follow the head control',
  )
  assert.ok(
    fur.getVertexPosition(pawFurSample, new THREE.Vector3()).distanceTo(pawFurBefore) > 0.005,
    'short fur over the paw must follow the paw control',
  )
  let moved = 0
  before.forEach((p,i) => {if(p.distanceTo(mesh.getVertexPosition(i,new THREE.Vector3())) > 0.01) moved++})
  assert.ok(moved > 100)
})

test('Maimai keeps a compact, fuller seated body instead of a narrow upright silhouette', () => {
  const cat = buildCat('low')
  const body = cat.group.getObjectByName('Maimai_Body')
  const coat = cat.group.getObjectByName('Maimai_ContinuousCoat')
  const bounds = new THREE.Box3().setFromBufferAttribute(coat.geometry.getAttribute('position'), 0)
  const dimensions = bounds.getSize(new THREE.Vector3())

  assert.ok(body.scale.x / body.scale.y > 0.75, 'torso width should visually balance its height')
  assert.ok(dimensions.y < 0.84, `shortened head/ear silhouette should stay below 0.84, got ${dimensions.y}`)
  assert.ok(dimensions.z > 0.53, `fuller chest and haunches should add depth, got ${dimensions.z}`)
  assert.equal(cat.head.position.y, cat.head.userData.baseY, 'head pivot starts at its behavior-animation baseline')
  assert.ok(cat.group.getObjectByName('Maimai_UpperForeleg_1').scale.y < 0.09, 'compact forelegs should not create a long upright chest')
  const profileAt = (y) => {
    const position = coat.geometry.getAttribute('position')
    const xs = []
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), z = position.getZ(i)
      if (Math.abs(position.getY(i) - y) < 0.008
        && x > -0.31 && x < 0.31 && z > -0.16 && z < 0.13) xs.push(x)
    }
    assert.ok(xs.length >= 12, `expected a stable body section around y=${y}`)
    return { left: Math.min(...xs), right: Math.max(...xs) }
  }
  const haunch = profileAt(0.18)
  const shoulder = profileAt(0.40)
  const haunchWidth = haunch.right - haunch.left
  const shoulderWidth = shoulder.right - shoulder.left
  assert.ok(haunchWidth > 0.49 && shoulderWidth > 0.29 && shoulderWidth < 0.37,
    `the coat should have broad haunches and a compact shoulder, got ${haunchWidth}/${shoulderWidth}`)
  assert.ok(haunchWidth > shoulderWidth * 1.4, 'the torso should visibly taper from haunches to shoulders')
  assert.ok(Math.abs(haunch.left + haunch.right) < 0.015, 'the seated body section should stay balanced left-to-right')
  const color = coat.geometry.getAttribute('color')
  const position = coat.geometry.getAttribute('position')
  const red = Array.from({ length: color.count }, (_, i) => color.getX(i))
  assert.ok(Math.max(...red) - Math.min(...red) > 0.2, 'the fused shell should retain chest, paw and tail coat regions')
  const tailTip = new THREE.Vector3(0.28, 0.065, 0.29)
  let nearest = 0, nearestDistance = Infinity
  for (let i = 0; i < color.count; i++) {
    const distance = Math.hypot(
      position.getX(i) - tailTip.x,
      position.getY(i) - tailTip.y,
      position.getZ(i) - tailTip.z,
    )
    if (distance < nearestDistance) nearestDistance = distance, nearest = i
  }
  assert.ok(nearestDistance < 0.02, 'the tail cap should remain at its designed endpoint')
  assert.ok(color.getX(nearest) < 0.65, 'the tail cap should keep its visible cool-gray marking')
})
