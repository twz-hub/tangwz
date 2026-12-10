import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { makeCanvasTexture, shadowBlobTexture } from './helpers.ts'
import {
  createCurvedBladeGeometry,
  GRASS_BLADES_PER_PATCH,
  GRASS_PATCH_COUNT,
  isGrassPointClear,
  orientBlade,
} from './garden-vegetation.ts'

export interface GardenScene {
  group: THREE.Group
  lamps: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]
  lights: THREE.PointLight[]
  lightPools: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[]
  /** 会卡住漫游者的实体物件，使用世界坐标的包围盒。 */
  obstacles: THREE.Box3[]
  /** 秋千座椅与吊链的摆动枢轴（位于横梁高度）。 */
  swingPivot: THREE.Group
  /** 鸟浴盆的水面涟漪，交互时扩散淡出。 */
  birdbathRipple: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>
  /** 停在盆沿上的小鸟；翅膀与头单独留着做动画。 */
  birds: Array<{
    group: THREE.Group
    head: THREE.Mesh
    wings: THREE.Mesh[]
  }>
}

/** Ground level stays at -1 so the cottage, paths and planting share one surface. */
export function buildGarden(): GardenScene {
  const group = new THREE.Group()
  group.name = 'nest-garden'
  const lamps: GardenScene['lamps'] = []
  const lights: THREE.PointLight[] = []
  const lightPools: GardenScene['lightPools'] = []
  const obstacles: THREE.Box3[] = []
  const addObstacle = (x: number, z: number, halfX: number, halfZ: number): void => {
    obstacles.push(new THREE.Box3(
      new THREE.Vector3(x - halfX, -1.1, z - halfZ),
      new THREE.Vector3(x + halfX, 0.25, z + halfZ),
    ))
  }
  let seed = 607
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const material = (color: number, roughness = 0.9) => new THREE.MeshStandardMaterial({ color, roughness })
  const stone = material(0xabb4ad)
  const darkMetal = material(0x3d5051, 0.55)
  const soil = material(0x615f50)
  const leafMaterial = material(0x759076)
  const terracotta = material(0xb77d6c)
  const cedar = new THREE.MeshStandardMaterial({
    map: makeCanvasTexture((ctx, w, h) => {
      ctx.fillStyle = '#bb9b78'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 50; i++) {
        const y = i * h / 50
        ctx.strokeStyle = `rgba(80,61,41,${0.04 + random() * 0.08})`
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.bezierCurveTo(w * 0.3, y + 3, w * 0.7, y - 4, w, y)
        ctx.stroke()
      }
    }, 512, 256),
    roughness: 0.86,
  })
  const add = (geometry: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent = group) => {
    const mesh = new THREE.Mesh(geometry, mat)
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  const rounded = (w: number, h: number, d: number, radius = 0.02) => new RoundedBoxGeometry(w, h, d, 2, radius)

  const grassMap = makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#82967b'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 25000; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(47,73,47,0.06)' : 'rgba(208,218,166,0.1)'
      ctx.fillRect(random() * w, random() * h, 1 + random() * 3, 1 + random() * 2)
    }
  }, 1024, 1024)
  add(new THREE.CylinderGeometry(4.2, 3.8, 0.28, 96), soil, 0, -1.22, 0)
  add(new THREE.CylinderGeometry(3.8, 3.6, 0.18, 64), material(0x647574), 0, -1.45, 0)
  add(new THREE.CylinderGeometry(4.2, 4.0, 0.1, 96),
    new THREE.MeshStandardMaterial({ map: grassMap, roughness: 1 }), 0, -1.05, 0)

  const contactTexture = shadowBlobTexture()
  const contact = (x: number, z: number, w: number, d: number, opacity: number) => {
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ map: contactTexture, transparent: true, depthWrite: false, opacity }))
    patch.rotation.x = -Math.PI / 2
    patch.position.set(x, -0.992, z)
    group.add(patch)
  }
  contact(0, -0.35, 3.7, 3.35, 0.45)
  contact(2.14, 0.45, 1.65, 1.15, 0.45)
  contact(-2.4, 0.48, 1.65, 1.65, 0.38)

  // The path opens toward the visitor, leaving clear grass between both flower borders.
  const pathStone = new THREE.MeshStandardMaterial({
    map: makeCanvasTexture((ctx, w, h) => {
      ctx.fillStyle = '#bec1b4'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 2400; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.1)' : 'rgba(64,76,71,0.07)'
        ctx.fillRect(random() * w, random() * h, 2, 2)
      }
    }, 256, 256),
    roughness: 0.98,
  })
  for (let i = 0; i < 5; i++) {
    const paver = add(rounded(0.59 + i * 0.025, 0.055, 0.29, 0.025), pathStone,
      -Math.sin(i * 0.55) * 0.19, -0.979, 1.8 + i * 0.3)
    paver.rotation.y = -Math.sin(i * 0.7) * 0.1
  }
  const patio = add(new THREE.CylinderGeometry(1, 1.015, 0.045, 64), pathStone, 2.16, -0.985, 0.34)
  patio.scale.set(0.83, 1, 1.12)
  for (const [x, z] of [[0.62, 1.85], [1.05, 1.63], [1.45, 1.33]]) {
    const paver = add(rounded(0.34, 0.04, 0.26), pathStone, x, -0.976, z)
    paver.rotation.y = -0.48
  }

  const pebbleGeometry = new THREE.IcosahedronGeometry(1, 1)
  const flowerBed = { x: -1.8, z: 1.9, radiusX: 0.95, radiusZ: 0.9 }
  // Keep the planted ellipse and its stone border out of the walking path.
  addObstacle(flowerBed.x, flowerBed.z, flowerBed.radiusX, flowerBed.radiusZ)
  const transform = new THREE.Object3D()
  const pebbles = new THREE.InstancedMesh(pebbleGeometry, stone, 140)
  pebbles.name = 'nest-border-stones'
  for (let i = 0; i < pebbles.count; i++) {
    let x: number, z: number, size: number
    if (i < 80) {
      const angle = i / 80 * Math.PI * 2
      x = 2.16 + Math.cos(angle) * 1.15
      z = 0.34 + Math.sin(angle) * 1.35
      size = 0.048 + random() * 0.016
    } else {
      const angle = (i - 80) / 60 * Math.PI * 2
      x = flowerBed.x + Math.cos(angle) * flowerBed.radiusX
      z = flowerBed.z + Math.sin(angle) * flowerBed.radiusZ
      size = 0.07 + random() * 0.022
    }
    transform.position.set(x, -0.98, z)
    transform.scale.set(size * 1.3, size * 0.65, size)
    transform.rotation.set(0, random() * 6, 0)
    transform.updateMatrix()
    pebbles.setMatrixAt(i, transform.matrix)
  }
  pebbles.castShadow = pebbles.receiveShadow = true
  pebbles.computeBoundingBox()
  group.add(pebbles)
  const bed = add(new THREE.CylinderGeometry(1, 1, 0.04, 48), soil, flowerBed.x, -0.977, flowerBed.z)
  bed.name = 'nest-flower-bed-soil'
  bed.scale.set(flowerBed.radiusX - 0.04, 1, flowerBed.radiusZ - 0.04)

  // Curved tapered blades form uneven patches around clear paths and planted objects.
  const bladeCount = GRASS_PATCH_COUNT * GRASS_BLADES_PER_PATCH
  const blades = new THREE.InstancedMesh(createCurvedBladeGeometry(), leafMaterial, bladeCount)
  blades.name = 'nest-grass-clumps'
  let grassSeed = 37411
  const grassRandom = () => {
    grassSeed = (Math.imul(grassSeed, 1664525) + 1013904223) >>> 0
    return grassSeed / 4294967296
  }
  const patches: Array<{ x: number; z: number; roots: Array<{ x: number; z: number; angle: number }> }> = []
  let candidate = 0
  let attempts = 0
  while (patches.length < GRASS_PATCH_COUNT && attempts < 10000) {
    attempts++
    const azimuth = candidate * Math.PI * (3 - Math.sqrt(5)) + (grassRandom() - 0.5) * 0.3
    candidate++
    const radius = Math.sqrt(1.25 ** 2 + grassRandom() * (3.78 ** 2 - 1.25 ** 2))
    const x = Math.cos(azimuth) * radius
    const z = Math.sin(azimuth) * radius
    if (!isGrassPointClear(x, z)) continue
    if (patches.some((patch) => Math.hypot(patch.x - x, patch.z - z) < 0.34)) continue

    const roots = Array.from({ length: GRASS_BLADES_PER_PATCH }, (_, blade) => {
      const angle = azimuth + blade * Math.PI * 2 / GRASS_BLADES_PER_PATCH + (grassRandom() - 0.5) * 0.24
      const spread = 0.025 + grassRandom() * 0.105
      return { x: x + Math.cos(angle) * spread, z: z + Math.sin(angle) * spread, angle }
    })
    if (roots.some((root) => !isGrassPointClear(root.x, root.z))) continue
    patches.push({ x, z, roots })
  }
  let bladeIndex = 0
  const grassColor = new THREE.Color()
  const grassPosition = new THREE.Vector3()
  for (const patch of patches) {
    for (const root of patch.roots) {
      grassPosition.set(root.x, -1, root.z)
      const height = 0.31 + grassRandom() * 0.28
      const width = 0.055 + grassRandom() * 0.045
      orientBlade(transform, grassPosition, root.angle, 0.2 + grassRandom() * 0.42, width, height)
      blades.setMatrixAt(bladeIndex, transform.matrix)
      grassColor.setHSL(0.25 + (grassRandom() - 0.5) * 0.07, 0.18 + grassRandom() * 0.1, 0.4 + grassRandom() * 0.14)
      blades.setColorAt(bladeIndex, grassColor)
      bladeIndex++
    }
  }
  blades.count = bladeIndex
  blades.instanceMatrix.needsUpdate = true
  if (blades.instanceColor) blades.instanceColor.needsUpdate = true
  blades.receiveShadow = true
  blades.computeBoundingBox()
  blades.computeBoundingSphere()
  group.add(blades)

  const flowers = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5), material(0xffffff), 36 * 5)
  const centers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.022, 8, 6), material(0xd9b76e), 36)
  const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.007, 0.009, 1, 5), leafMaterial, 36)
  const leaves = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), material(0x6c8972), 72)
  flowers.name = 'nest-flower-petals'
  stems.name = 'nest-flower-stems'
  const palette = [0xd9a397, 0xc5bbd4, 0xf1e7c6]
  for (let i = 0; i < 36; i++) {
    const angle = i * 2.399, radius = 0.57 * Math.sqrt((i + 0.5) / 36)
    const x = flowerBed.x + Math.cos(angle) * radius, z = flowerBed.z + Math.sin(angle) * radius
    const height = 0.18 + random() * 0.23
    transform.position.set(x, -0.96 + height / 2, z)
    transform.rotation.set(0, 0, 0)
    transform.scale.set(1, height, 1)
    transform.updateMatrix()
    stems.setMatrixAt(i, transform.matrix)
    transform.position.y = -0.96 + height
    transform.scale.set(1, 0.5, 1)
    transform.updateMatrix()
    centers.setMatrixAt(i, transform.matrix)
    for (let p = 0; p < 5; p++) {
      const a = p / 5 * Math.PI * 2 + i
      transform.position.set(x + Math.cos(a) * 0.035, -0.96 + height, z + Math.sin(a) * 0.035)
      transform.rotation.set(0, -a, 0.13)
      transform.scale.set(0.04, 0.012, 0.022)
      transform.updateMatrix()
      flowers.setMatrixAt(i * 5 + p, transform.matrix)
      flowers.setColorAt(i * 5 + p, new THREE.Color(palette[i % palette.length]))
    }
    for (const side of [0, 1]) {
      transform.position.set(x + (side ? 0.025 : -0.025), -0.96 + height * (side ? 0.6 : 0.35), z)
      transform.rotation.set(0.2, i, side ? 0.6 : -0.6)
      transform.scale.set(0.055, 0.012, 0.024)
      transform.updateMatrix()
      leaves.setMatrixAt(i * 2 + side, transform.matrix)
    }
  }
  for (const mesh of [flowers, centers, stems, leaves]) {
    mesh.castShadow = mesh.receiveShadow = true
    mesh.computeBoundingBox()
    group.add(mesh)
  }

  const bench = new THREE.Group()
  bench.name = 'nest-garden-bench'
  bench.userData = { interactive: true, kind: 'bench' }
  bench.position.set(2.12, -0.96, 0.1)
  bench.rotation.y = -0.65
  group.add(bench)
  for (const x of [-0.46, 0.46]) {
    for (const z of [-0.18, 0.18]) add(rounded(0.045, 0.4, 0.045, 0.008), darkMetal, x, 0.2, z, bench)
    add(rounded(0.05, 0.31, 0.05, 0.008), darkMetal, x, 0.52, -0.19, bench)
    add(rounded(0.05, 0.04, 0.5, 0.01), darkMetal, x, 0.35, 0, bench)
    add(rounded(0.07, 0.045, 0.48, 0.01), cedar, x * 1.1, 0.57, 0, bench)
    add(rounded(0.035, 0.2, 0.035, 0.006), darkMetal, x * 1.1, 0.46, 0.18, bench)
  }
  for (let i = 0; i < 4; i++) add(rounded(1.14, 0.045, 0.09, 0.012), cedar, 0, 0.39, -0.16 + i * 0.105, bench)
  for (let i = 0; i < 3; i++) {
    const slat = add(rounded(1.14, 0.075, 0.04, 0.012), cedar, 0, 0.49 + i * 0.09, -0.21 - i * 0.02, bench)
    slat.rotation.x = -0.15
  }
  // 交互标记必须落到每个子 mesh 上：batch-static 只认 mesh 自身的 userData，
  // 只标 Group 的话子件会被并进无交互批、原 mesh 又被移出场景，拾取沿父链就再也找不到 kind（门的标记就是逐 mesh 写的）
  bench.traverse((object) => {
    if (object instanceof THREE.Mesh) object.userData = { interactive: true, kind: 'bench' }
  })

  // A low, broken fence frames the back edge without hiding the cottage.
  const fence = material(0xd3d5c6)
  for (const [x, z, turn, width] of [[0, -2.47, 0, 2.9], [2.68, -1.1, Math.PI / 2, 1.2]]) {
    const section = new THREE.Group()
    section.position.set(x, -1, z)
    section.rotation.y = turn
    group.add(section)
    for (const y of [0.18, 0.4]) add(rounded(width + 0.05, 0.045, 0.045, 0.008), fence, 0, y, 0, section)
    const count = Math.floor(width / 0.21)
    for (let i = 0; i <= count; i++) {
      const x = -width / 2 + i * width / count
      add(rounded(0.075, 0.52, 0.06, 0.012), fence, x, 0.26, 0.025, section)
    }
    if (turn === 0) addObstacle(x, z, width / 2 + 0.06, 0.1)
    else addObstacle(x, z, 0.1, width / 2 + 0.06)
  }

  const pot = add(new THREE.CylinderGeometry(0.18, 0.13, 0.27, 24), terracotta, 2.62, -0.84, 1.28)
  addObstacle(2.62, 1.28, 0.22, 0.22)
  const rim = add(new THREE.TorusGeometry(0.177, 0.018, 8, 32), terracotta, pot.position.x, -0.7, pot.position.z)
  rim.rotation.x = Math.PI / 2
  add(new THREE.CylinderGeometry(0.16, 0.16, 0.018, 24), soil, pot.position.x, -0.704, pot.position.z)
  for (let i = 0; i < 9; i++) {
    const leaf = add(new THREE.SphereGeometry(1, 10, 7), leafMaterial,
      pot.position.x + Math.sin(i * 2.4) * 0.08, -0.58 + (i % 3) * 0.035, pot.position.z + Math.cos(i * 2.4) * 0.08)
    leaf.scale.set(0.045, 0.19, 0.032)
    leaf.rotation.set(Math.cos(i * 2.4) * 0.55, 0, -Math.sin(i * 2.4) * 0.55)
  }

  const poolMap = makeCanvasTexture((ctx, w, h) => {
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2)
    gradient.addColorStop(0, 'rgba(255,220,149,0.5)')
    gradient.addColorStop(0.4, 'rgba(255,211,132,0.14)')
    gradient.addColorStop(1, 'rgba(255,211,132,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, w, h)
  }, 128, 128)
  for (const [x, z] of [[-0.67, 2.62], [0.75, 1.65], [2.56, -0.82]]) {
    const lantern = new THREE.Group()
    lantern.name = 'nest-path-lantern'
    lantern.position.set(x, -1, z)
    lantern.userData = { interactive: true, kind: 'gardenLight' }
    group.add(lantern)
    addObstacle(x, z, 0.16, 0.16)
    add(new THREE.CylinderGeometry(0.085, 0.105, 0.04, 16), darkMetal, 0, 0.02, 0, lantern)
    add(new THREE.CylinderGeometry(0.025, 0.034, 0.26, 12), darkMetal, 0, 0.15, 0, lantern)
    add(new THREE.CylinderGeometry(0.11, 0.11, 0.025, 16), darkMetal, 0, 0.29, 0, lantern)
    add(new THREE.ConeGeometry(0.14, 0.065, 4), darkMetal, 0, 0.51, 0, lantern).rotation.y = Math.PI / 4
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.17, 16),
      new THREE.MeshStandardMaterial({ color: 0xf2dfac, emissive: 0xffc47b, emissiveIntensity: 0.9, roughness: 0.5 }))
    glow.name = 'nest-lantern-glass'
    glow.position.y = 0.39
    glow.userData = { interactive: true, kind: 'gardenLight', dynamic: true }
    lantern.add(glow)
    lamps.push(glow)
    for (const dx of [-0.075, 0.075]) for (const dz of [-0.075, 0.075]) {
      add(rounded(0.012, 0.18, 0.012, 0.003), darkMetal, dx, 0.39, dz, lantern)
    }
    lantern.traverse((object) => { object.userData = { ...object.userData, interactive: true, kind: 'gardenLight' } })
    const light = new THREE.PointLight(0xffd09b, 0.4, 1.3, 2)
    light.position.set(x, -0.6, z)
    group.add(light)
    lights.push(light)
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({
      map: poolMap, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending,
    }))
    pool.rotation.x = -Math.PI / 2
    pool.position.set(x, -0.963, z)
    pool.raycast = () => {}
    group.add(pool)
    lightPools.push(pool)
  }

  // 秋千
  const swing = new THREE.Group()
  swing.name = 'nest-swing'
  swing.position.set(2.3, -1.0, 2.15)
  swing.userData = { interactive: true, kind: 'swing' }
  group.add(swing)

  const swingFrame = new THREE.Group()
  const frameMat = material(0x8b7355, 0.7)
  const post1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.2, 12), frameMat)
  post1.position.set(-0.7, 1.1, 0)
  const post2 = post1.clone()
  post2.position.set(0.7, 1.1, 0)
  const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.5, 12), frameMat)
  crossbar.rotation.z = Math.PI / 2
  crossbar.position.y = 2.2
  swingFrame.add(post1, post2, crossbar)
  swing.add(swingFrame)

  // 座椅和吊链挂在横梁上的枢轴里，点击时整体绕横梁摆动。
  const swingPivot = new THREE.Group()
  swingPivot.name = 'nest-swing-pivot'
  swingPivot.position.y = 2.2
  swingPivot.userData = { interactive: true, kind: 'swing', dynamic: true }
  swing.add(swingPivot)

  const seat = new THREE.Mesh(rounded(0.5, 0.04, 0.35, 0.015), cedar)
  seat.position.y = -1.6
  seat.userData = { interactive: true, kind: 'swing', dynamic: true }
  swingPivot.add(seat)

  const seatHitArea = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 0.48, 1.05),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, colorWrite: false, depthWrite: false }),
  )
  seatHitArea.name = 'nest-swing-seat-hit-area'
  seatHitArea.position.set(0, -1.52, 0)
  seatHitArea.userData = { interactive: true, kind: 'swing', dynamic: true, hitTestOnly: true }
  seatHitArea.castShadow = false
  seatHitArea.receiveShadow = false
  swingPivot.add(seatHitArea)

  const chainMat = material(0x505050, 0.3)
  for (const x of [-0.18, 0.18]) {
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.6, 8), chainMat)
    chain.position.set(x, -0.8, 0)
    chain.userData = { interactive: true, kind: 'swing' }
    swingPivot.add(chain)
  }

  swing.traverse((obj) => {
    if (obj instanceof THREE.Mesh && !obj.userData.hitTestOnly) obj.castShadow = obj.receiveShadow = true
  })

  // 鸟浴盆：石柱托起浅水盆，盆沿停两只小鸟。放在院子右前方，
  // 从庭院默认视角一眼就能看见，也是"更温馨"的那类小物件。
  const birdbath = new THREE.Group()
  birdbath.name = 'nest-birdbath'
  birdbath.position.set(0.98, -1, 2.62)
  birdbath.userData = { interactive: true, kind: 'birdbath' }
  group.add(birdbath)
  addObstacle(birdbath.position.x, birdbath.position.z, 0.34, 0.34)

  const bathBase = add(new THREE.CylinderGeometry(0.17, 0.21, 0.075, 20), stone, 0, 0.038, 0, birdbath)
  bathBase.name = 'nest-birdbath-foot'
  add(new THREE.CylinderGeometry(0.115, 0.155, 0.05, 20), stone, 0, 0.098, 0, birdbath)
  add(new THREE.CylinderGeometry(0.055, 0.078, 0.42, 16), stone, 0, 0.32, 0, birdbath)
  add(new THREE.CylinderGeometry(0.088, 0.088, 0.032, 16), stone, 0, 0.545, 0, birdbath)
  const basinProfile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.1, 0.012),
    new THREE.Vector2(0.22, 0.05),
    new THREE.Vector2(0.29, 0.1),
    new THREE.Vector2(0.305, 0.13),
    new THREE.Vector2(0.283, 0.136),
    new THREE.Vector2(0.268, 0.108),
    new THREE.Vector2(0.2, 0.062),
    new THREE.Vector2(0.09, 0.03),
    new THREE.Vector2(0, 0.026),
  ]
  const basin = new THREE.Mesh(new THREE.LatheGeometry(basinProfile, 32), stone)
  basin.position.y = 0.55
  basin.castShadow = basin.receiveShadow = true
  birdbath.add(basin)
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(0.245, 32),
    new THREE.MeshStandardMaterial({
      color: 0x9dc3c6, roughness: 0.12, metalness: 0.16, transparent: true, opacity: 0.86,
    }),
  )
  water.rotation.x = -Math.PI / 2
  water.position.y = 0.628
  water.userData = { interactive: true, kind: 'birdbath' }
  birdbath.add(water)

  // 涟漪：一圈细环，交互时从水面中心扩出去并淡掉。
  const birdbathRipple = new THREE.Mesh(
    new THREE.RingGeometry(0.2, 0.245, 40),
    new THREE.MeshBasicMaterial({
      color: 0xdfeef0, transparent: true, opacity: 0, depthWrite: false,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }),
  )
  birdbathRipple.rotation.x = -Math.PI / 2
  birdbathRipple.position.y = 0.634
  birdbathRipple.renderOrder = 2
  birdbathRipple.visible = false
  birdbathRipple.raycast = () => {}
  birdbath.add(birdbathRipple)

  // 小鸟：身体 + 头 + 喙 + 尾羽 + 两片翅膀。翅膀挂在肩点，
  // 交互时绕 z 轴扑棱；不交互时回到收拢角度。
  const feather = material(0x8b6f63, 0.86)
  const featherLight = material(0xd6c6ae, 0.9)
  const beakMat = material(0xc79a5a, 0.6)
  const birds: GardenScene['birds'] = []
  for (const [angle, color] of [[2.5, feather], [0.5, featherLight]] as const) {
    const bird = new THREE.Group()
    // 停在盆沿上：盆沿顶面在 y=0.682（半径 0.27 左右），小鸟站在上面而不是泡在水里
    bird.position.set(Math.cos(angle) * 0.275, 0.682, Math.sin(angle) * 0.275)
    bird.rotation.y = -angle + Math.PI / 2
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), color)
    body.scale.set(1, 0.86, 1.3)
    body.position.y = 0.052
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), color)
    head.position.set(0, 0.104, 0.048)
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.038, 8), beakMat)
    beak.position.set(0, 0.098, 0.086)
    beak.rotation.x = Math.PI / 2
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.07, 6), color)
    tail.position.set(0, 0.048, -0.078)
    tail.rotation.x = -1.9
    tail.scale.set(1, 1, 0.35)
    const wings: THREE.Mesh[] = []
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), color)
      wing.scale.set(0.34, 0.72, 1.05)
      wing.position.set(side * 0.042, 0.055, 0.004)
      wing.rotation.z = side * 0.18
      wing.userData.restZ = side * 0.18
      wing.userData.side = side
      wings.push(wing)
      bird.add(wing)
    }
    bird.add(body, head, beak, tail)
    bird.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true
        obj.userData = { ...obj.userData, interactive: true, kind: 'birdbath' }
      }
    })
    bird.userData = { dynamic: true, restY: bird.position.y }
    birdbath.add(bird)
    birds.push({ group: bird, head, wings })
  }
  birdbath.traverse((obj) => {
    if (obj instanceof THREE.Mesh) obj.userData = { ...obj.userData, interactive: true, kind: 'birdbath' }
  })
  // 水面与涟漪每帧都要改，必须留在静态批之外；盆身可以并批。
  water.userData.dynamic = true
  birdbathRipple.userData.dynamic = true

  return { group, lamps, lights, lightPools, obstacles, swingPivot, birdbathRipple, birds }
}
