import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {
  box,
  fabricTexture,
  firePatchTexture,
  flameTexture,
  haloTexture,
  makeCanvasTexture,
  moonPatchTexture,
  woodTexture,
} from './helpers'

function mat(color: number, roughness = 0.82): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.04 })
}

export interface RoomDecor {
  group: THREE.Group
  fireGroup: THREE.Group
  firePlanes: THREE.Sprite[]
  fireLight: THREE.PointLight
  firePatch: THREE.Mesh
  tvScreen: THREE.Mesh
  tvLight: THREE.PointLight
  lampLight: THREE.PointLight
  lampShade: THREE.Mesh
  hourHand: THREE.Mesh
  minuteHand: THREE.Mesh
  leaves: THREE.Mesh[]
  dust: THREE.Points
}

/** 屋内：壁炉（火光摇曳）/ 电视 / 壁画 / 挂钟 / 书架 / 台灯 / 吊灯 / 串灯 / 尘埃 */
export function buildRoomDecor(): RoomDecor {
  const g = new THREE.Group()
  const firePlanes: THREE.Sprite[] = []
  const fireGroup = new THREE.Group()
  const leaves: THREE.Mesh[] = []

  // 壁炉 + 火光（左墙，火口朝客厅）
  const fireplace = new THREE.Group()
  const fpBody = new THREE.Mesh(new RoundedBoxGeometry(1.5, 1.3, 0.5, 3, 0.05), mat(0x6e4a30))
  fpBody.castShadow = true
  fpBody.position.set(0, 0.65, 0)
  const fpHole = box(0.9, 0.7, 0.2, 0x1a0f08)
  fpHole.position.set(0, 0.42, 0.16)
  const fpMantel = box(1.7, 0.12, 0.6, 0xb98a5e)
  fpMantel.position.set(0, 1.36, 0)
  fireplace.add(fpBody, fpHole, fpMantel)
  // 火苗：泪滴贴图 Sprite（永远面向相机，任何角度都看得见火焰）
  const flameTex = flameTexture()
  const flameTints = [0xffffff, 0xffd27a, 0xff8c42]
  for (let i = 0; i < 3; i++) {
    const flame = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: flameTex,
        color: flameTints[i],
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    flame.position.set((i - 1) * 0.17, 0, 0.12 + i * 0.015)
    flame.scale.set(0.55, 0.62, 1)
    firePlanes.push(flame)
    fireGroup.add(flame)
  }
  fireGroup.position.set(0, 0.32, 0.3)
  fireplace.add(fireGroup)
  const fireLight = new THREE.PointLight(0xff9a4d, 2.6, 5.5)
  fireLight.position.set(0, 0.5, 0.55)
  fireplace.add(fireLight)
  // 火口可点击（点击火苗窜高）
  const fireHit = new THREE.Mesh(
    new THREE.BoxGeometry(1.0, 0.8, 0.3),
    new THREE.MeshBasicMaterial({ visible: false }),
  )
  fireHit.position.set(0, 0.45, 0.25)
  fireHit.userData = { interactive: true, kind: 'fire' }
  fireGroup.add(fireHit)
  // 火光在壁炉前地板上的摇曳光斑
  const firePatch = new THREE.Mesh(
    new THREE.PlaneGeometry(2.0, 1.3),
    new THREE.MeshBasicMaterial({
      map: firePatchTexture(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.5,
    }),
  )
  firePatch.rotation.x = -Math.PI / 2
  firePatch.position.set(-3.1, 0.016, -1.95)
  firePatch.renderOrder = 1
  g.add(firePatch)
  // 壁炉台摆件：相框、两支蜡烛、迷你盆栽
  const miniPhotoTex = makeCanvasTexture((ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h)
    grad.addColorStop(0, '#332457')
    grad.addColorStop(1, '#141a3e')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#fb7dc0'
    ctx.font = '600 46px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('T♥L', w / 2, h / 2)
  }, 128, 96)
  const photoPlate = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.18, 0.02, 2, 0.008), mat(0x4a3524, 0.6))
  photoPlate.position.set(-3.42, 1.6, -2.78)
  photoPlate.rotation.y = 0.3
  g.add(photoPlate)
  const photoFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.19, 0.14),
    new THREE.MeshBasicMaterial({ map: miniPhotoTex }),
  )
  photoFace.position.set(-3.37, 1.6, -2.743)
  photoFace.rotation.y = 0.3
  g.add(photoFace)
  const candleWax = new THREE.MeshStandardMaterial({ color: 0xf6ecd8, roughness: 0.6 })
  const candle = (x: number, z: number, h: number) => {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, h, 10), candleWax)
    stick.position.set(x, 1.49 + h / 2, z)
    g.add(stick)
    const fire = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: flameTex,
        color: 0xffcf8a,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    fire.position.set(x, 1.54 + h, z)
    fire.scale.set(0.09, 0.13, 1)
    g.add(fire)
  }
  candle(-2.86, -2.92, 0.15)
  candle(-2.72, -2.6, 0.1)
  const miniPot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.036, 0.075, 10),
    new THREE.MeshStandardMaterial({ color: 0xc96f4a, roughness: 0.85 }),
  )
  miniPot.position.set(-2.56, 1.528, -2.88)
  g.add(miniPot)
  const miniLeaf = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.055, 0),
    new THREE.MeshStandardMaterial({ color: 0x6cbf80, roughness: 0.8, flatShading: true }),
  )
  miniLeaf.position.set(-2.56, 1.6, -2.88)
  miniLeaf.scale.set(1, 1.4, 1)
  g.add(miniLeaf)
  fireplace.position.set(-3.1, 0.07, -2.75)
  g.add(fireplace)

  // 电视（背墙客厅段）+ 电视柜 + 摆件
  const tvBezel = new THREE.Mesh(new RoundedBoxGeometry(1.9, 1.1, 0.07, 2, 0.02), mat(0x15131f, 0.5))
  tvBezel.castShadow = true
  tvBezel.position.set(-0.9, 1.72, -2.96)
  const tvScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.76, 0.98),
    new THREE.MeshBasicMaterial({
      map: makeCanvasTexture((ctx, w, h) => {
        // 屏保：夜色山峦 + 月亮（静帧好看，开灯也不刺眼）
        const grad = ctx.createLinearGradient(0, 0, 0, h)
        grad.addColorStop(0, '#182048')
        grad.addColorStop(0.62, '#3d3a6e')
        grad.addColorStop(1, '#5c4a86')
        ctx.fillStyle = grad
        ctx.fillRect(0, 0, w, h)
        ctx.fillStyle = 'rgba(255,225,180,0.95)'
        ctx.beginPath()
        ctx.arc(w * 0.72, h * 0.3, 44, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = 'rgba(255,225,180,0.25)'
        ctx.beginPath()
        ctx.arc(w * 0.72, h * 0.3, 66, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#0a0e24'
        ctx.beginPath()
        ctx.moveTo(0, h * 0.72)
        ctx.lineTo(w * 0.24, h * 0.5)
        ctx.lineTo(w * 0.46, h * 0.68)
        ctx.lineTo(w * 0.68, h * 0.52)
        ctx.lineTo(w, h * 0.7)
        ctx.lineTo(w, h)
        ctx.lineTo(0, h)
        ctx.closePath()
        ctx.fill()
        ctx.fillStyle = '#fff'
        for (const [fx, fy, r] of [
          [0.09, 0.2, 4.6],
          [0.28, 0.12, 4],
          [0.47, 0.24, 5],
          [0.62, 0.15, 4],
          [0.9, 0.2, 4.4],
          [0.36, 0.38, 3.6],
          [0.18, 0.42, 3.4],
          [0.55, 0.4, 3.2],
        ]) {
          ctx.beginPath()
          ctx.arc(w * fx, h * fy, r, 0, Math.PI * 2)
          ctx.fill()
        }
      }, 640, 360),
    }),
  )
  tvScreen.position.set(-0.9, 1.72, -2.915)
  tvScreen.userData = { interactive: true, kind: 'tv' }
  const tvLight = new THREE.PointLight(0x8b9dff, 0, 4.2)
  tvLight.position.set(-0.9, 1.6, -2.5)
  g.add(tvBezel, tvScreen, tvLight)

  // 电视柜（低柜 + 机顶盒 + 小盆栽）
  const tvStand = new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.4, 0.42, 3, 0.05), mat(0x8a5c3a, 0.7))
  tvStand.position.set(-0.9, 0.28, -2.7)
  tvStand.castShadow = true
  tvStand.receiveShadow = true
  g.add(tvStand)
  const setTop = box(0.3, 0.055, 0.18, 0x15131f)
  setTop.position.set(-1.38, 0.51, -2.72)
  g.add(setTop)
  const vase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.075, 0.2, 10),
    new THREE.MeshStandardMaterial({ color: 0xd9e2f1, roughness: 0.4 }),
  )
  vase.position.set(-0.5, 0.58, -2.72)
  g.add(vase)
  const twig = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.09, 0),
    new THREE.MeshStandardMaterial({ color: 0x6cbf80, roughness: 0.8, flatShading: true }),
  )
  twig.position.set(-0.5, 0.76, -2.72)
  twig.scale.set(1, 1.5, 1)
  g.add(twig)

  // 窗户（背墙右段）：木框 + 十字棂 + 夜空月色
  const nightTex = makeCanvasTexture((ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h)
    grad.addColorStop(0, '#0a1030')
    grad.addColorStop(0.55, '#232052')
    grad.addColorStop(1, '#3d3268')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(255,230,180,0.95)'
    ctx.beginPath()
    ctx.arc(w * 0.68, h * 0.3, 26, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,230,180,0.22)'
    ctx.beginPath()
    ctx.arc(w * 0.68, h * 0.3, 42, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#fff'
    for (const [fx, fy, r] of [
      [0.15, 0.18, 3],
      [0.32, 0.4, 2.4],
      [0.5, 0.14, 3.2],
      [0.82, 0.55, 2.6],
      [0.2, 0.6, 2.2],
      [0.62, 0.42, 2],
    ]) {
      ctx.beginPath()
      ctx.arc(w * fx, h * fy, r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#0a0e24'
    ctx.beginPath()
    ctx.moveTo(0, h * 0.8)
    ctx.lineTo(w * 0.3, h * 0.62)
    ctx.lineTo(w * 0.62, h * 0.78)
    ctx.lineTo(w, h * 0.6)
    ctx.lineTo(w, h)
    ctx.lineTo(0, h)
    ctx.closePath()
    ctx.fill()
  }, 256, 320)
  const winFrame = new THREE.Mesh(new RoundedBoxGeometry(1.0, 1.3, 0.1, 2, 0.03), mat(0x6e4a30, 0.7))
  winFrame.position.set(2.4, 1.85, -2.98)
  g.add(winFrame)
  const winGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.8, 1.12),
    new THREE.MeshBasicMaterial({ map: nightTex }),
  )
  winGlass.position.set(2.4, 1.85, -2.92)
  g.add(winGlass)
  const mullV = box(0.04, 1.12, 0.03, 0x6e4a30)
  mullV.position.set(2.4, 1.85, -2.91)
  g.add(mullV)
  const mullH = box(0.8, 0.04, 0.03, 0x6e4a30)
  mullH.position.set(2.4, 1.85, -2.91)
  g.add(mullH)
  // 地板上的月光斑
  const moonPatch = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 1.1),
    new THREE.MeshBasicMaterial({ map: moonPatchTexture(), transparent: true, depthWrite: false, opacity: 0.55 }),
  )
  moonPatch.rotation.x = -Math.PI / 2
  moonPatch.rotation.z = -0.3
  moonPatch.position.set(2.4, 0.013, -1.55)
  moonPatch.renderOrder = 1
  g.add(moonPatch)

  // 窗帘：两侧褶皱帘 + 金属帘杆
  const curtainMat = new THREE.MeshStandardMaterial({ map: fabricTexture(), color: 0xe8d5b5, roughness: 0.95 })
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const fold = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 1.45, 8), curtainMat)
      fold.position.set(2.4 + side * (0.53 + i * 0.058), 1.93, -2.9)
      fold.castShadow = true
      g.add(fold)
    }
  }
  const rodMat = new THREE.MeshStandardMaterial({ color: 0x8a7a5a, roughness: 0.35, metalness: 0.5 })
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.62, 8), rodMat)
  rod.rotation.z = Math.PI / 2
  rod.position.set(2.4, 2.7, -2.9)
  g.add(rod)
  for (const side of [-1, 1]) {
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), rodMat)
    finial.position.set(2.4 + side * 0.82, 2.7, -2.9)
    g.add(finial)
  }

  // 门（右墙）：门板 + 门框 + 把手
  const doorPanel = new THREE.Mesh(
    new RoundedBoxGeometry(0.07, 2.0, 0.88, 2, 0.015),
    new THREE.MeshStandardMaterial({ map: woodTexture('#9a6a42', '#7a5230'), roughness: 0.75 }),
  )
  doorPanel.position.set(3.98, 1.03, 1.5)
  g.add(doorPanel)
  const jambTop = box(0.1, 0.1, 1.04, 0x5e4028)
  jambTop.position.set(3.97, 2.1, 1.5)
  const jambL = box(0.1, 2.14, 0.1, 0x5e4028)
  jambL.position.set(3.97, 1.05, 0.99)
  const jambR = jambL.clone()
  jambR.position.z = 2.01
  g.add(jambTop, jambL, jambR)
  for (const yy of [1.48, 0.72]) {
    const groove = new THREE.Mesh(
      new THREE.BoxGeometry(0.015, 0.52, 0.68),
      new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.8 }),
    )
    groove.position.set(3.935, yy, 1.5)
    g.add(groove)
  }
  const knob = new THREE.Mesh(
    new THREE.SphereGeometry(0.038, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xc9a86a, roughness: 0.3, metalness: 0.6 }),
  )
  knob.position.set(3.92, 1.02, 1.18)
  g.add(knob)

  // 壁画：星空 + T♥L（512 级纹理重绘，星云/月亮/山脊）
  const starArtTex = makeCanvasTexture((ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h)
    grad.addColorStop(0, '#141a3e')
    grad.addColorStop(0.6, '#312558')
    grad.addColorStop(1, '#1b1536')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
    const neb = ctx.createRadialGradient(w * 0.68, h * 0.32, 4, w * 0.68, h * 0.32, w * 0.42)
    neb.addColorStop(0, 'rgba(236,120,180,0.32)')
    neb.addColorStop(1, 'rgba(236,120,180,0)')
    ctx.fillStyle = neb
    ctx.fillRect(0, 0, w, h)
    const neb2 = ctx.createRadialGradient(w * 0.24, h * 0.6, 4, w * 0.24, h * 0.6, w * 0.34)
    neb2.addColorStop(0, 'rgba(120,140,255,0.28)')
    neb2.addColorStop(1, 'rgba(120,140,255,0)')
    ctx.fillStyle = neb2
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#ffe6b8'
    ctx.beginPath()
    ctx.arc(w * 0.2, h * 0.24, 22, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#141a3e'
    ctx.beginPath()
    ctx.arc(w * 0.2 - 10, h * 0.24 - 6, 19, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#fff'
    for (const [fx, fy, r] of [
      [0.16, 0.12, 3.4],
      [0.36, 0.2, 2.6],
      [0.55, 0.1, 3],
      [0.72, 0.55, 2.4],
      [0.46, 0.38, 2.2],
      [0.12, 0.32, 2.6],
      [0.82, 0.14, 2.8],
      [0.3, 0.52, 2.2],
      [0.6, 0.5, 2.4],
      [0.78, 0.44, 2],
    ]) {
      ctx.beginPath()
      ctx.arc(w * fx, h * fy, r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#0c0a1e'
    ctx.beginPath()
    ctx.moveTo(0, h * 0.82)
    ctx.lineTo(w * 0.22, h * 0.64)
    ctx.lineTo(w * 0.5, h * 0.78)
    ctx.lineTo(w * 0.74, h * 0.6)
    ctx.lineTo(w, h * 0.76)
    ctx.lineTo(w, h)
    ctx.lineTo(0, h)
    ctx.closePath()
    ctx.fill()
  }, 512, 384)
  const starArtPlate = new THREE.Mesh(new RoundedBoxGeometry(1.02, 0.78, 0.02, 2, 0.008), mat(0x4a3524, 0.6))
  starArtPlate.position.set(0.55, 1.9, -2.977)
  g.add(starArtPlate)
  const starArt = new THREE.Mesh(
    new THREE.PlaneGeometry(0.92, 0.68),
    new THREE.MeshStandardMaterial({ map: starArtTex, roughness: 0.9 }),
  )
  starArt.position.set(0.55, 1.9, -2.958)
  starArt.rotation.z = 0.015
  starArt.userData = { interactive: true, kind: 'art' }
  g.add(starArt)

  const heartArtTex = makeCanvasTexture((ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h)
    grad.addColorStop(0, '#332457')
    grad.addColorStop(1, '#141a3e')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.shadowColor = 'rgba(251,125,192,0.75)'
    ctx.shadowBlur = 30
    ctx.font = '600 128px system-ui, sans-serif'
    ctx.fillStyle = '#fb7dc0'
    ctx.fillText('T ♥ L', w / 2, h / 2)
    ctx.shadowBlur = 0
    ctx.fillStyle = 'rgba(255,255,255,0.85)'
    for (const [x, y, r] of [
      [72, 84, 4],
      [444, 104, 3],
      [92, 424, 3],
      [432, 412, 4],
    ]) {
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
  }, 512, 512)
  const heartArtPlate = new THREE.Mesh(new RoundedBoxGeometry(0.8, 0.8, 0.02, 2, 0.008), mat(0x4a3524, 0.6))
  heartArtPlate.position.set(-3.1, 2.06, -2.977)
  g.add(heartArtPlate)
  const heartArt = new THREE.Mesh(
    new THREE.PlaneGeometry(0.7, 0.7),
    new THREE.MeshStandardMaterial({ map: heartArtTex, roughness: 0.9 }),
  )
  // T♥L 画挂在壁炉上方（点击会晃）
  heartArt.position.set(-3.1, 2.06, -2.958)
  heartArt.userData = { interactive: true, kind: 'art' }
  g.add(heartArt)

  // 挂钟（真走时）
  const clockTex = makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#f6f1e4'
    ctx.beginPath()
    ctx.arc(w / 2, h / 2, w / 2 - 10, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#3a3358'
    ctx.lineWidth = 14
    ctx.stroke()
    ctx.fillStyle = '#3a3358'
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      ctx.beginPath()
      ctx.arc(w / 2 + Math.sin(a) * (w / 2 - 52), h / 2 - Math.cos(a) * (h / 2 - 52), i % 3 === 0 ? 10 : 5, 0, Math.PI * 2)
      ctx.fill()
    }
  }, 512, 512)
  const clockFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.34, 32),
    new THREE.MeshStandardMaterial({ map: clockTex, roughness: 0.6 }),
  )
  clockFace.position.set(1.5, 2.05, -2.985)
  g.add(clockFace)
  const hourHand = new THREE.Mesh(
    new THREE.BoxGeometry(0.035, 0.17, 0.015),
    new THREE.MeshBasicMaterial({ color: 0x2c2850 }),
  )
  const minuteHand = new THREE.Mesh(
    new THREE.BoxGeometry(0.022, 0.25, 0.015),
    new THREE.MeshBasicMaterial({ color: 0x2c2850 }),
  )
  hourHand.position.set(1.5, 2.05, -2.975)
  minuteHand.position.set(1.5, 2.05, -2.965)
  g.add(hourHand, minuteHand)

  // 书架（左墙前段）+ 彩色书
  const shelf = new THREE.Group()
  const shelfBody = new THREE.Mesh(new RoundedBoxGeometry(0.34, 1.9, 1.5, 3, 0.04), mat(0x9e6a42))
  shelfBody.castShadow = true
  shelfBody.receiveShadow = true
  shelfBody.position.y = 0.95
  shelf.add(shelfBody)
  const bookColors = [0xd946ef, 0x818cf8, 0xf472b6, 0x34d399, 0xfbbf24, 0x60a5fa, 0xe879f9]
  for (let row = 0; row < 3; row++) {
    for (let b = 0; b < 6; b++) {
      if ((row * 6 + b) % 7 === 3) continue
      const book = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.4, 0.16),
        new THREE.MeshStandardMaterial({ color: bookColors[(row * 6 + b) % bookColors.length], roughness: 0.75 }),
      )
      book.position.set(0.2, 0.42 + row * 0.52, -0.55 + b * 0.21)
      book.castShadow = true
      shelf.add(book)
    }
  }
  shelf.position.set(-3.55, 0.07, 1.6)
  g.add(shelf)
  // 书架顶摆件：小盆栽 + 斜靠相框
  const shelfPot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.036, 0.075, 10),
    new THREE.MeshStandardMaterial({ color: 0xc96f4a, roughness: 0.85 }),
  )
  shelfPot.position.set(-3.55, 2.04, 1.15)
  g.add(shelfPot)
  const shelfLeaf = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.055, 0),
    new THREE.MeshStandardMaterial({ color: 0x6cbf80, roughness: 0.8, flatShading: true }),
  )
  shelfLeaf.position.set(-3.55, 2.11, 1.15)
  shelfLeaf.scale.set(1, 1.4, 1)
  g.add(shelfLeaf)
  const shelfFrame = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.15, 0.02, 2, 0.008), mat(0x4a3524, 0.6))
  shelfFrame.position.set(-3.55, 2.06, 2.05)
  shelfFrame.rotation.x = -0.12
  g.add(shelfFrame)

  // 落地灯（沙发旁）
  const lamp = new THREE.Group()
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.045, 1.5, 10),
    new THREE.MeshStandardMaterial({ color: 0xc9b28a, roughness: 0.5 }),
  )
  pole.position.y = 0.75
  const lampShade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.26, 0.34, 16, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xf6d794, roughness: 0.7, side: THREE.DoubleSide }),
  )
  lampShade.position.y = 1.52
  const lampLight = new THREE.PointLight(0xffd9a0, 2.8, 4.6)
  lampLight.position.y = 1.44
  lamp.add(pole, lampShade, lampLight)
  lamp.position.set(-2.75, 0.07, 2.0)
  const lampHit = new THREE.Mesh(
    new THREE.SphereGeometry(0.34),
    new THREE.MeshBasicMaterial({ visible: false }),
  )
  lampHit.position.y = 1.25
  lampHit.userData = { interactive: true, kind: 'lamp' }
  lamp.add(lampHit)
  g.add(lamp)

  // 绿植（右后角）
  const plant = new THREE.Group()
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.11, 0.28, 12),
    new THREE.MeshStandardMaterial({ color: 0xc96f4a, roughness: 0.85 }),
  )
  pot.position.y = 0.14
  plant.add(pot)
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x6cbf80, roughness: 0.8 })
  for (const [lx, s, r] of [
    [-0.06, 0.34, -0.4],
    [0.02, 0.46, 0],
    [0.09, 0.32, 0.5],
  ]) {
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 0), leafMat)
    leaf.position.set(lx, 0.32 + s * 0.55, 0)
    leaf.scale.set(1, s / 0.3, 1)
    leaf.rotation.z = r
    leaf.castShadow = true
    leaves.push(leaf)
    plant.add(leaf)
  }
  plant.position.set(3.3, 0.07, 2.3)
  g.add(plant)

  // 吊灯 + 主暖光
  const pendant = new THREE.Group()
  const cord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 0.9, 6),
    new THREE.MeshBasicMaterial({ color: 0x1a1830 }),
  )
  cord.position.y = 3.0
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 14, 12),
    new THREE.MeshStandardMaterial({ color: 0xffe9c0, emissive: 0xffd9a0, emissiveIntensity: 1.6 }),
  )
  bulb.position.y = 2.5
  const shadeCap = new THREE.Mesh(
    new THREE.ConeGeometry(0.3, 0.24, 16, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x2c2850, roughness: 0.6, side: THREE.DoubleSide }),
  )
  shadeCap.position.y = 2.62
  pendant.add(cord, bulb, shadeCap)
  pendant.position.set(-0.3, 0, 0.2)
  g.add(pendant)
  // 吊灯光晕
  const bulbHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTexture(),
      color: 0xffe0b0,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  )
  bulbHalo.position.set(-0.3, 2.5, 0.2)
  bulbHalo.scale.set(0.95, 0.95, 1)
  g.add(bulbHalo)
  const roomWarm = new THREE.PointLight(0xffd9b0, 1.6, 9)
  roomWarm.position.set(-0.3, 2.45, 0.2)
  // 主暖光开软阴影：家具在地面/墙面上投出真实影子
  roomWarm.castShadow = true
  roomWarm.shadow.mapSize.set(1024, 1024)
  roomWarm.shadow.bias = -0.006
  roomWarm.shadow.camera.near = 0.4
  roomWarm.shadow.camera.far = 11
  g.add(roomWarm)

  // 串灯（沿背墙一排暖光小球）
  const stringLights = new THREE.Group()
  for (let i = 0; i < 12; i++) {
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.035, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffd9a0 }),
    )
    bulb.position.set(-3.4 + i * 0.62, 2.86 + Math.sin(i * 1.1) * 0.06, -2.94)
    stringLights.add(bulb)
  }
  g.add(stringLights)

  // 落地枕（圆角软垫，放地毯边）
  const cushion1 = new THREE.Mesh(
    new RoundedBoxGeometry(0.55, 0.18, 0.55, 3, 0.06),
    mat(0xf2c99a, 0.95),
  )
  cushion1.position.set(0.45, 0.1, 0.95)
  cushion1.rotation.y = 0.5
  cushion1.castShadow = true
  g.add(cushion1)
  const cushion2 = new THREE.Mesh(
    new RoundedBoxGeometry(0.5, 0.16, 0.5, 3, 0.055),
    mat(0xf0a5c0, 0.95),
  )
  cushion2.position.set(0.95, 0.09, 0.65)
  cushion2.rotation.y = -0.25
  cushion2.castShadow = true
  g.add(cushion2)

  // 尘埃粒子
  const dustGeo = new THREE.BufferGeometry()
  const dustCount = 70
  const positions = new Float32Array(dustCount * 3)
  for (let i = 0; i < dustCount; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 5.6
    positions[i * 3 + 1] = 0.8 + Math.random() * 2.0
    positions[i * 3 + 2] = (Math.random() - 0.5) * 3.8
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  const dustMat = new THREE.PointsMaterial({
    color: 0xffe9c0,
    size: 0.016,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  })
  const dust = new THREE.Points(dustGeo, dustMat)
  g.add(dust)

  return {
    group: g,
    fireGroup,
    firePlanes,
    fireLight,
    firePatch,
    tvScreen,
    tvLight,
    lampLight,
    lampShade,
    hourHand,
    minuteHand,
    leaves,
    dust,
  }
}
