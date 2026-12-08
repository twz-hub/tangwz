import * as THREE from 'three'
import { fuseCatSurface } from './cat-surface.ts'
import { addCatFur } from './cat-fur.ts'
import { takeCatBake } from './cat-bake.ts'
import {
  CAT_IRIS_RADIUS_X, CAT_IRIS_RADIUS_Y, catEarGeometry, catEyeGeometry, catHeadFrontSurfaceZ, catIrisTexture, catMuzzleTintWeight, catNoseGeometry, catWhiskerGeometry,
} from './cat-features.ts'

function fur(color: number): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color, roughness: 0.98, sheen: 0.16, sheenColor: 0xeee8e1, sheenRoughness: 0.98,
  })
}

export type CatQuality = 'low' | 'medium' | 'high'

/** 外壳烘焙分辨率与毛发量按设备档位降级，低端机进 /nest 不再卡数秒 */
const BAKE_RESOLUTION: Record<CatQuality, number> = { low: 64, medium: 80, high: 96 }
const FUR_STRANDS: Record<CatQuality, number> = { low: 42000, medium: 63000, high: 90000 }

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

  const coat = fur(0xffffff)
  coat.vertexColors = true
  coat.name = 'Maimai_WhiteCoat'
  const darkCoat = fur(0xaebbc0)
  darkCoat.name = 'Maimai_FaintMarkings'
  const white = fur(0xf3eae2)
  const pink = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.96, side: THREE.DoubleSide })
  const noseMaterial = fur(0xd99590)
  const lip = fur(0xa18d88)
  const toeCrease = fur(0x98847e)
  const socket = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, vertexColors: true, roughness: 0.98, sheen: 0.08, sheenRoughness: 1,
    side: THREE.DoubleSide,
  })
  const iris = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, map: catIrisTexture(), roughness: 0.82, clearcoat: 0, clearcoatRoughness: 1,
    specularIntensity: 0.22, specularColor: 0xa9c1c5,
  })
  const pupil = new THREE.MeshPhysicalMaterial({
    color: 0x101617, roughness: 0.58, clearcoat: 0, specularIntensity: 0.16,
  })
  const eyeGlint = new THREE.MeshBasicMaterial({ color: 0xfff8ed, toneMapped: false })
  const eyelidMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 0.96, side: THREE.DoubleSide,
  })
  const whiskerMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.96 })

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

  // Lower the chest into the haunches so the seated silhouette reads as a cat, not a bust.
  ellipsoid(coat, [0.255, 0.215, 0.25], [0, 0.24, -0.045]).name = 'Maimai_Body'
  ellipsoid(white, [0.17, 0.098, 0.125], [0, 0.30, 0.118]).name = 'Maimai_Chest'
  ellipsoid(coat, [0.133, 0.075, 0.115], [0, 0.375, 0.035]).name = 'Maimai_Shoulder'

  for (const side of [-1, 1]) {
    ellipsoid(coat, [0.139, 0.135, 0.148], [side * 0.126, 0.145, -0.068])
    ellipsoid(darkCoat, [0.066, 0.029, 0.075], [side * 0.151, 0.035, 0.06])

    const frontLeg = side === 1 ? paw : new THREE.Group()
    frontLeg.name = side === 1 ? 'nest-cat-paw' : 'nest-cat-resting-paw'
    frontLeg.position.set(side * 0.078, 0.337, 0.176)
    group.add(frontLeg)

    ellipsoid(coat, [0.063, 0.061, 0.068], [-side * 0.008, -0.024, 0.006], frontLeg).name = `Maimai_UpperForeleg_${side}`
    ellipsoid(coat, [0.056, 0.077, 0.064], [0, -0.089, 0.024], frontLeg).name = `Maimai_LowerForeleg_${side}`
    ellipsoid(coat, [0.071, 0.047, 0.087], [0, -0.164, 0.053], frontLeg).name = `Maimai_FrontPaw_${side}`

    for (const [index, offset] of [-0.038, 0, 0.038].entries()) {
      const toeY = -0.169
      const toeSurfaceZ = 0.053 + 0.087 * Math.sqrt(Math.max(
        0, 1 - (offset / 0.071) ** 2 - ((toeY + 0.164) / 0.047) ** 2,
      ))
      ellipsoid(coat, [0.028, 0.024, 0.026], [
        offset, toeY, toeSurfaceZ + 0.002 - 0.026,
      ], frontLeg).name = `Maimai_PawToeVolume_${side}_${index}`
    }
    for (const offset of [-0.019, 0.019]) {
      const pawSurfaceZ = (x: number, y: number) =>
        0.053 + 0.087 * Math.sqrt(Math.max(
          0, 1 - (x / 0.071) ** 2 - ((y + 0.164) / 0.047) ** 2,
        ))
      curve([
        [offset, -0.146, pawSurfaceZ(offset, -0.146) + 0.0011],
        [offset, -0.176, pawSurfaceZ(offset, -0.176) + 0.0011],
      ], 0.00072, toeCrease, frontLeg).name = `Maimai_Toe_${side}_${offset}`
    }
  }

  const headGeometry = new THREE.SphereGeometry(0.185, 48, 36)
  headGeometry.scale(0.98, 0.95, 0.94)
  const head = new THREE.Mesh(headGeometry, coat)
  head.name = 'nest-cat-head'
  head.scale.setScalar(0.98)
  head.position.set(0, 0.56, 0.065)
  head.userData.baseY = head.position.y
  group.add(head)
  shellParts.push(head)

  const earGeometry = catEarGeometry(coat.color)

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeometry, pink)
    ear.name = `Maimai_Ear_${side}`
    ear.scale.set(side * 1.08, 0.94, 1)
    ear.position.set(side * 0.116, 0.083, -0.02)
    ear.rotation.z = side * -0.18
    ear.userData.baseRotationZ = ear.rotation.z
    ears.push(ear)
    head.add(ear)

    const eye = new THREE.Group()
    eye.name = `nest-cat-eye-${side === -1 ? 'left' : 'right'}`
    const eyeX = side * 0.057
    const eyeY = 0.024
    eye.position.set(eyeX, eyeY, catHeadFrontSurfaceZ(eyeX, eyeY) + 0.00012)
    head.add(eye)
    eyes.push(eye)

    const eyeGeometry = catEyeGeometry(coat.color, eyeX, eyeY)
    const socketMesh = new THREE.Mesh(eyeGeometry.lens, socket)
    socketMesh.name = 'Maimai_EyeSocket'
    eye.add(socketMesh)

    const irisGeometry = new THREE.CircleGeometry(1, 48)
    const irisPositions = irisGeometry.getAttribute('position')
    for (let i = 0; i < irisPositions.count; i++) {
      const x = irisPositions.getX(i) * CAT_IRIS_RADIUS_X
      const y = irisPositions.getY(i) * CAT_IRIS_RADIUS_Y
      const radius = Math.hypot(irisPositions.getX(i), irisPositions.getY(i))
      irisPositions.setZ(i,
        catHeadFrontSurfaceZ(eyeX + x, eyeY + y) - catHeadFrontSurfaceZ(eyeX, eyeY)
        + (1 - radius * radius) * 0.00012)
    }
    irisGeometry.computeVertexNormals()
    const irisMesh = new THREE.Mesh(irisGeometry, iris)
    irisMesh.name = 'Maimai_Iris'
    irisMesh.scale.set(CAT_IRIS_RADIUS_X, CAT_IRIS_RADIUS_Y, 1)
    irisMesh.position.set(0, 0, 0.00062)
    eye.add(irisMesh)

    const pupilMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), pupil)
    pupilMesh.name = 'Maimai_VerticalPupil'
    pupilMesh.scale.set(0.0046, 0.0112, 0.00028)
    pupilMesh.position.set(0, -0.001, 0.00102)
    eye.add(pupilMesh)

    const glintGeometry = new THREE.SphereGeometry(1, 16, 12)
    const glint = new THREE.Mesh(glintGeometry, eyeGlint)
    glint.name = 'Maimai_EyeCatchlight'
    glint.scale.set(0.0015, 0.0019, 0.00016)
    glint.position.set(-0.0042, 0.0045, 0.00155)
    eye.add(glint)
    const glintSmall = new THREE.Mesh(glintGeometry.clone(), eyeGlint)
    glintSmall.name = 'Maimai_EyeCatchlightSmall'
    glintSmall.scale.set(0.00045, 0.00045, 0.0001)
    glintSmall.position.set(0.0045, -0.005, 0.00148)
    eye.add(glintSmall)

    const eyelid = new THREE.Mesh(eyeGeometry.lids, eyelidMaterial)
    eyelid.name = `Maimai_Eyelids_${side}`
    eye.add(eyelid)

    const whiskerRows = [
      { startY: -0.043, endX: 0.125, endY: -0.018, bow: 0.015 },
      { startY: -0.058, endX: 0.136, endY: -0.061, bow: 0.018 },
      { startY: -0.073, endX: 0.121, endY: -0.098, bow: 0.016 },
    ]
    for (const [i, row] of whiskerRows.entries()) {
      const point = (x: number, y: number, lift = 0.003) =>
        new THREE.Vector3(side * x, y, catHeadFrontSurfaceZ(side * x, y) + lift)
      const path = new THREE.CatmullRomCurve3(Array.from({ length: 5 }, (_, sample) => {
        const t = sample / 4
        const x = THREE.MathUtils.lerp(0.041, row.endX, t)
        const y = THREE.MathUtils.lerp(row.startY, row.endY, t)
          + Math.sin(Math.PI * t) * row.bow
        return point(x, y, THREE.MathUtils.lerp(0.0024, 0.0016, t))
      }))
      const whisker = new THREE.Mesh(catWhiskerGeometry(path), whiskerMaterial)
      whisker.name = `Maimai_Whisker_${side}_${i}`
      head.add(whisker)
    }
  }

  const nose = new THREE.Mesh(catNoseGeometry(), noseMaterial)
  nose.name = 'Maimai_Nose'
  nose.position.set(0, -0.036, catHeadFrontSurfaceZ(0, -0.036) - 0.0025)
  nose.scale.set(1.15, 1.12, 1)
  head.add(nose)

  const mouthPoint = (x: number, y: number): [number, number, number] =>
    [x, y, catHeadFrontSurfaceZ(x, y) + 0.0032]
  curve([
    mouthPoint(0, -0.046), mouthPoint(0, -0.059), mouthPoint(0, -0.065),
  ], 0.00058, lip, head).name = 'Maimai_Philtrum'
  for (const side of [-1, 1]) {
    curve([
      mouthPoint(0, -0.065), mouthPoint(side * 0.013, -0.069), mouthPoint(side * 0.026, -0.06),
    ], 0.00058, lip, head).name = `Maimai_Smile_${side}`
  }

  // Long, thin tail with a faint gray rounded tip.
  const tail = curve([
    [0, 0, 0], [0.14, -0.035, -0.045], [0.26, -0.09, 0.04],
    [0.31, -0.12, 0.21], [0.28, -0.12, 0.35], [0.18, -0.1, 0.4],
  ], 0.032, coat)
  tail.name = 'nest-cat-tail'
  tail.position.set(0.1, 0.165, -0.11)

  ellipsoid(darkCoat, [0.015, 0.015, 0.015], [0.18, -0.1, 0.4], tail)

  const surface = fuseCatSurface(group, coat, [group, head, paw, tail, ...ears], shellParts, tail, ears, {
    resolution: BAKE_RESOLUTION[quality],
    prebaked: takeCatBake(quality),
  })
  group.updateMatrixWorld(true)
  surface.skeleton.update()
  const gridMin = -0.23
  const gridStep = 0.0015
  const gridSize = 307
  const depthGrid = new Float32Array(gridSize * gridSize).fill(Number.NaN)
  const coatPositions = new Float32Array(surface.geometry.getAttribute('position').count * 3)
  const coatPoint = new THREE.Vector3()
  for (let i = 0; i < surface.geometry.getAttribute('position').count; i++) {
    surface.getVertexPosition(i, coatPoint)
    head.worldToLocal(surface.localToWorld(coatPoint))
    coatPositions[i * 3] = coatPoint.x
    coatPositions[i * 3 + 1] = coatPoint.y
    coatPositions[i * 3 + 2] = coatPoint.z
  }
  const coatColors = surface.geometry.getAttribute('color')
  const muzzleTint = new THREE.Color(0xffe4df)
  for (let i = 0; i < coatColors.count; i++) {
    const x = coatPositions[i * 3]!
    const y = coatPositions[i * 3 + 1]!
    const z = coatPositions[i * 3 + 2]!
    if (z < 0.12) continue
    const amount = catMuzzleTintWeight(x, y) * 0.40
    if (amount < 0.002) continue
    for (let channel = 0; channel < 3; channel++) {
      const color = coatColors.getComponent(i, channel)
      const target = channel === 0 ? muzzleTint.r : channel === 1 ? muzzleTint.g : muzzleTint.b
      coatColors.setComponent(i, channel, THREE.MathUtils.lerp(color, target, amount))
    }
  }
  coatColors.needsUpdate = true
  const coatIndex = surface.geometry.index!
  for (let triangle = 0; triangle < coatIndex.count; triangle += 3) {
    const a = coatIndex.getX(triangle) * 3
    const b = coatIndex.getX(triangle + 1) * 3
    const c = coatIndex.getX(triangle + 2) * 3
    const ax = coatPositions[a]!, ay = coatPositions[a + 1]!, az = coatPositions[a + 2]!
    const bx = coatPositions[b]!, by = coatPositions[b + 1]!, bz = coatPositions[b + 2]!
    const cx = coatPositions[c]!, cy = coatPositions[c + 1]!, cz = coatPositions[c + 2]!
    const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if (Math.abs(area) < 1e-9) continue
    const minX = Math.max(0, Math.floor((Math.min(ax, bx, cx) - gridMin) / gridStep))
    const maxX = Math.min(gridSize - 1, Math.ceil((Math.max(ax, bx, cx) - gridMin) / gridStep))
    const minY = Math.max(0, Math.floor((Math.min(ay, by, cy) - gridMin) / gridStep))
    const maxY = Math.min(gridSize - 1, Math.ceil((Math.max(ay, by, cy) - gridMin) / gridStep))
    for (let gy = minY; gy <= maxY; gy++) for (let gx = minX; gx <= maxX; gx++) {
      const x = gridMin + gx * gridStep
      const y = gridMin + gy * gridStep
      const wa = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / area
      const wb = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / area
      const wc = 1 - wa - wb
      if (wa < -1e-5 || wb < -1e-5 || wc < -1e-5) continue
      const z = wa * az + wb * bz + wc * cz
      const offset = gy * gridSize + gx
      if (!Number.isFinite(depthGrid[offset]!) || z > depthGrid[offset]!) depthGrid[offset] = z
    }
  }
  const shellDepthAt = (x: number, y: number): number | undefined => {
    const gx = (x - gridMin) / gridStep
    const gy = (y - gridMin) / gridStep
    if (gx < 0 || gy < 0 || gx > gridSize - 1 || gy > gridSize - 1) return undefined
    const x0 = Math.floor(gx), y0 = Math.floor(gy)
    const x1 = Math.min(gridSize - 1, x0 + 1), y1 = Math.min(gridSize - 1, y0 + 1)
    const tx = gx - x0, ty = gy - y0
    const samples = [
      [y0 * gridSize + x0, (1 - tx) * (1 - ty)],
      [y0 * gridSize + x1, tx * (1 - ty)],
      [y1 * gridSize + x0, (1 - tx) * ty],
      [y1 * gridSize + x1, tx * ty],
    ] as const
    let weightedDepth = 0, totalWeight = 0
    for (const [offset, weight] of samples) {
      const depth = depthGrid[offset]!
      if (!Number.isFinite(depth)) continue
      weightedDepth += depth * weight
      totalWeight += weight
    }
    return totalWeight > 0 ? weightedDepth / totalWeight : undefined
  }
  const conformToFace = (
    mesh: THREE.Mesh,
    parentOffset: THREE.Vector3,
    parentSurfaceCorrection = 0,
  ) => {
    const positions = mesh.geometry.getAttribute('position')
    const scale = mesh.scale
    for (let i = 0; i < positions.count; i++) {
      const x = parentOffset.x + mesh.position.x + positions.getX(i) * scale.x
      const y = parentOffset.y + mesh.position.y + positions.getY(i) * scale.y
      const expected = catHeadFrontSurfaceZ(x, y)
      const actual = shellDepthAt(x, y)
      if (actual === undefined) continue
      const current = parentOffset.z + mesh.position.z + positions.getZ(i) * scale.z
      positions.setZ(i, (
        actual + current - expected - parentSurfaceCorrection - parentOffset.z - mesh.position.z
      ) / scale.z)
    }
    positions.needsUpdate = true
    mesh.geometry.computeVertexNormals()
  }
  for (const eye of eyes) {
    const expected = catHeadFrontSurfaceZ(eye.position.x, eye.position.y)
    const actual = shellDepthAt(eye.position.x, eye.position.y)
    const correction = actual === undefined ? 0 : actual - expected
    eye.position.z += correction
    const eyeMeshes = eye.children.filter((child): child is THREE.Mesh => (child as THREE.Mesh).isMesh)
    for (const mesh of eyeMeshes) conformToFace(mesh, eye.position, correction)
  }
  const faceMeshes = group.children.flatMap((child) => child.children)
    .filter((child): child is THREE.Mesh =>
      child instanceof THREE.Mesh
       && child.name.startsWith('Maimai_Whisker_'))
  for (const mesh of faceMeshes) conformToFace(mesh, new THREE.Vector3())
  for (const mesh of [nose, ...['Maimai_Philtrum', 'Maimai_Smile_-1', 'Maimai_Smile_1']
    .map((name) => group.getObjectByName(name) as THREE.Mesh)]) {
    conformToFace(mesh, new THREE.Vector3())
  }
  const toeCreases: THREE.Mesh[] = []
  group.traverse((object) => {
    if (object instanceof THREE.Mesh && object.name.startsWith('Maimai_Toe_')) toeCreases.push(object)
  })
  const toeRaycaster = new THREE.Raycaster()
  const toeDown = new THREE.Vector3(0, 0, -1)
  const rayOrigin = new THREE.Vector3()
  for (const crease of toeCreases) {
    const tube = crease.geometry as THREE.TubeGeometry
    const points: THREE.Vector3[] = []
    for (let row = 0; row <= 20; row++) {
      rayOrigin.copy(crease.localToWorld(tube.parameters.path.getPointAt(row / 20)))
      rayOrigin.z += 0.1
      toeRaycaster.set(rayOrigin, toeDown)
      toeRaycaster.far = 0.3
      const hit = toeRaycaster.intersectObject(surface, false)[0]
      points.push(hit?.normal
        ? crease.worldToLocal(hit.point.clone().addScaledVector(hit.normal, 0.001))
        : tube.parameters.path.getPointAt(row / 20))
    }
    crease.geometry = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(points), 20, tube.parameters.radius, 7, false,
    )
    tube.dispose()
  }
  const eyeZones = eyes.map((eye) => {
    const center = eye.getWorldPosition(new THREE.Vector3())
    return { x: center.x, y: center.y, halfWidth: 0.05, halfHeight: 0.042 }
  })
  addCatFur(surface, FUR_STRANDS[quality], eyeZones)

  group.traverse((object) => {
    object.userData = { ...object.userData, interactive: true, kind: 'cat', dynamic: true }
    if (!(object instanceof THREE.Mesh)) return
    object.castShadow = object.receiveShadow = true
    if (object.name === 'Maimai_ShortFur') object.castShadow = object.receiveShadow = false
  })

  return { group, head, tail, eyes, paw, ears }
}
