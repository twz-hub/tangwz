import * as THREE from 'three'

export type CatQuality = 'low' | 'medium' | 'high'
/** Dedicated expression pivots avoid reopening base/routine blinks or moving the root. */
export interface CatExpressionRig {
  eyes: THREE.Group[]
  lids: THREE.Mesh[]
  mouth: THREE.Group
  smiles: THREE.Mesh[]
  yawn: THREE.Mesh
}
export type CatHead = THREE.Group & { userData: { baseY: number; expression?: CatExpressionRig } }

/** Hard model ceilings, including hidden expression geometry; no fur/extra texture tiers. */
export const CAT_MODEL_BUDGET = { meshes: 72, triangles: 22000, materials: 12, textures: 1 } as const
export type CatEar = THREE.Mesh & { userData: { baseRotationZ: number } }

export type CatRigPivot = THREE.Group & { userData: { basePosition: [number, number, number] } }
export interface CatLocomotionRig {
  torso: CatRigPivot
  forelegs: CatRigPivot[]
  hindlegs: CatRigPivot[]
}

export interface CatModel {
  rig: CatLocomotionRig
  group: THREE.Group
  head: CatHead
  tail: THREE.Group
  eyes: THREE.Group[]
  paw: THREE.Group
  ears: CatEar[]
  expression: CatExpressionRig
}

type Point = [number, number, number]

const COLORS = {
  coat: 0xeee3d3,
  cream: 0xfbf4e6,
  patch: 0xb9c4c9,
  patchSoft: 0xcdd6da,
  pink: 0xf2a7b8,
  nose: 0xe58a97,
  blush: 0xf6c3c8,
  eye: 0x33302e,
  iris: 0x8a5a3b,
  line: 0x6b5d57,
  whisker: 0xd8d2cc,
} as const

function earGeometry(width: number, height: number, depth: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  shape.moveTo(-width / 2, 0)
  shape.quadraticCurveTo(-width / 2, height * 0.55, 0, height)
  shape.quadraticCurveTo(width / 2, height * 0.55, width / 2, 0)
  shape.quadraticCurveTo(0, -height * 0.12, -width / 2, 0)
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015,
    bevelSegments: 2, curveSegments: 8,
  })
  geometry.translate(0, 0, -depth / 2)
  return geometry
}

/** Seated toon Maimai, adapted from the standalone build-cat-toon prototype.
 * Quality remains accepted by the scene factory; this lightweight model needs no bake or fur tier.
 */
export function buildCat(_quality: CatQuality = 'high'): CatModel {
  const group = new THREE.Group()
  group.name = 'nest-cat'

  // Owned by this instance, including in Node (no canvas/document dependency).
  const gradient = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat)
  gradient.name = 'Maimai_ToonGradient'
  gradient.minFilter = gradient.magFilter = THREE.NearestFilter
  gradient.generateMipmaps = false
  gradient.needsUpdate = true
  let remainingMaterials = 0
  const toon = (color: number): THREE.MeshToonMaterial => {
    const material = new THREE.MeshToonMaterial({ color, gradientMap: gradient })
    remainingMaterials++
    let disposed = false
    // Both scene.dispose and TrackedResources dispose materials, but neither collects gradientMap.
    // Keep the shared texture until the last distinct owner is released, even on partial teardown.
    // Do not alias it to map: that would also sample it as the coat's diffuse color.
    material.addEventListener('dispose', () => {
      if (disposed) return
      disposed = true
      if (--remainingMaterials === 0) gradient.dispose()
    })
    return material
  }
  // Broad toon materials plus a few low-poly patch meshes provide coat depth without
  // diffuse decals, transparent layers, extra textures or a fur shell.
  const coat = toon(COLORS.coat)
  const cream = toon(COLORS.cream)
  const patch = toon(COLORS.patch)
  const patchSoft = toon(COLORS.patchSoft)
  const pink = toon(COLORS.pink)
  const line = toon(COLORS.line)
  const whisker = toon(COLORS.whisker)
  const iris = toon(COLORS.iris)
  const pupil = toon(COLORS.eye)
  const noseMaterial = toon(COLORS.nose)
  const blush = toon(COLORS.blush)
  const glint = new THREE.MeshBasicMaterial({ color: 0xffffff })

  const ellipsoid = (
    material: THREE.Material, size: Point, position: Point, parent: THREE.Object3D,
    name = '', detail = false,
  ): THREE.Mesh => {
    const geometry = new THREE.SphereGeometry(1, detail ? 12 : 24, detail ? 8 : 16)
    geometry.scale(...size)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(...position)
    mesh.name = name
    parent.add(mesh)
    return mesh
  }
  const tube = (
    points: Point[], radius: number, material: THREE.Material, parent: THREE.Object3D,
    name = '', segments = 10, radialSegments = 6,
  ): THREE.Mesh => {
    const path = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)))
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(path, segments, radius, radialSegments, false), material)
    mesh.name = name
    parent.add(mesh)
    return mesh
  }

  const pivot = (name: string): CatRigPivot => {
    const part: CatRigPivot = Object.assign(new THREE.Group(), {
      userData: { basePosition: [0, 0, 0] as [number, number, number] },
    })
    part.name = name
    group.add(part)
    return part
  }
  const torso = pivot('nest-cat-torso')
  const forelegs: CatRigPivot[] = []
  const hindlegs: CatRigPivot[] = []

  // Broad haunches and a tapered chest read as a seated cat even at room-overview scale.
  const profile = [
    [0.001, 0], [0.26, 0], [0.345, 0.05], [0.365, 0.16], [0.345, 0.30],
    [0.30, 0.44], [0.245, 0.56], [0.185, 0.65], [0.10, 0.70], [0.001, 0.715],
  ].map(([x, y]) => new THREE.Vector2(x, y))
  const bodyGeometry = new THREE.LatheGeometry(profile, 28)
  bodyGeometry.scale(1, 1, 0.88)
  const body = new THREE.Mesh(bodyGeometry, coat)
  body.name = 'Maimai_Body'
  torso.add(body)

  for (const side of [-1, 1]) {
    const leg = pivot(`nest-cat-hindleg-${side}`)
    hindlegs.push(leg)
    ellipsoid(coat, [0.16, 0.20, 0.24], [side * 0.27, 0.17, 0.02], leg, `Maimai_Haunch_${side}`)
    const foot = ellipsoid(cream, [0.105, 0.065, 0.16], [side * 0.27, 0.055, 0.24], leg)
    foot.rotation.y = side * -0.25
    for (const offset of [-0.035, 0.035]) {
      tube([[side * 0.27 + offset, 0.10, 0.345], [side * 0.27 + offset, 0.055, 0.385]],
        0.006, line, leg, `Maimai_HindToe_${side}_${offset}`, 4)
    }
  }
  ellipsoid(cream, [0.20, 0.30, 0.16], [0, 0.36, 0.17], torso, 'Maimai_Bib')
  const chestPatch = ellipsoid(patchSoft, [0.14, 0.20, 0.17], [-0.12, 0.48, 0.12], torso, 'Maimai_ChestPatch')
  chestPatch.rotation.z = 0.18
  const backPatch = ellipsoid(patchSoft, [0.20, 0.26, 0.14], [0.13, 0.42, -0.20], torso, 'Maimai_BackPatch')
  backPatch.rotation.z = -0.3

  const paw = pivot('nest-cat-paw')
  for (const side of [-1, 1]) {
    const leg = side === 1 ? paw : pivot('nest-cat-resting-paw')
    forelegs.push(leg)
    leg.position.set(side * 0.12, 0.34, 0.27)
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.20, 4, 12), coat)
    upper.position.y = -0.13
    leg.add(upper)
    ellipsoid(patchSoft, [0.082, 0.055, 0.105], [0, -0.295, 0.035], leg, `Maimai_FrontPaw_${side}`)
    for (const offset of [-0.03, 0.03]) {
      tube([[offset, -0.265, 0.125], [offset, -0.315, 0.135]], 0.005,
        line, leg, `Maimai_Toe_${side}_${offset}`, 4)
    }
  }

  const tail = new THREE.Group()
  tail.name = 'nest-cat-tail'
  tail.position.set(0.24, 0.10, -0.22)
  group.add(tail)
  tube([
    [0, 0, 0], [0.20, -0.03, 0.02], [0.30, -0.045, 0.20],
    [0.28, -0.045, 0.42], [0.12, -0.04, 0.56], [-0.06, -0.03, 0.60],
  ], 0.068, coat, tail, 'Maimai_Tail', 28, 10)
  ellipsoid(patch, [0.072, 0.068, 0.10], [-0.08, -0.03, 0.60], tail, 'Maimai_TailTip')
  for (const [x, z, rotationY] of [[0.295, 0.30, 0.15], [0.20, 0.50, 0.75]] as const) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.069, 0.016, 6, 20), patchSoft)
    ring.position.set(x, -0.045, z)
    ring.rotation.y = rotationY
    tail.add(ring)
  }

  const head: CatHead = Object.assign(new THREE.Group(), { userData: { baseY: 0 } })
  head.name = 'nest-cat-head'
  head.position.set(0, 0.86, 0.03)
  group.add(head)
  ellipsoid(coat, [0.335, 0.295, 0.30], [0, 0, 0], head, 'Maimai_Head')
  for (const side of [-1, 1]) {
    ellipsoid(coat, [0.15, 0.13, 0.13], [side * 0.20, -0.13, 0.13], head, `Maimai_Cheek_${side}`)
  }
  const cap = ellipsoid(patch, [0.20, 0.16, 0.22], [-0.13, 0.17, -0.02], head, 'Maimai_Cap')
  cap.rotation.z = 0.35
  ellipsoid(cream, [0.15, 0.105, 0.10], [0, -0.145, 0.225], head, 'Maimai_Muzzle')

  const ears: CatEar[] = []
  const eyes: THREE.Group[] = []
  const expressionEyes: THREE.Group[] = []
  const lids: THREE.Mesh[] = []
  for (const side of [-1, 1]) {
    const ear: CatEar = Object.assign(
      new THREE.Mesh(earGeometry(0.24, 0.30, 0.055), side === -1 ? patch : coat),
      { userData: { baseRotationZ: side * -0.22 } },
    )
    ear.name = `Maimai_Ear_${side}`
    ear.position.set(side * 0.20, 0.20, -0.02)
    ear.rotation.z = side * -0.22
    ear.rotation.y = side * 0.18
    ear.userData.baseRotationZ = ear.rotation.z
    head.add(ear)
    ears.push(ear)
    const inner = new THREE.Mesh(earGeometry(0.135, 0.19, 0.02), pink)
    inner.position.set(0, 0.035, 0.045)
    ear.add(inner)

    const eye = new THREE.Group()
    eye.name = `nest-cat-eye-${side === -1 ? 'left' : 'right'}`
    eye.position.set(side * 0.125, 0.015, 0.272)
    eye.rotation.y = side * 0.28
    head.add(eye)
    const expressionEye = new THREE.Group()
    expressionEye.name = `nest-cat-expression-eye-${side}`
    eye.add(expressionEye)
    expressionEyes.push(expressionEye)
    eyes.push(eye)
    ellipsoid(iris, [0.052, 0.068, 0.028], [0, 0, 0], expressionEye, 'Maimai_Iris', true)
    ellipsoid(pupil, [0.034, 0.052, 0.020], [0, 0, 0.016], expressionEye, 'Maimai_Pupil', true)
    ellipsoid(glint, [0.016, 0.016, 0.008], [-0.014, 0.024, 0.034], expressionEye, 'Maimai_EyeCatchlight', true)
    ellipsoid(glint, [0.007, 0.007, 0.005], [0.016, -0.02, 0.034], expressionEye, 'Maimai_EyeCatchlightSmall', true)
    const lid = tube([[-0.052, 0, 0.034], [0, -0.012, 0.040], [0.052, 0, 0.034]],
      0.004, line, eye, `Maimai_ClosedLid_${side}`, 8, 5)
    lid.visible = false
    lids.push(lid)
    // Small asymmetric gray cheek stripes retain the warm-white muzzle.
    const stripe = ellipsoid(patchSoft, [0.075, 0.017, 0.030],
      [side * 0.235, -0.035, 0.205], head, `Maimai_CheekStripe_${side}`, true)
    stripe.rotation.y = side * 0.6
    stripe.rotation.z = side * 0.2
  }

  ellipsoid(noseMaterial, [0.034, 0.024, 0.020], [0, -0.105, 0.318], head, 'Maimai_Nose', true)
  const mouth = new THREE.Group()
  mouth.name = 'nest-cat-mouth'
  mouth.position.set(0, -0.16, 0.328)
  head.add(mouth)
  const yawn = ellipsoid(line, [0.042, 0.068, 0.012], [0, 0, 0], mouth, 'Maimai_Yawn', true)
  ellipsoid(pink, [0.025, 0.018, 0.007], [0, -0.036, 0.012], mouth, 'Maimai_Tongue', true)
  mouth.visible = false
  const smiles: THREE.Mesh[] = []
  for (const side of [-1, 1]) {
    smiles.push(tube([[0, -0.135, 0.322], [side * 0.032, -0.158, 0.318], [side * 0.062, -0.142, 0.30]],
      0.006, line, head, `Maimai_Smile_${side}`))
    const cheek = ellipsoid(blush, [0.055, 0.032, 0.018], [side * 0.215, -0.115, 0.205], head, '', true)
    cheek.rotation.y = side * 0.7
    for (let i = 0; i < 3; i++) {
      const y = -0.09 - i * 0.035
      tube([
        [side * 0.10, y, 0.27], [side * 0.24, y + 0.015 - i * 0.02, 0.24],
        [side * 0.36, y + 0.02 - i * 0.045, 0.17],
      ], 0.0035, whisker, head, `Maimai_Whisker_${side}_${i}`, 8, 5)
    }
  }

  // Bake prototype units into geometry/positions, NOT group.scale (the frame loop overwrites it).
  // Mesh scales stay at one, so child ear details and all animation pivots share room units.
  group.updateMatrixWorld(true)
  const bounds = new THREE.Box3().setFromObject(group)
  const scale = 0.7 / (bounds.max.y - bounds.min.y)
  group.traverse((object) => {
    if (object === group) return
    object.position.multiplyScalar(scale)
    if (object instanceof THREE.Mesh) object.geometry.scale(scale, scale, scale)
  })
  for (const child of group.children) child.position.y -= bounds.min.y * scale
  head.userData.baseY = head.position.y
  for (const part of [torso, ...forelegs, ...hindlegs]) {
    part.userData.basePosition = part.position.toArray()
  }

  group.traverse((object) => {
    Object.assign(object.userData, { interactive: true, kind: 'cat', dynamic: true })
    if (object instanceof THREE.Mesh) object.castShadow = object.receiveShadow = true
  })
  const expression: CatExpressionRig = {
    eyes: expressionEyes, lids, mouth, smiles, yawn,
  }
  head.userData.expression = expression
  group.updateMatrixWorld(true)
  return { group, head, tail, eyes, paw, ears, expression, rig: { torso, forelegs, hindlegs } }
}
