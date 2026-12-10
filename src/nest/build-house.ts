import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { box, makeCanvasTexture, moonPatchTexture, smokeTexture } from './helpers.ts'
import { buildGarden } from './build-garden.ts'
import { createGardenShrubs, createGardenTree, GARDEN_SHRUBS } from './garden-vegetation.ts'

export interface HouseScene {
  group: THREE.Group
  smoke: THREE.Sprite[]
  fireflies: THREE.Sprite[]
  garden: ReturnType<typeof buildGarden>
  chime: THREE.Group
  chimeTubes: THREE.Group[]
  chimeCap: THREE.Mesh
  porchLantern: THREE.Group
  treeCrowns: THREE.Mesh[]
}

/** A grounded cottage and garden, sized as a single floating miniature. */
export function buildHouse(): HouseScene {
  const g = new THREE.Group()
  const trim = new THREE.MeshStandardMaterial({ color: 0xe9e8db, roughness: 0.86 })
  const stone = new THREE.MeshStandardMaterial({ color: 0x9baca6, roughness: 0.96 })
  // 屋面贴图只负责瓦片的轻微色差；真正的瓦垄由下面的几何体给出。
  // 远看时贴图会被 mipmap 抹平，靠几何才有立体感。
  const shingle = makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#a45e55'
    ctx.fillRect(0, 0, w, h)
    const courses = 9          // 沿坡向的瓦垄数
    const perCourse = 12       // 每垄沿屋脊的瓦片数
    const courseW = w / courses
    const tileH = h / perCourse
    for (let c = 0; c < courses; c++) {
      const x = c * courseW
      const offset = (c % 2) * 0.5
      for (let t = 0; t < perCourse; t++) {
        const y = ((t + offset) / perCourse) * h
        // 瓦片之间留出明显的深缝
        ctx.fillStyle = 'rgba(58,22,18,0.55)'
        ctx.fillRect(x + courseW - 3, 0, 3, h)
        ctx.fillStyle = `rgba(0,0,0,${0.1 + ((c * 7 + t) % 4) * 0.05})`
        ctx.fillRect(x, y, courseW - 3, tileH)
        // 瓦头下缘的暗影
        ctx.fillStyle = 'rgba(52,18,15,0.62)'
        ctx.fillRect(x, y + tileH - 3, courseW - 3, 3)
        // 瓦头上缘的高光
        ctx.fillStyle = 'rgba(255,224,200,0.26)'
        ctx.fillRect(x, y, courseW - 3, 3)
      }
    }
  }, 1024, 1024)
  const roofMat = new THREE.MeshStandardMaterial({ map: shingle, color: 0xffffff, roughness: 0.88 })
  const roofSeam = new THREE.MeshStandardMaterial({ color: 0x855047, roughness: 0.92 })
  const timber = new THREE.MeshStandardMaterial({ color: 0x7c7461, roughness: 0.88 })
  const greenery = new THREE.MeshStandardMaterial({ color: 0x557b62, roughness: 0.94 })

  const block = (w: number, h: number, d: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    return mesh
  }

  const garden = buildGarden()
  g.add(garden.group)

  const foundation = new THREE.Mesh(new RoundedBoxGeometry(2.92, 0.24, 2.66, 2, 0.04), stone)
  foundation.position.set(0, -0.88, -0.35)
  foundation.receiveShadow = true
  foundation.castShadow = true
  g.add(foundation)

  const siding = makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#819d90'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 12; i++) {
      const y = i * h / 12
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.015)'
      ctx.fillRect(0, y, w, h / 12)
      ctx.fillStyle = 'rgba(39,66,57,0.22)'
      ctx.fillRect(0, y, w, 2)
      ctx.fillStyle = 'rgba(240,248,239,0.14)'
      ctx.fillRect(0, y + 2, w, 1)
    }
  }, 512, 512)
  const wall = new THREE.MeshStandardMaterial({ map: siding, roughness: 0.93 })
  const body = block(2.76, 2.05, 2.5, wall)
  body.position.set(0, 0.225, -0.35)
  g.add(body)

  const gableShape = new THREE.Shape()
  gableShape.moveTo(-1.38, 1.25)
  gableShape.lineTo(1.38, 1.25)
  gableShape.lineTo(0, 2.1)
  gableShape.closePath()
  const ventOpening = new THREE.Path()
  ventOpening.moveTo(-0.15, 1.56)
  ventOpening.lineTo(-0.15, 1.88)
  ventOpening.lineTo(0.15, 1.88)
  ventOpening.lineTo(0.15, 1.56)
  ventOpening.closePath()
  gableShape.holes.push(ventOpening)
  // 山墙用 ShapeGeometry 贴在墙面前方，这样能直接复用壁板贴图；
  // 挤出体的侧壁 UV 不适合贴壁板，远看会是一块纯色。
  const gable = new THREE.Mesh(
    new THREE.ShapeGeometry(gableShape),
    new THREE.MeshStandardMaterial({ map: siding, color: 0xffffff, roughness: 0.93 }),
  )
  gable.name = 'nest-gable-front'
  gable.position.z = 0.9
  gable.castShadow = false
  gable.receiveShadow = true
  g.add(gable)
  // 山墙侧面（从侧面看时是一堵墙），前缘后退 1cm 以免与贴图正面闪烁
  const gableSide = new THREE.Mesh(
    new THREE.ExtrudeGeometry(gableShape, { depth: 2.49, bevelEnabled: false }),
    new THREE.MeshStandardMaterial({ color: 0x819d90, roughness: 0.93 }),
  )
  gableSide.name = 'nest-gable-shell'
  gableSide.position.z = -1.6
  gableSide.castShadow = true
  g.add(gableSide)

  for (const x of [-1.4, 1.4]) {
    const corner = block(0.08, 2.07, 0.07, trim)
    corner.position.set(x, 0.225, 0.93)
    g.add(corner)
  }
  const sill = block(2.88, 0.08, 0.08, trim)
  sill.position.set(0, -0.73, 0.93)
  g.add(sill)

  // --- 檐口：墙顶一条压边 + 两侧墙头的收边 ---
  // 之前墙面直接撞到屋面和山墙，交接处是一道硬缝；加一圈檐板后
  // 屋顶有了"落在墙上"的承托感，方盒子也看得出上下收头。
  const frieze = block(2.92, 0.075, 0.11, trim)
  frieze.position.set(0, 1.232, 0.918)
  g.add(frieze)
  // 檐板下的小托块：纯平的一条板远看像贴纸，托块能给出厚度
  for (const x of [-1.06, -0.55, 0.55, 1.06]) {
    const corbel = block(0.06, 0.075, 0.09, trim)
    corbel.position.set(x, 1.176, 0.94)
    g.add(corbel)
  }
  for (const side of [-1, 1]) {
    const cornice = block(0.085, 0.07, 2.52, trim)
    cornice.position.set(side * 1.405, 1.19, -0.35)
    g.add(cornice)
  }

  const roofAngle = Math.atan2(1.02, 1.65)
  const roofLength = Math.hypot(1.65, 1.02)
  for (const side of [-1, 1]) {
    const plane = block(roofLength + 0.1, 0.1, 2.94, roofMat)
    plane.position.set(side * 0.825, 1.61, -0.35)
    plane.rotation.z = -side * roofAngle
    g.add(plane)
    // 立体瓦垄：沿坡向排一列列小瓦条。贴图远看会被 mipmap 抹平，
    // 这些几何在任何距离都能给出屋面的立体感。
    // 数量控制在每侧 6 垄 × 9 片：再多也看不出来，却会让几何量和阴影 pass 翻倍。
    const tileCourses = 6
    const tilesPerCourse = 9
    for (let c = 1; c < tileCourses; c++) {
      const fraction = c / tileCourses
      const along = 1.65 * fraction
      for (let t = 0; t < tilesPerCourse; t++) {
        const z = -1.82 + (t + (c % 2) * 0.5) * (2.94 / tilesPerCourse)
        if (z > 1.12 || z < -1.82) continue
        const shingleTile = block(0.17, 0.035, 0.24, roofSeam)
        // 屋面沿坡向下降，瓦条跟着下降；再沿法线抬起 0.05 让它压在屋面上
        const rise = 0.052
        shingleTile.position.set(
          side * (along + rise * Math.sin(roofAngle) * -side),
          2.18 - 1.02 * fraction + rise * Math.cos(roofAngle),
          z,
        )
        shingleTile.rotation.z = -side * roofAngle
        g.add(shingleTile)
      }
    }
    for (let i = 1; i < 5; i++) {
      const fraction = i / 5
      const seam = block(0.018, 0.018, 2.96, roofSeam)
      seam.position.set(side * 1.65 * fraction, 2.18 - 1.02 * fraction, -0.35)
      seam.rotation.z = -side * roofAngle
      g.add(seam)
    }
    const fascia = block(roofLength + 0.14, 0.1, 0.075, trim)
    fascia.position.set(side * 0.825, 1.59, 1.14)
    fascia.rotation.z = -side * roofAngle
    g.add(fascia)
    const eave = block(0.09, 0.11, 2.96, trim)
    eave.position.set(side * 1.66, 1.08, -0.35)
    g.add(eave)
  }
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 3.02, 10), roofMat)
  ridge.rotation.x = Math.PI / 2
  ridge.position.set(0, 2.16, -0.35)
  g.add(ridge)
  // 屋脊两端的封头，正脊因此有始有终
  for (const z of [-1.84, 1.14]) {
    const ridgeCap = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 8), roofSeam)
    ridgeCap.position.set(0, 2.16, z)
    ridgeCap.castShadow = true
    g.add(ridgeCap)
  }

  const windowMat = new THREE.MeshStandardMaterial({
    color: 0xffe9bd,
    emissive: 0xffc68a,
    emissiveIntensity: 0.6,
    roughness: 0.4,
  })
  const framedWindow = (x: number, y: number, z: number, rotation = 0, w = 0.57, h = 0.68) => {
    const frame = new THREE.Group()
    const recess = block(w + 0.15, h + 0.15, 0.055, timber)
    const glass = block(w, h, 0.035, windowMat)
    glass.position.z = 0.035
    frame.add(recess, glass)
    for (const side of [-1, 1]) {
      const jamb = block(0.055, h + 0.16, 0.1, trim)
      jamb.position.set(side * (w / 2 + 0.025), 0, 0.05)
      const rail = block(w + 0.15, 0.055, 0.1, trim)
      rail.position.set(0, side * (h / 2 + 0.025), 0.05)
      frame.add(jamb, rail)
    }
    const mullion = block(0.032, h, 0.045, trim)
    mullion.position.z = 0.072
    const crossbar = block(w, 0.032, 0.045, trim)
    crossbar.position.z = 0.072
    const ledge = block(w + 0.23, 0.07, 0.22, trim)
    ledge.position.set(0, -h / 2 - 0.09, 0.075)
    frame.add(mullion, crossbar, ledge)
    // 窗楣：窗框上方一块小挑檐 + 两端托块，窗子像被"压"进墙里而不是贴上去
    // 宽度受限：前窗 x=±0.92，挑檐过半墙宽（±1.38）就会和墙角线打架
    const crown = block(w + 0.26, 0.06, 0.155, trim)
    crown.position.set(0, h / 2 + 0.115, 0.07)
    const crownCap = block(w + 0.32, 0.028, 0.19, trim)
    crownCap.position.set(0, h / 2 + 0.158, 0.078)
    frame.add(crown, crownCap)
    for (const side of [-1, 1]) {
      const corbel = block(0.035, 0.075, 0.1, trim)
      corbel.position.set(side * (w / 2 + 0.1), h / 2 + 0.045, 0.06)
      frame.add(corbel)
    }
    frame.position.set(x, y, z)
    frame.rotation.y = rotation
    g.add(frame)
  }
  framedWindow(-0.92, 0.42, 0.935)
  framedWindow(0.92, 0.42, 0.935)
  framedWindow(1.415, 0.4, -0.5, Math.PI / 2, 0.72, 0.8)

  const door = block(0.61, 1.48, 0.075, timber)
  door.position.set(0, -0.02, 0.95)
  g.add(door)
  for (const x of [-0.35, 0.35]) {
    const jamb = block(0.07, 1.57, 0.115, trim)
    jamb.position.set(x, -0.015, 0.97)
    g.add(jamb)
  }
  const lintel = block(0.77, 0.075, 0.115, trim)
  lintel.position.set(0, 0.77, 0.97)
  const doorGlass = block(0.38, 0.48, 0.02, windowMat)
  doorGlass.position.set(0, 0.39, 0.995)
  const doorPanel = block(0.41, 0.43, 0.025, trim)
  doorPanel.position.set(0, -0.38, 0.995)
  const knob = new THREE.Mesh(
    new THREE.SphereGeometry(0.033, 12, 8),
    new THREE.MeshStandardMaterial({ color: 0xc7b884, roughness: 0.38, metalness: 0.55 }),
  )
  knob.position.set(0.22, -0.08, 1.02)
  g.add(lintel, doorGlass, doorPanel, knob)
  for (const mesh of [door, doorGlass, doorPanel, knob]) {
    mesh.userData = { interactive: true, kind: 'door' }
  }

  const porchWidth = 1.34
  const porchHeight = 0.15
  const porchDepth = 0.55
  const porch = new THREE.Mesh(new RoundedBoxGeometry(porchWidth, porchHeight, porchDepth, 2, 0.025), stone)
  porch.name = 'nest-porch-platform'
  porch.position.set(0, -0.855, 1.17)
  const porchTopY = porch.position.y + porchHeight / 2
  const porchFrontZ = porch.position.z + porchDepth / 2
  porch.castShadow = porch.receiveShadow = true
  const step = new THREE.Mesh(new RoundedBoxGeometry(1.27, 0.09, 0.35, 2, 0.02), stone)
  step.position.set(0, -0.955, 1.51)
  step.receiveShadow = true
  g.add(porch, step)
  // 踏步前沿的浅色压边，让台阶和门廊台面区分开
  const stepNosing = block(1.3, 0.022, 0.05, trim)
  stepNosing.position.set(0, -0.902, 1.675)
  g.add(stepNosing)
  // 台阶落地前的一块石板：从院子里看，台阶有了"最后一级"
  const doorstone = new THREE.Mesh(new RoundedBoxGeometry(1.14, 0.035, 0.34, 2, 0.012), stone)
  doorstone.position.set(0, -1.032, 1.81)
  doorstone.castShadow = doorstone.receiveShadow = true
  g.add(doorstone)

  // --- 门廊雨棚：两根立柱撑起一个小坡屋顶，门口因此有了体积与阴影 ---
  const porchRoofMat = new THREE.MeshStandardMaterial({ color: 0x9a564e, roughness: 0.9 })
  const awning = new THREE.Group()
  awning.name = 'nest-porch-awning'
  awning.position.set(0, 0.86, 0.9)
  // Keep the deck, drip edge and posts on one shared front line so the columns
  // visibly support the canopy instead of stopping short of it.
  const awningSlope = Math.atan2(0.11, 0.66)
  const awningLength = Math.hypot(0.66, 0.11)
  const awningWidth = 1.34
  const awningFront = 0.91
  const awningDeckCenterY = -0.055
  const awningDeckThickness = 0.07
  const awningDeckCenterZ = awningFront - awningLength / 2
  const postBaseDepth = 0.135
  const awningPostZ = porchFrontZ - postBaseDepth / 2 - awning.position.z
  const postCapitalHeight = 0.028
  const awningDeck = block(awningWidth, awningDeckThickness, awningLength, porchRoofMat)
  awningDeck.name = 'nest-porch-awning-deck'
  awningDeck.position.set(0, awningDeckCenterY, awningDeckCenterZ)
  awningDeck.rotation.x = awningSlope
  awning.add(awningDeck)
  const awningFascia = block(awningWidth + 0.08, 0.09, 0.075, trim)
  awningFascia.position.set(0, -0.11, awningFront + 0.012)
  awning.add(awningFascia)
  const awningSide = block(0.065, 0.075, awningLength, trim)
  for (const side of [-1, 1]) {
    const cheek = awningSide.clone()
    cheek.position.set(side * (awningWidth / 2 + 0.012), -0.055, awningFront - awningLength / 2)
    cheek.rotation.x = awningSlope
    awning.add(cheek)
  }
  // 雨棚两侧的支撑斜撑
  for (const x of [-0.6, 0.6]) {
    const brace = block(0.045, 0.045, 0.68, trim)
    brace.position.set(x, -0.38, 0.54)
    brace.rotation.x = 0.73
    awning.add(brace)
  }
  // Convert the porch surface and canopy underside into the awning group's local space.
  const deckBottomLocalY = -awningDeckThickness / 2
  const deckBottomLocalZ = (awningPostZ - awningDeckCenterZ - deckBottomLocalY * Math.sin(awningSlope))
    / Math.cos(awningSlope)
  const postTop = awningDeckCenterY - awningDeckThickness / 2 * Math.cos(awningSlope)
    - deckBottomLocalZ * Math.sin(awningSlope) - postCapitalHeight
  const postBottom = porchTopY - awning.position.y
  const postHeight = postTop - postBottom
  for (const x of [-0.6, 0.6]) {
    const side = x < 0 ? 'left' : 'right'
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, postHeight, 10), trim)
    post.name = `nest-porch-post-${side}`
    post.position.set(x, (postTop + postBottom) / 2, awningPostZ)
    post.castShadow = true
    // 柱础：石座 + 一圈方肩，柱子不再直接插进台面
    const postBase = new THREE.Mesh(new RoundedBoxGeometry(0.135, 0.065, postBaseDepth, 2, 0.014), stone)
    postBase.name = `nest-porch-post-base-${side}`
    postBase.position.set(x, postBottom + 0.0325, awningPostZ)
    const baseCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.042, 0.035, 12), trim)
    baseCollar.position.set(x, postBottom + 0.0825, awningPostZ)
    // 柱头：一截收分颈 + 方形托板，托住雨棚下沿
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.033, 0.042, 12), trim)
    neck.position.set(x, postTop - 0.021, awningPostZ)
    const capital = block(0.135, postCapitalHeight, 0.135, trim)
    capital.name = `nest-porch-post-capital-${side}`
    capital.position.set(x, postTop + 0.014, awningPostZ)
    awning.add(post, postBase, baseCollar, neck, capital)
  }
  g.add(awning)

  // --- 檐沟与落水管：屋檐边缘一圈水槽，把雨水引到墙角的管子里 ---
  const gutterMat = new THREE.MeshStandardMaterial({ color: 0x6e7a72, roughness: 0.66, metalness: 0.18 })
  for (const side of [-1, 1]) {
    const gutter = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.9, 8, 1, true), gutterMat)
    gutter.rotation.x = Math.PI / 2
    gutter.position.set(side * 1.67, 1.02, -0.35)
    gutter.castShadow = true
    g.add(gutter)
    // 檐沟两端的封头：开着的管口从侧面一眼就能看出是空壳
    for (const z of [-1.8, 1.1]) {
      const cap = block(0.086, 0.086, 0.026, gutterMat)
      cap.position.set(side * 1.67, 1.02, z)
      g.add(cap)
    }
    // 檐沟托架
    for (const z of [-1.5, -0.95, -0.35, 0.25, 0.8]) {
      const bracket = block(0.05, 0.05, 0.03, gutterMat)
      bracket.position.set(side * 1.62, 1.0, z)
      g.add(bracket)
    }
  }
  const downspout = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.72, 8), gutterMat)
  downspout.position.set(1.68, 0.12, 1.1)
  downspout.castShadow = true
  const spoutElbow = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.032, 6, 12, Math.PI / 2), gutterMat)
  spoutElbow.position.set(1.68, 0.95, 1.1)
  spoutElbow.rotation.y = Math.PI / 2
  g.add(downspout, spoutElbow)
  // 落水管管卡：每隔一段把管子固定在墙角
  for (const y of [0.62, 0.16]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.041, 0.026, 10), gutterMat)
    band.position.set(1.68, y, 1.1)
    const arm = block(0.03, 0.03, 0.15, gutterMat)
    arm.position.set(1.68, y, 1.0)
    g.add(band, arm)
  }
  // 管口的排水鞋，把水朝院子方向泼出去
  const shoe = block(0.075, 0.06, 0.13, gutterMat)
  shoe.position.set(1.68, -0.78, 1.16)
  shoe.rotation.x = -0.34
  g.add(shoe)

  // --- 门垫：门口的旧毯子 ---
  const mat = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.018, 0.34, 2, 0.008),
    new THREE.MeshStandardMaterial({ color: 0x9c6b53, roughness: 0.98 }))
  // 门廊台面顶在 y=-0.78，毯子必须落在它上面，否则整块埋进石板里看不见
  mat.position.set(0, -0.771, 1.24)
  mat.receiveShadow = true
  g.add(mat)

  // --- 门廊上的两只花盆：门口有活物，屋子才像有人住 ---
  const terracotta = new THREE.MeshStandardMaterial({ color: 0xb5725a, roughness: 0.94 })
  const soil = new THREE.MeshStandardMaterial({ color: 0x4f4232, roughness: 1 })
  for (const x of [-0.43, 0.43]) {
    garden.obstacles.push(new THREE.Box3(
      new THREE.Vector3(x - 0.09, -1.1, 1.21),
      new THREE.Vector3(x + 0.09, 0.25, 1.39),
    ))
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.055, 0.13, 14), terracotta)
    pot.position.set(x, -0.715, 1.3)
    pot.castShadow = true
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.078, 0.028, 14), terracotta)
    rim.position.set(x, -0.652, 1.3)
    const dirt = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.012, 12), soil)
    dirt.position.set(x, -0.642, 1.3)
    for (let i = 0; i < 3; i++) {
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 1), greenery)
      leaf.position.set(x + (i - 1) * 0.038, -0.6 + (i % 2) * 0.02, 1.3 + (i - 1) * 0.022)
      leaf.scale.set(1, 1.2, 0.9)
      leaf.castShadow = true
      g.add(leaf)
    }
    g.add(pot, rim, dirt)
  }
  const porchBloomColors = [0xe0a2b0, 0xf0d08a]
  for (let i = 0; i < 4; i++) {
    const bloom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.026, 1),
      new THREE.MeshStandardMaterial({ color: porchBloomColors[i % 2], roughness: 0.8 }))
    bloom.position.set((i < 2 ? -0.43 : 0.43) + (i % 2 ? 0.03 : -0.03), -0.552, 1.31)
    g.add(bloom)
  }

  // --- 窗台花箱：两扇前窗各挂一箱花草 ---
  // 花箱挂在窗框外侧（z 更大）而不是压在玻璃上，
  // 窗玻璃在 z=0.935，箱体厚 0.19，中心要 >= 0.935+0.095 才不会穿插。
  const planterBox = new THREE.MeshStandardMaterial({ color: 0xb0795f, roughness: 0.93 })
  for (const x of [-0.92, 0.92]) {
    const flowerBox = new THREE.Mesh(new RoundedBoxGeometry(0.66, 0.15, 0.19, 2, 0.02), planterBox)
    flowerBox.position.set(x, -0.01, 1.13)
    flowerBox.castShadow = true
    g.add(flowerBox)
    // 托架，让箱子看起来真的挂在墙上
    for (const dx of [-0.24, 0.24]) {
      const bracket = block(0.035, 0.05, 0.14, trim)
      bracket.position.set(x + dx, -0.1, 1.06)
      g.add(bracket)
    }
    for (let i = 0; i < 5; i++) {
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.062, 1), greenery)
      leaf.position.set(x - 0.24 + i * 0.12, 0.08, 1.13)
      leaf.scale.set(1, 0.85, 0.85)
      g.add(leaf)
    }
    // 几朵小花
    const petalColors = [0xd98a9b, 0xe8c36a, 0xc9a3d6]
    for (let i = 0; i < 4; i++) {
      const bloom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.034, 1),
        new THREE.MeshStandardMaterial({ color: petalColors[i % petalColors.length], roughness: 0.78 }))
      bloom.position.set(x - 0.18 + i * 0.12, 0.145, 1.13 + (i % 2) * 0.03)
      g.add(bloom)
    }
  }

  // --- 山墙通风口：真实开孔、后退暗腔与留缝百叶 ---
  const ventDark = new THREE.MeshStandardMaterial({ color: 0x283632, roughness: 1 })
  const ventBack = block(0.3, 0.32, 0.035, ventDark)
  ventBack.name = 'nest-gable-vent-backstop'
  ventBack.position.set(0, 1.72, 0.61)
  g.add(ventBack)
  for (const x of [-0.19, 0.19]) {
    const jamb = block(0.055, 0.4, 0.04, trim)
    jamb.position.set(x, 1.72, 0.93)
    g.add(jamb)
  }
  for (const y of [1.535, 1.905]) {
    const rail = block(0.43, 0.05, 0.04, trim)
    rail.position.set(0, y, 0.93)
    g.add(rail)
  }
  const ventSill = block(0.46, 0.055, 0.18, trim)
  ventSill.position.set(0, 1.515, 0.98)
  ventSill.rotation.x = 0.14
  g.add(ventSill)
  for (let i = 0; i < 4; i++) {
    const slat = block(0.285, 0.02, 0.09, timber)
    slat.name = `nest-gable-vent-louver-${i + 1}`
    slat.position.set(0, 1.615 + i * 0.068, 0.79)
    slat.rotation.x = 0.34
    g.add(slat)
  }

  const chimney = block(0.33, 0.96, 0.38, stone)
  chimney.position.set(0.89, 2.14, -0.83)
  const cap = block(0.45, 0.09, 0.5, trim)
  cap.position.set(0.89, 2.66, -0.83)
  const opening = box(0.24, 0.008, 0.27, 0x394847)
  opening.position.set(0.89, 2.71, -0.83)
  g.add(chimney, cap, opening)

  const bark = new THREE.MeshStandardMaterial({
    color: 0x817965, roughness: 1,
    map: makeCanvasTexture((ctx, w, h) => {
      ctx.fillStyle = '#c1b6a2'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 32; i++) {
        ctx.strokeStyle = `rgba(71,67,54,${0.06 + (i % 4) * 0.03})`
        ctx.beginPath()
        ctx.moveTo(i * w / 32, 0)
        ctx.bezierCurveTo(i * w / 32 + 8, h * 0.4, i * w / 32 - 6, h * 0.65, i * w / 32, h)
        ctx.stroke()
      }
    }, 256, 256),
  })
  const { group: tree, crowns: treeCrowns } = createGardenTree(bark)
  tree.position.set(-2.4, -1, 0.48)
  g.add(tree)
  // The trunk is solid at walking height; the raised crown stays visual-only.
  garden.obstacles.push(new THREE.Box3(
    new THREE.Vector3(-2.56, -1.1, 0.34),
    new THREE.Vector3(-2.24, 0.35, 0.62),
  ))

  for (const [x, z, size] of [[-2.73, 0.82, 0.17], [-2.48, 0.95, 0.1], [1.7, -1.76, 0.18]]) {
    const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), stone)
    rock.position.set(x, -0.98 + size * 0.4, z)
    rock.scale.set(1.2, 0.62, 0.9)
    rock.rotation.y = x
    rock.castShadow = true
    g.add(rock)
    garden.obstacles.push(new THREE.Box3(
      new THREE.Vector3(x - size * 1.25, -1.1, z - size),
      new THREE.Vector3(x + size * 1.25, 0.05, z + size),
    ))
  }
  g.add(createGardenShrubs())
  for (const [x, z] of GARDEN_SHRUBS) {
    garden.obstacles.push(new THREE.Box3(
      new THREE.Vector3(x - 0.29, -1.1, z - 0.22),
      new THREE.Vector3(x + 0.29, 0.05, z + 0.22),
    ))
  }

  const metal = new THREE.MeshStandardMaterial({ color: 0x3d5051, roughness: 0.5, metalness: 0.35 })
  const porchLantern = new THREE.Group()
  porchLantern.name = 'nest-porch-lantern'
  porchLantern.position.set(0, 1.01, 1.045)
  const backplate = block(0.15, 0.23, 0.04, metal)
  const lanternTop = block(0.23, 0.035, 0.19, metal)
  lanternTop.position.set(0, 0.11, 0.1)
  const lanternBase = block(0.18, 0.025, 0.14, metal)
  lanternBase.position.set(0, -0.105, 0.1)
  const porchGlow = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.17, 0.1),
    new THREE.MeshStandardMaterial({ color: 0xf2dfac, emissive: 0xffc47b, emissiveIntensity: 0.9, roughness: 0.5 }))
  porchGlow.position.z = 0.1
  porchGlow.userData.dynamic = true
  porchLantern.add(backplate, lanternTop, lanternBase, porchGlow)
  for (const x of [-0.075, 0.075]) {
    const bar = block(0.012, 0.2, 0.012, metal)
    bar.position.set(x, 0, 0.17)
    porchLantern.add(bar)
  }
  porchLantern.traverse((object) => {
    object.userData = { ...object.userData, interactive: true, kind: 'gardenLight' }
  })
  g.add(porchLantern)
  const porchLight = new THREE.PointLight(0xffdcb0, 0.65, 3.5, 2)
  porchLight.position.set(0, 1.01, 1.28)
  g.add(porchLight)
  garden.lamps.push(porchGlow)
  garden.lights.push(porchLight)
  garden.lights.forEach((light) => { light.userData.onIntensity = light.intensity })

  const chime = new THREE.Group()
  chime.name = 'nest-wind-chime'
  chime.position.set(1.49, 1.12, 1.25)
  chime.userData = { dynamic: true, interactive: true, kind: 'chime' }
  const cord = new THREE.MeshStandardMaterial({ color: 0x9b9f91, roughness: 1 })
  const brass = new THREE.MeshStandardMaterial({ color: 0xc5b78a, roughness: 0.32, metalness: 0.72 })
  const chimeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.12, 0.032, 24), timber)
  chimeCap.position.y = -0.07
  chime.add(chimeCap)
  const chimeTubes: THREE.Group[] = []
  for (let i = 0; i < 5; i++) {
    const angle = i / 5 * Math.PI * 2
    const tubeGroup = new THREE.Group()
    tubeGroup.position.set(Math.cos(angle) * 0.082, -0.08, Math.sin(angle) * 0.082)
    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.08, 5), cord)
    string.position.y = -0.04
    const length = 0.19 + i * 0.021
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, length, 12, 1, true), brass)
    tube.position.y = -0.08 - length / 2
    tubeGroup.add(string, tube)
    chime.add(tubeGroup)
    chimeTubes.push(tubeGroup)
  }
  const string = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.49, 5), cord)
  string.position.y = -0.245
  const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), timber)
  clapper.position.y = -0.23
  const sail = new THREE.Mesh(new RoundedBoxGeometry(0.075, 0.1, 0.014, 2, 0.007), roofMat)
  sail.position.y = -0.47
  sail.rotation.z = -0.16
  chime.add(string, clapper, sail)
  chime.traverse((object) => {
    if (object instanceof THREE.Mesh) object.castShadow = object.receiveShadow = true
  })
  // The clear space between the tubes is also a comfortable pointer target.
  const chimeHit = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.5, 12),
    new THREE.MeshBasicMaterial({ visible: false }))
  chimeHit.position.y = -0.25
  chime.add(chimeHit)
  g.add(chime)

  const smoke: THREE.Sprite[] = []
  const smokeTex = smokeTexture()
  const smokeOrigin = new THREE.Vector3(0.89, 2.73, -0.83)
  for (let i = 0; i < 6; i++) {
    const puff = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: smokeTex, color: 0xc4cfcd, transparent: true, depthWrite: false }),
    )
    puff.position.copy(smokeOrigin)
    puff.scale.set(0.24, 0.24, 1)
    puff.userData.phase = i / 6
    puff.userData.origin = smokeOrigin.clone()
    smoke.push(puff)
    g.add(puff)
  }

  const fireflies: THREE.Sprite[] = []
  const fireflyTex = moonPatchTexture()
  for (let i = 0; i < 5; i++) {
    const fly = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: fireflyTex,
        color: 0xdfe6ae,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    fly.scale.set(0.055, 0.055, 1)
    fly.userData.seed = { a: i * 2.4, r: 2.3 + (i % 3) * 0.15, y: -0.45 + (i % 2) * 0.32, sp: 0.12 + i * 0.025 }
    fireflies.push(fly)
    g.add(fly)
  }

  return { group: g, smoke, fireflies, garden, chime, chimeTubes, chimeCap, porchLantern, treeCrowns }
}
