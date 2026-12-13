import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { SHELF_BOOKS, shelfBookAt } from './bookshelf-catalog.ts'
import { createBedsideLandscape } from './bedside-landscape.ts'
import { createRoomWeather, createRoomSeasonalProp, type RoomWeather, type RoomSeasonalProp } from './room-weather.ts'
import { createCatWand, type CatWand } from './cat-toys.ts'
import { createRoomGrowthDecor } from './room-growth-decor.ts'
import {
  box,
  fabricTexture,
  firePatchTexture,
  flameTexture,
  haloTexture,
  makeCanvasTexture,
  moonPatchTexture,
  woodTexture,
} from './helpers.ts'

function mat(color: number, roughness = 0.82): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02 })
}

export interface RoomDecor {
  group: THREE.Group
  catWand: CatWand
  growth: ReturnType<typeof createRoomGrowthDecor>
  fireGroup: THREE.Group
  firePlanes: THREE.Sprite[]
  fireLight: THREE.PointLight
  firePatch: THREE.Mesh
  fireHit: THREE.Mesh
  tvScreen: THREE.Mesh
  tvMaps: THREE.Texture[]
  windowBase: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  windowOverlay: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  windowPhaseMaps: ReturnType<typeof createBedsideLandscape>['phases']
  windowWeather: RoomWeather
  seasonalProp: RoomSeasonalProp
  artwork: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>
  artworks: ReadonlyArray<{ title: string; map: THREE.CanvasTexture }>
  tvLight: THREE.PointLight
  lampLight: THREE.PointLight
  lampShade: THREE.Mesh
  lampGlow: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>
  /** 室内绿植（带浇水壶），交互标记挂在它身上。 */
  plant: THREE.Group
  /** Clickable paper pinwheel shares plant interaction, never book permissions. */
  pinwheel: THREE.Group
  bookshelf: THREE.Group
  journalBooks: Record<'diary' | 'daily' | 'album', THREE.Mesh>
  roomWarm: THREE.PointLight
  curtains: THREE.Group[]
  hourHand: THREE.Mesh
  minuteHand: THREE.Mesh
  leaves: THREE.Mesh[]
  dust: THREE.Points
  moonPatch: THREE.Mesh
}

/** 房间内的固定陈设与可互动灯具。 */
export function buildRoomDecor(landscape = createBedsideLandscape()): RoomDecor {
  const g = new THREE.Group()
  const catWand = createCatWand()
  const growth = createRoomGrowthDecor()
  g.add(catWand.group, growth.group)
  const firePlanes: THREE.Sprite[] = []
  const fireGroup = new THREE.Group()
  const leaves: THREE.Mesh[] = []
  const curtains: THREE.Group[] = []
  const timber = new THREE.MeshStandardMaterial({
    map: woodTexture('#baa88b', '#aa967a'),
    roughness: 0.9,
  })
  const darkMetal = mat(0x343d40, 0.5)

  // 分离的炉柱和横梁围出真实火口，避免火焰浮在实心柜体表面。
  const fireplace = new THREE.Group()
  const stone = mat(0xcbd0c7, 0.96)
  const hearth = new THREE.Mesh(new RoundedBoxGeometry(1.72, 0.1, 0.76, 3, 0.025), mat(0x566060))
  hearth.position.set(0, 0.05, 0.08)
  fireplace.add(hearth)
  for (const x of [-0.66, 0.66]) {
    const pillar = new THREE.Mesh(new RoundedBoxGeometry(0.24, 1.17, 0.5, 3, 0.025), stone)
    pillar.position.set(x, 0.69, 0)
    pillar.castShadow = pillar.receiveShadow = true
    fireplace.add(pillar)
  }
  const lintel = new THREE.Mesh(new RoundedBoxGeometry(1.56, 0.22, 0.5, 3, 0.025), stone)
  lintel.position.set(0, 1.17, 0)
  const fireBack = box(1.08, 0.96, 0.06, 0x282b2a)
  fireBack.position.set(0, 0.59, -0.22)
  const fireFloor = box(1.08, 0.045, 0.48, 0x343633)
  fireFloor.position.set(0, 0.12, 0)
  const mantel = new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.11, 0.61, 3, 0.02), timber)
  mantel.position.set(0, 1.34, 0)
  fireplace.add(lintel, fireBack, fireFloor, mantel)
  for (const [z, turn] of [[0.04, -0.12], [0.15, 0.15]]) {
    const log = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.075, 0.7, 10),
      mat(0x544435, 0.98),
    )
    log.rotation.set(0, turn, Math.PI / 2)
    log.position.set(0, 0.21, z)
    fireplace.add(log)
  }
  const grate = new THREE.InstancedMesh(new THREE.BoxGeometry(0.018, 0.18, 0.024), darkMetal, 7)
  const detailTransform = new THREE.Object3D()
  for (let i = 0; i < grate.count; i++) {
    detailTransform.position.set((i - 3) * 0.14, 0.23, 0.32)
    detailTransform.updateMatrix()
    grate.setMatrixAt(i, detailTransform.matrix)
  }
  const grateRail = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.025, 0.03), darkMetal)
  grateRail.position.set(0, 0.32, 0.32)
  const embers = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(0.038, 0),
    new THREE.MeshStandardMaterial({ color: 0x754737, emissive: 0xb94b27, emissiveIntensity: 0.55, roughness: 1 }),
    9,
  )
  for (let i = 0; i < embers.count; i++) {
    detailTransform.position.set((i - 4) * 0.088, 0.156, 0.11 + (i % 3) * 0.05)
    detailTransform.rotation.y = i * 0.9
    detailTransform.scale.set(1, 0.4, 0.8)
    detailTransform.updateMatrix()
    embers.setMatrixAt(i, detailTransform.matrix)
  }
  fireplace.add(grate, grateRail, embers)
  const flameTex = flameTexture()
  for (let i = 0; i < 3; i++) {
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({
      map: flameTex,
      color: [0xffecd2, 0xffd6a0, 0xffc18d][i],
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }))
    flame.position.set((i - 1) * 0.19, i === 1 ? 0.04 : 0, 0.02 * i)
    flame.scale.set(0.34, i === 1 ? 0.52 : 0.43, 1)
    flame.userData.baseHeight = flame.scale.y
    flame.userData.dynamic = true
    firePlanes.push(flame)
    fireGroup.add(flame)
  }
  fireGroup.position.set(0, 0.46, 0.13)
  fireGroup.userData.dynamic = true
  fireplace.add(fireGroup)
  const fireLight = new THREE.PointLight(0xffc18e, 1.8, 4.2)
  fireLight.position.set(0, 0.63, 0.52)
  fireplace.add(fireLight)
  const fireHit = new THREE.Mesh(
    new THREE.BoxGeometry(1.08, 0.91, 0.48),
    new THREE.MeshBasicMaterial({ visible: false }),
  )
  fireHit.position.set(0, 0.62, 0.12)
  fireHit.userData = { interactive: true, kind: 'fire' }
  fireplace.add(fireHit)
  const firePatch = new THREE.Mesh(
    new THREE.PlaneGeometry(1.8, 1.3),
    new THREE.MeshBasicMaterial({
      map: firePatchTexture(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.22,
    }),
  )
  firePatch.rotation.x = -Math.PI / 2
  firePatch.position.set(-3.05, 0.026, -1.85)
  firePatch.renderOrder = 1
  firePatch.userData.dynamic = true
  g.add(firePatch)
  for (const [x, h] of [[-0.48, 0.18], [-0.32, 0.12]]) {
    const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.037, h, 12), mat(0xeee9da, 0.9))
    candle.position.set(x, 1.395 + h / 2, 0.04)
    fireplace.add(candle)
    const tip = new THREE.Sprite(new THREE.SpriteMaterial({
      map: flameTex, color: 0xffe2b6, transparent: true, opacity: 0.75,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }))
    tip.position.set(x, 1.42 + h, 0.04)
    tip.scale.set(0.06, 0.09, 1)
    fireplace.add(tip)
  }
  const miniPot = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.055, 0.12, 14), mat(0xbaa593))
  miniPot.position.set(0.5, 1.455, 0.01)
  const miniLeaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.105, 1), mat(0x67947c))
  miniLeaf.position.set(0.5, 1.61, 0.01)
  miniLeaf.scale.set(0.8, 1.1, 0.8)
  fireplace.add(miniPot, miniLeaf)
  fireplace.position.set(-3.05, 0.02, -2.65)
  g.add(fireplace)

  // 电视保留独立海岸节目；窗景的时段纹理由场景统一驱动。
  const tvBezel = new THREE.Mesh(new RoundedBoxGeometry(1.95, 1.12, 0.09, 3, 0.025), darkMetal)
  tvBezel.position.set(-0.86, 1.78, -2.94)
  tvBezel.castShadow = true
  const tvScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.79, 0.97),
    new THREE.MeshBasicMaterial({
      map: makeCanvasTexture((ctx, w, h) => {
        const sky = ctx.createLinearGradient(0, 0, 0, h)
        sky.addColorStop(0, '#759aab')
        sky.addColorStop(0.48, '#d5c3a8')
        sky.addColorStop(1, '#587f88')
        ctx.fillStyle = sky
        ctx.fillRect(0, 0, w, h)
        ctx.fillStyle = '#d7a78d'
        ctx.beginPath()
        ctx.arc(w * 0.7, h * 0.35, h * 0.09, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#65858b'
        ctx.beginPath()
        ctx.moveTo(0, h * 0.65)
        ctx.bezierCurveTo(w * 0.12, h * 0.6, w * 0.22, h * 0.3, w * 0.4, h * 0.54)
        ctx.bezierCurveTo(w * 0.55, h * 0.63, w * 0.7, h * 0.5, w, h * 0.58)
        ctx.lineTo(w, h)
        ctx.lineTo(0, h)
        ctx.fill()
        ctx.fillStyle = '#355e68'
        ctx.beginPath()
        ctx.moveTo(0, h * 0.78)
        ctx.bezierCurveTo(w * 0.2, h * 0.63, w * 0.24, h * 0.81, w * 0.47, h * 0.71)
        ctx.bezierCurveTo(w * 0.7, h * 0.62, w * 0.88, h * 0.8, w, h * 0.7)
        ctx.lineTo(w, h)
        ctx.lineTo(0, h)
        ctx.fill()
        ctx.strokeStyle = 'rgba(230,237,226,0.22)'
        ctx.lineWidth = 2
        for (let i = 0; i < 5; i++) {
          ctx.beginPath()
          ctx.moveTo(w * (0.53 + i * 0.018), h * (0.77 + i * 0.035))
          ctx.lineTo(w * (0.82 - i * 0.014), h * (0.77 + i * 0.035))
          ctx.stroke()
        }
      }, 640, 360),
      toneMapped: false,
    }),
  )
  tvScreen.position.set(-0.86, 1.78, -2.89)
  tvScreen.userData = { interactive: true, kind: 'tv', dynamic: true }
  tvBezel.userData = { interactive: true, kind: 'tv' }
  const coastMap = tvScreen.material.map!
  const warmMap = makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#e5d8c0'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#bd8171'
    ctx.fillRect(w * 0.04, h * 0.12, w * 0.32, h * 0.72)
    ctx.fillStyle = '#e6b58c'
    ctx.beginPath()
    ctx.arc(w * 0.2, h * 0.36, w * 0.115, Math.PI, 0)
    ctx.lineTo(w * 0.315, h * 0.84)
    ctx.lineTo(w * 0.085, h * 0.84)
    ctx.fill()
    ctx.fillStyle = '#607c7b'
    ctx.fillRect(w * 0.57, h * 0.09, w * 0.35, h * 0.63)
    ctx.fillStyle = '#8caaa6'
    ctx.fillRect(w * 0.59, h * 0.12, w * 0.31, h * 0.57)
    ctx.fillStyle = '#dfc593'
    ctx.beginPath()
    ctx.arc(w * 0.8, h * 0.28, h * 0.085, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#688d83'
    ctx.beginPath()
    ctx.moveTo(w * 0.59, h * 0.53)
    ctx.bezierCurveTo(w * 0.71, h * 0.35, w * 0.8, h * 0.65, w * 0.9, h * 0.46)
    ctx.lineTo(w * 0.9, h * 0.69)
    ctx.lineTo(w * 0.59, h * 0.69)
    ctx.fill()
    ctx.fillStyle = '#d5c7aa'
    ctx.fillRect(w * 0.735, h * 0.12, w * 0.012, h * 0.57)
    ctx.fillRect(w * 0.59, h * 0.39, w * 0.31, h * 0.018)
    ctx.fillStyle = '#8a735d'
    ctx.fillRect(0, h * 0.8, w, h * 0.2)
    ctx.fillStyle = '#ad9273'
    ctx.fillRect(0, h * 0.8, w, h * 0.035)
    ctx.fillStyle = '#d2aa84'
    ctx.beginPath()
    ctx.ellipse(w * 0.4, h * 0.82, w * 0.15, h * 0.025, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#f2ebd9'
    ctx.lineWidth = w * 0.018
    ctx.beginPath()
    ctx.ellipse(w * 0.51, h * 0.7, w * 0.027, h * 0.056, 0, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = '#f2ebd9'
    ctx.beginPath()
    ctx.moveTo(w * 0.33, h * 0.63)
    ctx.lineTo(w * 0.49, h * 0.63)
    ctx.lineTo(w * 0.48, h * 0.78)
    ctx.quadraticCurveTo(w * 0.41, h * 0.84, w * 0.34, h * 0.78)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#705c49'
    ctx.beginPath()
    ctx.ellipse(w * 0.41, h * 0.634, w * 0.069, h * 0.014, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#f5ead3'
    ctx.lineWidth = 3
    ctx.lineCap = 'round'
    for (let i = 0; i < 2; i++) {
      const x = w * (0.38 + i * 0.05)
      ctx.beginPath()
      ctx.moveTo(x, h * 0.57)
      ctx.bezierCurveTo(x - 10, h * 0.51, x + 10, h * 0.47, x, h * 0.41)
      ctx.stroke()
    }
    ctx.fillStyle = '#b57f69'
    ctx.beginPath()
    ctx.moveTo(w * 0.16, h * 0.68)
    ctx.lineTo(w * 0.25, h * 0.68)
    ctx.lineTo(w * 0.24, h * 0.8)
    ctx.lineTo(w * 0.17, h * 0.8)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = '#536f59'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(w * 0.205, h * 0.69)
    ctx.lineTo(w * 0.205, h * 0.43)
    ctx.stroke()
    ctx.fillStyle = '#6d8664'
    for (let i = 0; i < 5; i++) {
      ctx.beginPath()
      ctx.ellipse(w * (0.205 + (i % 2 ? 0.021 : -0.021)), h * (0.48 + i * 0.035), w * 0.029, h * 0.018, i % 2 ? -0.5 : 0.5, 0, Math.PI * 2)
      ctx.fill()
    }
  }, 640, 360)
  const tvMaps: THREE.Texture[] = [coastMap, warmMap, coastMap]
  const tvLight = new THREE.PointLight(0xa3c8cc, 0, 3.5)
  tvLight.position.set(-0.86, 1.6, -2.4)
  g.add(tvBezel, tvScreen, tvLight)

  const tvStand = new THREE.Mesh(new RoundedBoxGeometry(1.94, 0.38, 0.48, 3, 0.035), timber)
  tvStand.position.set(-0.86, 0.35, -2.65)
  tvStand.castShadow = tvStand.receiveShadow = true
  g.add(tvStand)
  for (const x of [-1.65, -0.07]) {
    for (const z of [-2.8, -2.5]) {
      const foot = box(0.055, 0.17, 0.055, 0x59605a)
      foot.position.set(x, 0.09, z)
      g.add(foot)
    }
  }
  const cabinetLine = box(0.012, 0.3, 0.012, 0x82725d)
  cabinetLine.position.set(-0.86, 0.35, -2.403)
  g.add(cabinetLine)
  for (const x of [-1.04, -0.68]) {
    const handle = box(0.11, 0.018, 0.025, 0x576562)
    handle.position.set(x, 0.41, -2.386)
    g.add(handle)
  }
  const setTop = box(0.32, 0.045, 0.18, 0x3f4a49)
  setTop.position.set(-1.45, 0.563, -2.62)
  g.add(setTop)
  const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 0.2, 16), mat(0xb5c5c7, 0.45))
  vase.position.set(-0.24, 0.64, -2.62)
  const twig = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 1), mat(0x7a9d7f))
  twig.position.set(-0.24, 0.82, -2.62)
  twig.scale.set(0.85, 1.4, 0.85)
  g.add(vase, twig)

  // Keep even inactive phase maps reachable for the scene's deduplicated teardown.
  const windowPhaseMaps = landscape.phases
  const frameMat = mat(0xd8dfd6, 0.7)
  const winFrame = new THREE.Mesh(new RoundedBoxGeometry(1.15, 1.42, 0.13, 3, 0.025), frameMat)
  winFrame.position.set(2.55, 1.97, -2.93)
  const winGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.97, 1.24),
    new THREE.MeshBasicMaterial({ map: landscape.day, toneMapped: false }),
  )
  winGlass.position.set(2.55, 1.97, -2.858)
  winGlass.name = 'nest-bedside-window-landscape'
  winGlass.userData = { interactive: true, kind: 'curtain', dynamic: true }
  const windowOverlay = new THREE.Mesh(
    winGlass.geometry,
    new THREE.MeshBasicMaterial({
      map: landscape.day, transparent: true, opacity: 0, depthWrite: false, toneMapped: false,
      blending: THREE.NormalBlending,
    }),
  )
  windowOverlay.name = 'nest-bedside-window-landscape-overlay'
  windowOverlay.position.copy(winGlass.position)
  windowOverlay.position.z += 0.002
  windowOverlay.userData.dynamic = true
  windowOverlay.raycast = () => {}
  const mullV = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.24, 0.035), frameMat)
  mullV.position.set(2.55, 1.97, -2.836)
  const mullH = new THREE.Mesh(new THREE.BoxGeometry(0.97, 0.045, 0.035), frameMat)
  mullH.position.set(2.55, 1.97, -2.836)
  const sill = new THREE.Mesh(new RoundedBoxGeometry(1.28, 0.075, 0.3, 2, 0.015), frameMat)
  sill.position.set(2.55, 1.24, -2.81)
  const windowWeather = createRoomWeather()
  windowWeather.group.position.copy(winGlass.position)
  windowWeather.group.position.z += 0.006
  const seasonalProp = createRoomSeasonalProp()
  seasonalProp.group.position.set(2.89, 1.279, -2.76)
  g.add(winFrame, winGlass, windowOverlay, windowWeather.group, mullV, mullH, sill, seasonalProp.group)
  const windowLatch = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.11, 0.025), darkMetal)
  windowLatch.position.set(2.59, 1.89, -2.803)
  const latchBase = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.035, 0.03), darkMetal)
  latchBase.position.set(2.59, 1.93, -2.818)
  for (const x of [2.08, 3.02]) {
    const glazingEdge = new THREE.Mesh(new THREE.BoxGeometry(0.018, 1.22, 0.018), frameMat)
    glazingEdge.position.set(x, 1.97, -2.833)
    g.add(glazingEdge)
  }
  g.add(windowLatch, latchBase)
  const moonPatch = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 1.1),
    new THREE.MeshBasicMaterial({ map: moonPatchTexture(), transparent: true, depthWrite: false, opacity: 0.2 }),
  )
  moonPatch.rotation.x = -Math.PI / 2
  moonPatch.rotation.z = -0.3
  moonPatch.position.set(2.5, 0.026, -1.55)
  g.add(moonPatch)

  const curtainMat = new THREE.MeshStandardMaterial({
    map: fabricTexture(), color: 0xa8b6b3, roughness: 0.96, side: THREE.DoubleSide,
  })
  const curtainGeometry = new THREE.PlaneGeometry(0.98, 1.48, 32, 8)
  const clothPosition = curtainGeometry.getAttribute('position')
  for (let i = 0; i < clothPosition.count; i++) {
    const x = clothPosition.getX(i)
    const y = clothPosition.getY(i)
    const fold = Math.cos((x / 0.98 + 0.5) * Math.PI * 8)
    const drape = (0.74 - y) / 1.48
    clothPosition.setZ(i, fold * (0.026 + drape * 0.018))
    clothPosition.setY(i, y - Math.sin((x / 0.98 + 0.5) * Math.PI * 4) ** 2 * 0.018 * drape)
  }
  curtainGeometry.computeVertexNormals()
  const curtainRingGeometry = new THREE.TorusGeometry(0.029, 0.006, 5, 10)
  detailTransform.rotation.set(0, Math.PI / 2, 0)
  detailTransform.scale.setScalar(1)
  for (const side of [-1, 1]) {
    const panel = new THREE.Group()
    panel.userData = {
      dynamic: true,
      openX: 2.55 + side * 0.76,
      closedX: 2.55 + side * 0.32,
      openScaleX: 0.28,
      closedScaleX: 0.68,
    }
    panel.position.set(panel.userData.openX, 2.04, -2.71)
    panel.scale.x = panel.userData.openScaleX
    const cloth = new THREE.Mesh(curtainGeometry, curtainMat)
    cloth.castShadow = cloth.receiveShadow = true
    cloth.userData = { interactive: true, kind: 'curtain', dynamic: true }
    const rings = new THREE.InstancedMesh(curtainRingGeometry, darkMetal, 5)
    for (let i = 0; i < rings.count; i++) {
      detailTransform.position.set((i - 2) * 0.22, 0.77, -0.02)
      detailTransform.updateMatrix()
      rings.setMatrixAt(i, detailTransform.matrix)
    }
    panel.add(cloth, rings)
    curtains.push(panel)
    g.add(panel)
  }
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.92, 10), darkMetal)
  rod.rotation.z = Math.PI / 2
  rod.position.set(2.55, 2.83, -2.73)
  g.add(rod)
  for (const side of [-1, 1]) {
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), darkMetal)
    finial.position.set(2.55 + side * 0.97, 2.83, -2.73)
    g.add(finial)
    const bracket = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 8), darkMetal)
    bracket.rotation.x = Math.PI / 2
    bracket.position.set(2.55 + side * 0.83, 2.83, -2.83)
    g.add(bracket)
  }

  const artTex = makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#ece9df'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#bd8076'
    ctx.beginPath()
    ctx.ellipse(w * 0.43, h * 0.46, w * 0.18, h * 0.24, -0.3, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#6a8b82'
    ctx.beginPath()
    ctx.ellipse(w * 0.61, h * 0.48, w * 0.14, h * 0.2, 0.35, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#566c68'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(w * 0.24, h * 0.69)
    ctx.bezierCurveTo(w * 0.39, h * 0.65, w * 0.54, h * 0.79, w * 0.77, h * 0.64)
    ctx.stroke()
    ctx.textAlign = 'center'
    ctx.font = '500 28px Georgia, serif'
    ctx.fillStyle = '#576b66'
    ctx.fillText('T & L', w / 2, h * 0.87)
  }, 384, 448)
  const coastArt = makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#ece9df'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#c6d5d0'
    ctx.fillRect(w * 0.14, h * 0.14, w * 0.72, h * 0.58)
    ctx.fillStyle = '#d7ae80'
    ctx.beginPath()
    ctx.arc(w * 0.65, h * 0.3, w * 0.08, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#789b9b'
    ctx.fillRect(w * 0.14, h * 0.43, w * 0.72, h * 0.29)
    ctx.fillStyle = '#d7c7aa'
    ctx.beginPath()
    ctx.moveTo(w * 0.14, h * 0.62)
    ctx.bezierCurveTo(w * 0.4, h * 0.54, w * 0.54, h * 0.73, w * 0.86, h * 0.6)
    ctx.lineTo(w * 0.86, h * 0.76)
    ctx.lineTo(w * 0.14, h * 0.76)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = '#e4e6d7'
    ctx.lineWidth = 2
    for (const [x, y, length] of [[0.22, 0.49, 0.17], [0.52, 0.54, 0.22], [0.25, 0.57, 0.11]]) {
      ctx.beginPath()
      ctx.moveTo(w * x, h * y)
      ctx.lineTo(w * (x + length), h * y)
      ctx.stroke()
    }
    ctx.textAlign = 'center'
    ctx.font = '500 28px Georgia, serif'
    ctx.fillStyle = '#576b66'
    ctx.fillText('T & L', w / 2, h * 0.87)
  }, 384, 448)
  const meadowArt = makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#ece9df'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#d3dcd0'
    ctx.fillRect(w * 0.14, h * 0.14, w * 0.72, h * 0.62)
    ctx.fillStyle = '#c9967e'
    ctx.beginPath()
    ctx.arc(w * 0.35, h * 0.31, w * 0.085, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#92a59a'
    ctx.beginPath()
    ctx.moveTo(w * 0.14, h * 0.57)
    ctx.lineTo(w * 0.48, h * 0.3)
    ctx.lineTo(w * 0.68, h * 0.48)
    ctx.lineTo(w * 0.86, h * 0.38)
    ctx.lineTo(w * 0.86, h * 0.76)
    ctx.lineTo(w * 0.14, h * 0.76)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#6b8779'
    ctx.beginPath()
    ctx.moveTo(w * 0.14, h * 0.65)
    ctx.bezierCurveTo(w * 0.38, h * 0.43, w * 0.58, h * 0.69, w * 0.86, h * 0.54)
    ctx.lineTo(w * 0.86, h * 0.76)
    ctx.lineTo(w * 0.14, h * 0.76)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = '#ded5b9'
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.moveTo(w * 0.45, h * 0.76)
    ctx.bezierCurveTo(w * 0.66, h * 0.69, w * 0.36, h * 0.62, w * 0.51, h * 0.59)
    ctx.stroke()
    ctx.textAlign = 'center'
    ctx.font = '500 28px Georgia, serif'
    ctx.fillStyle = '#576b66'
    ctx.fillText('T & L', w / 2, h * 0.87)
  }, 384, 448)
  const artworks = [
    { title: '我们的角落', map: artTex },
    { title: '海边来信', map: coastArt },
    { title: '山野晴日', map: meadowArt },
  ]
  const artFrame = new THREE.Mesh(new RoundedBoxGeometry(0.77, 0.9, 0.055, 2, 0.01), timber)
  artFrame.name = 'nest-wall-art-frame'
  artFrame.position.z = -0.034
  artFrame.userData = { interactive: true, kind: 'art', dynamic: true }
  const art = new THREE.Mesh(
    new THREE.PlaneGeometry(0.66, 0.79),
    new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.95 }),
  )
  art.name = 'nest-wall-art'
  art.position.set(-3.05, 2.14, -2.91)
  art.userData = { interactive: true, kind: 'art', dynamic: true }
  art.add(artFrame)
  g.add(art)

  const clockTex = makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#e8eee7'
    ctx.beginPath()
    ctx.arc(w / 2, h / 2, w / 2 - 12, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#536b66'
    ctx.lineWidth = 10
    ctx.stroke()
    ctx.fillStyle = '#536b66'
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      ctx.save()
      ctx.translate(w / 2 + Math.sin(a) * (w / 2 - 46), h / 2 - Math.cos(a) * (h / 2 - 46))
      ctx.rotate(a)
      ctx.fillRect(-3, -8, 6, i % 3 === 0 ? 22 : 13)
      ctx.restore()
    }
  }, 256, 256)
  const clockFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.28, 40),
    new THREE.MeshStandardMaterial({ map: clockTex, roughness: 0.85 }),
  )
  clockFace.position.set(0.82, 2.13, -2.965)
  const hourHand = new THREE.Mesh(
    new THREE.BoxGeometry(0.028, 0.145, 0.015).translate(0, 0.057, 0),
    new THREE.MeshBasicMaterial({ color: 0x3c5550 }),
  )
  const minuteHand = new THREE.Mesh(
    new THREE.BoxGeometry(0.018, 0.205, 0.015).translate(0, 0.087, 0),
    new THREE.MeshBasicMaterial({ color: 0x3c5550 }),
  )
  hourHand.position.set(0.82, 2.13, -2.947)
  minuteHand.position.set(0.82, 2.13, -2.928)
  hourHand.userData.dynamic = true
  minuteHand.userData.dynamic = true
  const clockPin = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 8), darkMetal)
  clockPin.position.set(0.82, 2.13, -2.91)
  g.add(clockFace, hourHand, minuteHand, clockPin)

  // 薄框实木层架；整块顺纹木面不用地板式拼缝，背板更暗以衬出藏书。
  const shelf = new THREE.Group()
  shelf.name = 'nest-bookshelf'
  const journalBooks = {} as RoomDecor['journalBooks']
  const shelfWoodMap = makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#b99b79'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 54; i++) {
      const y = (i + 0.5) * h / 54
      ctx.strokeStyle = `rgba(91,64,42,${0.035 + (i % 5) * 0.008})`
      ctx.lineWidth = i % 7 === 0 ? 2 : 0.7
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.bezierCurveTo(w * 0.3, y + Math.sin(i) * 7, w * 0.7, y - Math.cos(i) * 6, w, y + Math.sin(i * 0.7) * 3)
      ctx.stroke()
    }
  }, 512, 256)
  const shelfWood = new THREE.MeshStandardMaterial({ map: shelfWoodMap, roughness: 0.78 })
  const shelfBackWood = new THREE.MeshStandardMaterial({ map: shelfWoodMap, color: 0xbfb4a4, roughness: 0.95 })
  for (const z of [-0.72, 0.72]) {
    const side = new THREE.Mesh(new RoundedBoxGeometry(0.47, 1.81, 0.052, 2, 0.009), shelfWood)
    side.position.set(0, 0.985, z)
    shelf.add(side)
  }
  for (const z of [-0.462, 0, 0.462]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.024, 1.79, 0.456), shelfBackWood)
    panel.position.set(-0.218, 0.985, z)
    shelf.add(panel)
  }
  // 柜体整体抬高 0.02；脚顶接底板，脚底仍落到房间 y = 0 的地面。
  const footGeometry = new THREE.CylinderGeometry(0.032, 0.024, 0.093, 8)
  for (const x of [-0.16, 0.16]) {
    for (const z of [-0.65, 0.65]) {
      const foot = new THREE.Mesh(footGeometry, shelfWood)
      foot.position.set(x, 0.0265, z)
      shelf.add(foot)
    }
  }
  const levels = [0.09, 0.67, 1.25, 1.9]
  for (const y of levels) {
    const isTop = y === levels[3]
    const board = new THREE.Mesh(new RoundedBoxGeometry(isTop ? 0.515 : 0.485, isTop ? 0.065 : 0.047, isTop ? 1.54 : 1.48, 2, 0.009), shelfWood)
    // 层板变薄后仍让上表面承托原槽位，私人册子的标记中心无需移动。
    board.position.y = isTop ? y : y + 0.0065
    shelf.add(board)
  }
  const clothMap = fabricTexture()
  const bookMaterials = SHELF_BOOKS.map((book) => new THREE.MeshStandardMaterial({
    color: book.color, map: clothMap, roughness: 0.94, metalness: 0,
  }))
  const pageMap = makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#e7dfcb'
    ctx.fillRect(0, 0, w, h)
    for (let y = 3; y < h; y += 4) {
      ctx.fillStyle = `rgba(112,91,64,${0.07 + (y % 5) * 0.012})`
      ctx.fillRect(0, y, w, 0.7)
    }
  }, 64, 256)
  const paperMaterial = new THREE.MeshStandardMaterial({ map: pageMap, roughness: 1 })
  const spineLabels = SHELF_BOOKS.map((book) => book.title)
  const bookLabelMap = makeCanvasTexture((ctx, w, h) => {
    const labelWidth = w / spineLabels.length
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    spineLabels.forEach((title, index) => {
      const x = index * labelWidth
      const coverColor = new THREE.Color(SHELF_BOOKS[index]!.color)
      const luminance = 0.2126 * coverColor.r + 0.7152 * coverColor.g + 0.0722 * coverColor.b
      // 浅色布壳用深墨色，避免米白书名在暖光下融入封壳；共用同一张 atlas。
      ctx.fillStyle = luminance > 0.27 ? '#35483f' : '#eee7d4'
      ctx.fillRect(x + 32, 37, labelWidth - 64, 2)
      ctx.fillRect(x + 32, h - 79, labelWidth - 64, 2)
      const characters = Array.from(title)
      ctx.font = `500 ${Math.min(40, 310 / characters.length)}px "Microsoft YaHei", sans-serif`
      const step = Math.min(51, 330 / characters.length)
      characters.forEach((character, letter) => {
        ctx.fillText(character, x + labelWidth / 2, h * 0.46 + (letter - (characters.length - 1) / 2) * step)
      })
      ctx.font = '21px Georgia, serif'
      ctx.fillText(String(index + 1).padStart(2, '0'), x + labelWidth / 2, h - 45)
    })
  }, spineLabels.length * 128, 512)
  const bookLabelMaterial = new THREE.MeshStandardMaterial({
    map: bookLabelMap, alphaTest: 0.15, roughness: 0.96,
  })
  // 有节奏地聚成小组；私人册子保留原来的三处槽位和标记中心。
  const arrangements = [
    [[-0.53, 0.39, 0.112, 0.32, -0.045], [-0.365, 0.455, 0.122, 0.35, 0.018], [-0.19, 0.47, 0.155, 0.34, 0], [0.005, 0.415, 0.098, 0.315, -0.045], [0.15, 0.365, 0.12, 0.30, 0.025], [0.305, 0.435, 0.11, 0.345, 0.075]],
    [[-0.555, 0.4, 0.13, 0.34, 0.035], [-0.38, 0.47, 0.155, 0.34, 0], [-0.205, 0.365, 0.095, 0.30, -0.02], [-0.055, 0.425, 0.118, 0.33, -0.07]],
    [[-0.55, 0.405, 0.128, 0.33, 0.065], [-0.39, 0.445, 0.105, 0.345, 0.025], [-0.205, 0.42, 0.128, 0.325, -0.02], [0, 0.47, 0.155, 0.34, 0], [0.18, 0.385, 0.11, 0.31, -0.035], [0.34, 0.43, 0.122, 0.335, 0.045]],
  ]
  for (let row = 0; row < 3; row++) {
    for (let b = 0; b < 6; b++) {
      const volume = shelfBookAt(row, b)
      if (!volume) continue
      const section = volume.kind === 'journal' ? volume.id as keyof RoomDecor['journalBooks'] : undefined
      const [z, h, thickness, depth, lean] = arrangements[row]![b]! as [number, number, number, number, number]
      const labelIndex = SHELF_BOOKS.indexOf(volume)
      // 封壳与圆背合成一份几何，纸芯独立内缩；每册只需封壳、纸芯、书名三次绘制。
      const coverThickness = 0.008
      const coverParts = [-1, 1].map((sign) => new RoundedBoxGeometry(depth, h, coverThickness, 1, 0.003)
        .translate(0, 0, sign * (thickness - coverThickness) / 2))
      // 圆背侧面略收进封壳，避免两份不同 UV 的布纹表面共面闪烁。
      coverParts.push(new RoundedBoxGeometry(0.044, h, thickness - 0.001, 2, 0.014).translate(depth / 2 - 0.016, 0, 0))
      const coverGeometry = mergeGeometries(coverParts)!
      coverParts.forEach((part) => part.dispose())
      const book = new THREE.Mesh(coverGeometry, bookMaterials[labelIndex])
      book.name = section ? `nest-bookshelf-book-${section}` : `nest-bookshelf-book-${row}-${b}`
      book.userData = { interactive: true, kind: 'book', shelfBookId: volume.id, dynamic: true, ...(section ? { journalSection: section } : {}) }
      book.rotation.x = lean
      book.position.set(section ? 0.065 : 0.026 + (b % 3) * 0.007, levels[row]! + 0.03 + Math.cos(lean) * h / 2 + Math.abs(Math.sin(lean)) * thickness / 2, z + Math.sin(lean) * h / 2)
      book.castShadow = true
      shelf.add(book)
      const paperGeometry = new THREE.BoxGeometry(depth - 0.038, h - 0.021, thickness - coverThickness * 2 - 0.003)
      // 页线按纸张层叠方向投影，书顶与前口的细线能连续，不贴到封面上。
      const paperPositions = paperGeometry.getAttribute('position')
      const paperUv = paperGeometry.getAttribute('uv')
      for (let i = 0; i < paperUv.count; i++) {
        paperUv.setXY(i, paperPositions.getX(i) / depth + 0.5, paperPositions.getZ(i) / thickness + 0.5)
      }
      const pages = new THREE.Mesh(paperGeometry, paperMaterial)
      pages.name = `${book.name}-pages`
      pages.position.x = -0.008
      pages.userData = { ...book.userData }
      book.add(pages)
      const labelGeometry = new THREE.PlaneGeometry(thickness * 0.72, h * 0.86)
      const labelUv = labelGeometry.getAttribute('uv')
      for (let i = 0; i < labelUv.count; i++) {
        labelUv.setX(i, (labelUv.getX(i) + labelIndex) / spineLabels.length)
      }
      const label = new THREE.Mesh(labelGeometry, bookLabelMaterial)
      label.name = `${book.name}-label`
      label.userData = { ...book.userData }
      label.rotation.y = Math.PI / 2
      // 每册保留独立拾取身份；三本私人册子继续作为已有标记锚点。
      if (section) journalBooks[section] = book
      label.position.set(depth / 2 + 0.0065, 0, 0)
      book.add(label)
    }
  }
  // 留白处只放一对低矮书挡，保持中层的呼吸感和明确的书本轮廓。
  const bookendMaterial = mat(0x8c816b, 0.7)
  for (const z of [-0.66, 0.055]) {
    const bookend = new THREE.Mesh(new RoundedBoxGeometry(0.27, 0.19, 0.012, 1, 0.004), bookendMaterial)
    bookend.position.set(0.01, levels[1]! + 0.12, z)
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.012, 0.08), bookendMaterial)
    base.position.set(0.01, levels[1]! + 0.036, z + (z < 0 ? 0.034 : -0.034))
    shelf.add(bookend, base)
  }
  shelf.traverse((object) => {
    if (object instanceof THREE.Mesh) object.castShadow = object.receiveShadow = true
  })
  shelf.position.set(-3.66, 0.02, 1.34)
  g.add(shelf)
  const shelfPot = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.065, 0.14, 16), mat(0xa4b7b0))
  shelfPot.position.set(-3.66, 2.015, 0.86)
  const shelfLeaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 1), mat(0x678c70))
  shelfLeaf.position.set(-3.66, 2.16, 0.86)
  shelfLeaf.scale.set(1, 1.3, 1)
  g.add(shelfPot, shelfLeaf)

  const lamp = new THREE.Group()
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.055, 24), darkMetal)
  lampBase.position.y = 0.03
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.42, 12), darkMetal)
  pole.position.y = 0.74
  const lampShade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.29, 0.34, 24, 1, true),
    new THREE.MeshStandardMaterial({
      map: fabricTexture(), color: 0xe1dfcf, roughness: 0.94,
      side: THREE.DoubleSide, emissive: 0xffdfab, emissiveIntensity: 0.08,
    }),
  )
  lampShade.position.y = 1.55
  const lampLight = new THREE.PointLight(0xffe4be, 1.7, 4.2)
  lampLight.position.y = 1.49
  // A lit diffuser makes the existing switch legible even against warm room lights.
  // The scene drives its opacity from the same light intensity as the shade.
  const lampGlow = new THREE.Mesh(new THREE.CircleGeometry(0.272, 24), new THREE.MeshBasicMaterial({
    color: 0xffdfaa, side: THREE.DoubleSide, transparent: true, opacity: 0.55,
    depthWrite: false, toneMapped: false,
  }))
  lampGlow.rotation.x = Math.PI / 2
  lampGlow.position.y = 1.386
  lampGlow.userData.dynamic = true
  lampGlow.raycast = () => {}
  lamp.add(lampBase, pole, lampShade, lampLight, lampGlow)
  lamp.position.set(-2.75, 0.02, 2.0)
  const lampHit = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 16, 12),
    new THREE.MeshBasicMaterial({ visible: false }),
  )
  lampHit.position.y = 1.52
  lampHit.userData = { interactive: true, kind: 'lamp' }
  lampShade.userData = { interactive: true, kind: 'lamp', dynamic: true }
  lamp.add(lampHit)
  g.add(lamp)

  // 绿植：陶盆 + 接水盘 + 一圈向外张开的叶片。叶子单独记下静止角度，
  // 浇水（kind: plant）时由主循环把叶尖扶正、微微鼓起来。
  const plant = new THREE.Group()
  plant.name = 'nest-room-plant'
  const clay = mat(0xb5907a, 0.95)
  const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.178, 0.026, 20), clay)
  saucer.position.y = 0.013
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.16, 0.34, 20), clay)
  pot.position.y = 0.17
  // 盆沿做成圆滚的陶圈：原来的实心圆柱顶盖和土面正好同高，
  // 两个共面圆盘会 z-fighting，俯视时土面碎成放射状楔形。
  const potRim = new THREE.Mesh(new THREE.TorusGeometry(0.206, 0.016, 8, 24), mat(0xb08a74, 0.9))
  potRim.rotation.x = Math.PI / 2
  potRim.position.y = 0.336
  // 土面用薄圆柱而不是平面圆：底面塞进盆里，顶面比盆沿低一点，和大盘盖不共面。
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.024, 20), mat(0x514b3e, 0.98))
  soil.position.y = 0.336
  plant.add(saucer, pot, potRim, soil)
  const leafMat = mat(0x5f8372, 0.9)
  const stemMat = mat(0x5a6f55, 0.9)
  // 叶形轮廓：基部收窄、中段最宽、尖端收尖，挤出一点厚度再倒角，
  // 比拉长的球更像叶子，也有足够的受光面。
  const leafShape = new THREE.Shape()
  leafShape.moveTo(0, 0)
  leafShape.bezierCurveTo(0.078, 0.08, 0.096, 0.29, 0, 0.5)
  leafShape.bezierCurveTo(-0.096, 0.29, -0.078, 0.08, 0, 0)
  const leafGeometry = new THREE.ExtrudeGeometry(leafShape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 7,
  })
  leafGeometry.translate(0, 0, -0.004)
  // [绕 Y 的方位角, 向外倾倒角, 叶长, 叶宽]：错落摆一圈，避免所有叶子共面成一把扇子。
  const leafSpecs: Array<[number, number, number, number]> = [
    [0.0, 0.52, 0.6, 1],
    [1.2, 0.4, 0.52, 0.92],
    [2.45, 0.58, 0.48, 0.86],
    [3.65, 0.34, 0.56, 0.95],
    [4.85, 0.48, 0.44, 0.82],
    [5.75, 0.66, 0.34, 0.72],
  ]
  for (const [azimuth, tilt, length, width] of leafSpecs) {
    const pivot = new THREE.Group()
    pivot.rotation.y = azimuth
    const leaf = new THREE.Mesh(leafGeometry, leafMat)
    leaf.scale.set(width, length / 0.5, 1)
    leaf.position.y = 0.345
    leaf.rotation.z = -tilt
    leaf.userData.dynamic = true
    leaf.castShadow = true
    leaves.push(leaf)
    pivot.add(leaf)
    // 叶柄：从土面斜着接到叶片基部，让叶片看起来是长出来的而不是插在土里。
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.013, length * 0.42, 6), stemMat)
    stem.position.set(Math.sin(tilt) * length * 0.09, 0.33 + length * 0.2, 0)
    stem.rotation.z = -tilt * 0.85
    pivot.add(stem)
    plant.add(pivot)
  }
  // 中心的小茎节，收住所有叶柄的根部。
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.034, 0.07, 8), stemMat)
  crown.position.y = 0.37
  plant.add(crown)

  // 浇水壶：壶身 + 收口 + 提梁 + 斜出的壶嘴和莲蓬头。
  const can = new THREE.Group()
  can.name = 'nest-watering-can'
  const canMat = mat(0x8ea7a4, 0.42)
  const canBody = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.15, 18), canMat)
  canBody.position.y = 0.078
  const canNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.072, 0.04, 18), canMat)
  canNeck.position.y = 0.17
  const canHandle = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.008, 8, 20, Math.PI), canMat)
  canHandle.position.set(-0.018, 0.188, 0)
  const canSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.023, 0.17, 12), canMat)
  canSpout.position.set(0.106, 0.116, 0)
  canSpout.rotation.z = -0.95
  const canRose = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.019, 0.036, 16), canMat)
  canRose.position.set(0.178, 0.182, 0)
  canRose.rotation.z = -0.95
  const canRoseLip = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.005, 6, 18), mat(0x6f8481, 0.5))
  canRoseLip.position.copy(canRose.position)
  canRoseLip.rotation.set(Math.PI / 2, 0, -0.95)
  can.add(canBody, canNeck, canHandle, canSpout, canRose, canRoseLip)
  can.position.set(0.45, 0, 0.16)
  can.rotation.y = -0.55
  plant.add(can)

  // A real paper pinwheel tucked into the pot: every mesh keeps plant identity
  // and dynamic ownership, including the stem, after static batching.
  const pinwheelStick = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.45, 6), mat(0xc5ad85))
  pinwheelStick.position.set(-0.1, 0.54, 0.04)
  const pinwheel = new THREE.Group()
  pinwheel.name = 'nest-paper-pinwheel'
  pinwheel.position.set(-0.1, 0.76, 0.05)
  pinwheel.userData.turned = false
  const paperShape = new THREE.Shape()
  paperShape.moveTo(0, 0)
  paperShape.lineTo(0.035, 0.105)
  paperShape.lineTo(0.105, 0.07)
  paperShape.lineTo(0, 0)
  const paperGeometry = new THREE.ShapeGeometry(paperShape)
  const papers = [0xd0a38a, 0xa7bcb0].map((color) => new THREE.MeshStandardMaterial({
    color, roughness: 0.95, side: THREE.DoubleSide,
  }))
  for (let index = 0; index < 4; index++) {
    const blade = new THREE.Mesh(paperGeometry, papers[index % 2])
    blade.rotation.z = index * Math.PI / 2
    pinwheel.add(blade)
  }
  const pin = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), mat(0xe2cd91))
  pin.position.z = 0.012
  pinwheel.add(pin)
  for (const root of [pinwheel, pinwheelStick]) root.traverse((object) => {
    object.userData = { ...object.userData, dynamic: true }
    if (object instanceof THREE.Mesh) object.userData = { ...object.userData, interactive: true, kind: 'plant' }
  })
  plant.add(pinwheelStick, pinwheel)

  // 壶身随植物一起动，但会被并进静态批：盆必须留在组里当标记锚点。
  plant.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    object.castShadow = object.receiveShadow = true
    object.userData = { ...object.userData, interactive: true, kind: 'plant' }
  })
  pot.userData.dynamic = true
  plant.position.set(3.25, 0.02, 2.1)
  g.add(plant)

  // 单根弧形壁灯连接后墙，让剖面房间中灯具仍有明确支点。
  const pendant = new THREE.Group()
  const armPath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 3.02, -2.97),
    new THREE.Vector3(0, 3.02, -2.45),
    new THREE.Vector3(0, 3.02, -1.94),
    new THREE.Vector3(0, 2.83, -1.84),
  ])
  const arm = new THREE.Mesh(new THREE.TubeGeometry(armPath, 12, 0.018, 6, false), darkMetal)
  const mount = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.21, 0.055), darkMetal)
  mount.position.set(0, 2.98, -2.94)
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.065, 14, 10),
    new THREE.MeshStandardMaterial({ color: 0xffeed5, emissive: 0xffe4bc, emissiveIntensity: 0.7 }),
  )
  bulb.position.set(0, 2.68, -1.84)
  const shadeCap = new THREE.Mesh(
    new THREE.ConeGeometry(0.23, 0.18, 20, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x6c8279, roughness: 0.7, side: THREE.DoubleSide }),
  )
  shadeCap.position.set(0, 2.77, -1.84)
  pendant.add(arm, mount, bulb, shadeCap)
  pendant.position.x = -1.9
  g.add(pendant)
  const bulbHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: haloTexture(), color: 0xffe9c9, transparent: true, opacity: 0.17,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }))
  bulbHalo.position.set(-1.9, 2.68, -1.84)
  bulbHalo.scale.set(0.35, 0.35, 1)
  g.add(bulbHalo)
  const roomWarm = new THREE.PointLight(0xffead0, 1.95, 11)
  roomWarm.position.set(-1.4, 2.65, -0.6)
  roomWarm.castShadow = true
  roomWarm.shadow.mapSize.set(1024, 1024)
  roomWarm.shadow.bias = -0.002
  roomWarm.shadow.normalBias = 0.035
  roomWarm.shadow.camera.near = 0.2
  roomWarm.shadow.camera.far = 11
  g.add(roomWarm)

  const wirePoints: THREE.Vector3[] = []
  for (let i = 0; i <= 32; i++) {
    const x = -3.65 + (i / 32) * 7.3
    wirePoints.push(new THREE.Vector3(x, 3.02 - Math.sin((i / 32) * Math.PI) * 0.16, -2.9))
  }
  const wire = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(wirePoints),
    new THREE.LineBasicMaterial({ color: 0x68716b }),
  )
  g.add(wire)
  for (let i = 0; i < 13; i++) {
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.026, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xf9e5c8 }),
    )
    bulb.position.set(-3.65 + (i / 12) * 7.3, 2.995 - Math.sin((i / 12) * Math.PI) * 0.16, -2.9)
    g.add(bulb)
  }

  const cushion = new THREE.Mesh(
    new RoundedBoxGeometry(0.5, 0.16, 0.5, 3, 0.055),
    new THREE.MeshStandardMaterial({ color: 0xc39b91, roughness: 0.96, map: fabricTexture() }),
  )
  cushion.position.set(0.92, 0.1, 1.12)
  cushion.rotation.y = -0.25
  cushion.castShadow = true
  g.add(cushion)

  const dustGeo = new THREE.BufferGeometry()
  const positions = new Float32Array(36 * 3)
  for (let i = 0; i < 36; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 5.6
    positions[i * 3 + 1] = 0.8 + Math.random() * 1.8
    positions[i * 3 + 2] = (Math.random() - 0.5) * 3.8
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    color: 0xe5e7dd, size: 0.011, transparent: true, opacity: 0.16, depthWrite: false,
  }))
  dust.userData.dynamic = true
  g.add(dust)

  return {
    group: g,
    catWand,
    growth,
    fireGroup,
    firePlanes,
    fireLight,
    firePatch,
    fireHit,
    tvScreen,
    tvMaps,
    windowBase: winGlass,
    windowOverlay,
    windowPhaseMaps,
    windowWeather,
    seasonalProp,
    artwork: art,
    artworks,
    tvLight,
    lampLight,
    lampShade,
    lampGlow,
    plant,
    pinwheel,
    bookshelf: shelf,
    journalBooks,
    roomWarm,
    curtains,
    hourHand,
    minuteHand,
    leaves,
    dust,
    moonPatch,
  }
}
