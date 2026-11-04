import * as THREE from 'three'

function fur(color: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.94 })
}

export function buildCat(): {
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

  // Soft grey-cream tabby base coat (instead of orange)
  const coat = fur(0xb8b4aa)
  const darkCoat = fur(0x8b8680)
  darkCoat.side = THREE.DoubleSide

  // Lighter cream patches for face, chest, belly, paws
  const white = fur(0xf5f2ed)

  const pink = fur(0xd9a89d)
  const dark = fur(0x4a4540)
  const iris = fur(0x7a8870)

  const eyes: THREE.Group[] = []
  const ears: THREE.Mesh[] = []
  const paw = new THREE.Group()

  const sphere = new THREE.SphereGeometry(1, 28, 20)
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

  const stripe = (
    center: [number, number, number],
    radii: [number, number, number],
    from: [number, number],
    to: [number, number],
    width: number,
    parent: THREE.Object3D = group,
  ): void => {
    const positions: number[] = []
    const indices: number[] = []
    const da = to[0] - from[0]
    const db = to[1] - from[1]
    const length = Math.hypot(da, db)
    for (let i = 0; i <= 16; i++) {
      const p = i / 16
      const taper = 0.18 + Math.sin(p * Math.PI) * 0.82
      for (const side of [-1, 1]) {
        const a = from[0] + da * p - side * db / length * width * taper
        const b = from[1] + db * p + side * da / length * width * taper
        positions.push(
          center[0] + (radii[0] + 0.001) * Math.cos(b) * Math.sin(a),
          center[1] + (radii[1] + 0.001) * Math.sin(b),
          center[2] + (radii[2] + 0.001) * Math.cos(b) * Math.cos(a),
        )
      }
      if (i < 16) indices.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    parent.add(new THREE.Mesh(geometry, darkCoat))
  }

  // Body - orange with white chest/belly
  ellipsoid(coat, [0.18, 0.27, 0.17], [0, 0.30, -0.025])
  ellipsoid(white, [0.105, 0.195, 0.055], [0, 0.32, 0.13])

  for (const side of [-1, 1]) {
    ellipsoid(coat, [0.12, 0.17, 0.14], [side * 0.14, 0.18, -0.07])
    ellipsoid(white, [0.073, 0.05, 0.115], [side * 0.17, 0.05, 0.08])

    const frontLeg = side === 1 ? paw : new THREE.Group()
    frontLeg.name = side === 1 ? 'nest-cat-paw' : 'nest-cat-resting-paw'
    frontLeg.position.set(side * 0.073, 0.365, 0.14)
    group.add(frontLeg)

    ellipsoid(coat, [0.052, 0.18, 0.058], [0, -0.16, 0], frontLeg)
    ellipsoid(white, [0.064, 0.043, 0.09], [0, -0.32, 0.052], frontLeg)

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
  head.geometry.scale(1, 0.91, 0.89)
  head.position.set(0, 0.565, 0.065)
  head.rotation.y = -0.3
  head.userData.baseY = head.position.y
  group.add(head)

  const earShape = new THREE.Shape()
  earShape.moveTo(-0.071, 0)
  earShape.quadraticCurveTo(-0.058, 0.075, -0.015, 0.135)
  earShape.quadraticCurveTo(0.012, 0.15, 0.072, 0.015)
  earShape.closePath()
  const earGeometry = new THREE.ExtrudeGeometry(earShape, {
    depth: 0.052, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.009, bevelSegments: 3,
  })

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeometry, coat)
    ear.position.set(side * 0.117, 0.101, -0.018)
    ear.rotation.z = side * -0.22
    ear.userData.baseRotationZ = ear.rotation.z
    ears.push(ear)
    head.add(ear)

    const inside = new THREE.Mesh(earGeometry, pink)
    inside.scale.set(0.58, 0.66, 0.12)
    inside.position.set(0, 0.023, 0.06)
    ear.add(inside)

    // White cheek patches
    ellipsoid(white, [0.048, 0.034, 0.03], [side * 0.037, -0.049, 0.157], head)

    const eye = new THREE.Group()
    eye.name = `nest-cat-eye-${side === -1 ? 'left' : 'right'}`
    eye.position.set(side * 0.079, 0.018, 0.15)
    eye.rotation.z = side * 0.12
    head.add(eye)
    eyes.push(eye)

    ellipsoid(dark, [0.036, 0.028, 0.006], [0, 0, 0], eye)
    ellipsoid(iris, [0.027, 0.022, 0.004], [0, 0, 0.007], eye)
    ellipsoid(dark, [0.007, 0.019, 0.003], [0, 0.001, 0.011], eye)
    ellipsoid(white, [0.005, 0.005, 0.003], [-0.007, 0.01, 0.014], eye)

    // Whiskers
    for (let i = 0; i < 3; i++) {
      const y = -0.04 - i * 0.018
      curve([
        [side * 0.062, y, 0.178],
        [side * 0.16, y + (1 - i) * 0.015, 0.18],
        [side * 0.26, y + (1 - i) * 0.033, 0.16],
      ], 0.002, darkCoat, head)
    }

    // Head stripes
    for (let i = 0; i < 2; i++) {
      const latitude = -0.06 - i * 0.22
      stripe([0, 0, 0], [0.185, 0.16835, 0.16465],
        [side * 0.83, latitude], [side * 1.48, latitude - 0.1], 0.035, head)
    }

    // Body stripes
    for (let i = 0; i < 3; i++) {
      const latitude = -0.24 + i * 0.29
      stripe([0, 0.3, -0.025], [0.18, 0.27, 0.17],
        [side * 0.85, latitude], [side * 2.25, latitude - 0.1], 0.033)
    }
  }

  // M-shaped forehead stripes
  for (const angle of [-0.32, 0, 0.32]) {
    stripe([0, 0, 0], [0.185, 0.16835, 0.16465],
      [angle, 0.4], [angle * 0.8, 1.04], 0.04, head)
  }

  // White chin/muzzle area
  ellipsoid(white, [0.032, 0.028, 0.024], [0, -0.065, 0.175], head)

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.021, 0.027, 3), pink)
  nose.rotation.z = Math.PI
  nose.rotation.x = Math.PI / 2
  nose.position.set(0, -0.039, 0.19)
  head.add(nose)

  curve([[0, -0.05, 0.19], [0, -0.07, 0.188], [-0.024, -0.082, 0.181]], 0.0022, dark, head)
  curve([[0, -0.07, 0.188], [0.024, -0.082, 0.181]], 0.0022, dark, head)

  // Orange tail with white tip
  const tail = curve([
    [0, 0, 0], [0.14, -0.035, -0.045], [0.26, -0.09, 0.04],
    [0.28, -0.12, 0.21], [0.18, -0.12, 0.33], [0.04, -0.1, 0.34],
  ], 0.039, coat)
  tail.name = 'nest-cat-tail'
  tail.position.set(0.1, 0.165, -0.11)

  ellipsoid(white, [0.043, 0.041, 0.043], [0.04, -0.1, 0.34], tail)

  group.traverse((object) => {
    object.userData = { ...object.userData, interactive: true, kind: 'cat', dynamic: true }
    if (!(object instanceof THREE.Mesh)) return
    object.castShadow = object.receiveShadow = true
  })

  return { group, head, tail, eyes, paw, ears }
}
