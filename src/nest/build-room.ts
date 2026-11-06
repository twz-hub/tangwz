import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { buildCat, type CatQuality } from './build-cat.ts'
import {
  box,
  fabricTexture,
  makeCanvasTexture,
  plasterTexture,
  shadowBlobTexture,
  woodTexture,
  yarnTexture,
} from './helpers.ts'

function mat(color: number, roughness = 0.82): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 })
}

export interface RoomCore {
  group: THREE.Group
  enclosure: THREE.Group
  obstacles: THREE.Box3[]
  cat: THREE.Group
  catHead: THREE.Mesh
  catTail: THREE.Mesh
  catEyes: THREE.Group[]
  catPaw: THREE.Group
  catEars: THREE.Mesh[]
  teaGroup: THREE.Group
  teaSteam: THREE.Points
  bookCover: THREE.Group
  yarn: THREE.Mesh
  sofa: THREE.Group
}

/** 微缩剖面与完整室内共用陈设，客厅右侧保留步行通道。 */
export function buildRoom(catQuality: CatQuality = 'high'): RoomCore {
  const g = new THREE.Group()
  const fabric = fabricTexture()
  const fab = (color: number) => new THREE.MeshStandardMaterial({
    color, roughness: 0.96, map: fabric,
  })
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(8.12, 0.24, 6.12),
    new THREE.MeshStandardMaterial({ map: woodTexture('#c2aa88', '#968266'), roughness: 0.9 }),
  )
  floor.position.y = -0.12
  floor.receiveShadow = true
  g.add(floor)
  const foundation = new THREE.Mesh(
    new RoundedBoxGeometry(8.22, 0.16, 6.22, 2, 0.045),
    mat(0x697c78),
  )
  foundation.position.y = -0.30
  g.add(foundation)

  const plaster = plasterTexture()
  const wallBack = new THREE.Mesh(
    new THREE.BoxGeometry(8.12, 3.2, 0.16),
    new THREE.MeshStandardMaterial({ map: plaster, color: 0xe1e9e5, roughness: 0.95 }),
  )
  wallBack.position.set(0, 1.53, -3.07)
  const wallLeft = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 3.2, 6.12),
    new THREE.MeshStandardMaterial({ map: plaster, color: 0xc1d1ca, roughness: 0.95 }),
  )
  wallLeft.position.set(-4.07, 1.53, 0)
  wallBack.receiveShadow = wallLeft.receiveShadow = true
  g.add(wallBack, wallLeft)

  const trim = mat(0xe1e5da)
  for (const [w, h, d, x, y, z] of [
    [8.12, 0.12, 0.06, 0, 0.06, -2.96],
    [0.06, 0.12, 6.12, -3.96, 0.06, 0],
    [8.2, 0.06, 0.22, 0, 3.15, -3.07],
    [0.22, 0.06, 6.2, -4.07, 3.15, 0],
    [0.06, 3.2, 0.19, -3.97, 1.53, 3.0],
  ]) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), trim)
    edge.position.set(x, y, z)
    g.add(edge)
  }

  const enclosure = new THREE.Group()
  enclosure.name = 'nest-room-enclosure'
  enclosure.visible = false
  const rightWall = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 3.2, 6.12),
    new THREE.MeshStandardMaterial({ map: plaster, color: 0xd0ddd6, roughness: 0.95 }),
  )
  rightWall.position.set(4.07, 1.53, 0)
  const frontWall = new THREE.Mesh(
    new THREE.BoxGeometry(8.12, 3.2, 0.16),
    new THREE.MeshStandardMaterial({ map: plaster, color: 0xe1e9e5, roughness: 0.95 }),
  )
  frontWall.position.set(0, 1.53, 3.07)
  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(8.12, 0.14, 6.12), mat(0xe6ebe3, 0.96))
  ceiling.position.y = 3.2
  enclosure.add(rightWall, frontWall, ceiling)
  for (const [w, h, d, x, y, z] of [
    [8.12, 0.12, 0.06, 0, 0.06, 2.96],
    [0.06, 0.12, 6.12, 3.96, 0.06, 0],
    [8.12, 0.07, 0.12, 0, 3.095, 2.96],
    [0.12, 0.07, 6.12, 3.96, 3.095, 0],
  ]) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), trim)
    edge.position.set(x, y, z)
    enclosure.add(edge)
  }
  const door = new THREE.Mesh(
    new RoundedBoxGeometry(0.98, 2.24, 0.06, 2, 0.012),
    new THREE.MeshStandardMaterial({ map: woodTexture('#b7a691', '#a18f78'), roughness: 0.86 }),
  )
  door.position.set(1.1, 1.12, 2.95)
  door.name = 'nest-exit-door'
  door.userData = { interactive: true, kind: 'door' }
  enclosure.add(door)
  for (const x of [0.54, 1.66]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.085, 2.34, 0.12), trim)
    frame.position.set(x, 1.17, 2.92)
    enclosure.add(frame)
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.205, 0.085, 0.12), trim)
  lintel.position.set(1.1, 2.3, 2.92)
  enclosure.add(lintel)
  for (const [y, h] of [[0.63, 0.78], [1.7, 0.6]]) {
    const panel = new THREE.Mesh(new RoundedBoxGeometry(0.73, h, 0.018, 2, 0.008), mat(0xc5b6a2))
    panel.position.set(1.1, y, 2.91)
    panel.userData = { interactive: true, kind: 'door' }
    enclosure.add(panel)
  }
  const doorKnob = new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 12), mat(0x717d76, 0.4))
  doorKnob.position.set(1.45, 1.06, 2.865)
  doorKnob.userData = { interactive: true, kind: 'door' }
  enclosure.add(doorKnob)

  // 门上方的小窗户——透过它看到外面的院子
  const doorWindow = new THREE.Mesh(
    new RoundedBoxGeometry(0.6, 0.4, 0.08, 2, 0.015),
    new THREE.MeshStandardMaterial({
      color: 0x8ba19f,
      roughness: 0.15,
      metalness: 0.05,
      emissive: 0x1a3a38,
      emissiveIntensity: 0.3,
    }),
  )
  doorWindow.position.set(1.1, 2.0, 2.87)
  doorWindow.userData = { interactive: true, kind: 'door', dynamic: false }
  enclosure.add(doorWindow)
enclosure.traverse((object) => {
    if (object instanceof THREE.Mesh) object.receiveShadow = true
  })
  g.add(enclosure)

  const shadow = shadowBlobTexture()
  const contact = (w: number, d: number, x: number, z: number, y = 0.012) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false, opacity: 0.65 }),
    )
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(x, y, z)
    g.add(mesh)
  }
  contact(3.2, 1.4, -0.86, 1.55, 0.05)
  contact(1.9, 1.3, -0.86, -0.18, 0.05)
  contact(1.9, 2.8, 3, -1.7)
  contact(0.7, 1.8, -3.55, 1.6)
  contact(0.7, 0.7, -2.75, 2)
  contact(1.9, 0.9, -3.1, -2.72)
  contact(0.7, 0.7, 3.7, -2.55)
  contact(2.0, 0.9, -0.9, -2.72)

  const rugMap = makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#d6dcd3'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#a3b6ae'
    ctx.lineWidth = 9
    ctx.strokeRect(23, 23, w - 46, h - 46)
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'
    ctx.lineWidth = 2
    ctx.strokeRect(38, 38, w - 76, h - 76)
    for (let y = 0; y < h; y += 4) {
      ctx.fillStyle = 'rgba(49,72,63,0.035)'
      ctx.fillRect(0, y, w, 1)
    }
  }, 512, 512)
  const rug = new THREE.Mesh(
    new RoundedBoxGeometry(3.35, 0.035, 3.1, 3, 0.015),
    new THREE.MeshStandardMaterial({ map: rugMap, roughness: 1 }),
  )
  function paintSnowPeaks(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const polygon = (color: string, points: number[][]) => {
      ctx.fillStyle = color
      ctx.beginPath()
      points.forEach(([x, y], i) => i ? ctx.lineTo(x! * w, y! * h) : ctx.moveTo(x! * w, y! * h))
      ctx.closePath()
      ctx.fill()
    }
    // Broad snowfields and fractured shaded ridges read clearly through the window.
    for (const [peak, height, width] of [[0.17, 0.35, 0.3], [0.78, 0.29, 0.38], [0.46, 0.13, 0.4]]) {
      const x = peak!, y = height!, r = width!
      polygon('#657d90', [[x-r,1],[x-r*0.42,y+0.28],[x,y],[x+r*0.35,y+0.23],[x+r,1]])
      polygon('#f7fbff', [[x-r*0.65,y+0.48],[x-r*0.42,y+0.28],[x,y],[x+r*0.35,y+0.23],[x+r*0.62,y+0.48],[x+r*0.26,y+0.36],[x+r*0.13,y+0.52],[x-r*0.08,y+0.35],[x-r*0.25,y+0.48],[x-r*0.35,y+0.37]])
      polygon('#adc6da', [[x,y],[x+r*0.35,y+0.23],[x+r*0.62,y+0.48],[x+r*0.26,y+0.36],[x+r*0.13,y+0.52],[x+r*0.04,y+0.24]])
      polygon('#e5eff7', [[x-r*0.08,y+0.35],[x-r*0.25,y+0.48],[x-r*0.56,0.93],[x-r*0.28,0.75]])
    }
    polygon('#405f68', [[0,0.91],[0.14,0.84],[0.31,0.92],[0.55,0.85],[0.8,0.93],[1,0.83],[1,1],[0,1]])
  }
  rug.position.set(-0.86, 0.025, 0.35)
  rug.receiveShadow = true
  g.add(rug)

  const sofa = new THREE.Group()
  sofa.name = 'nest-sofa'
  const sofaBase = new THREE.Mesh(new RoundedBoxGeometry(2.4, 0.28, 1.0, 3, 0.07), fab(0x739a8d))
  sofaBase.position.y = 0.28
  const sofaBack = new THREE.Mesh(new RoundedBoxGeometry(2.4, 0.64, 0.26, 3, 0.08), fab(0x87ac9e))
  sofaBack.position.set(0, 0.67, -0.4)
  const armL = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.5, 1.0, 3, 0.075), fab(0x85aa9c))
  armL.position.set(-1.30, 0.42, 0)
  const armR = armL.clone()
  armR.position.x = 1.30
  const cushL = new THREE.Mesh(new RoundedBoxGeometry(1.07, 0.16, 0.84, 3, 0.06), fab(0x9cbbac))
  cushL.position.set(-0.55, 0.50, 0.06)
  const cushR = cushL.clone()
  cushR.position.x = 0.55
  const pillowA = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.37, 0.15, 3, 0.055), fab(0xd9a18e))
  pillowA.position.set(-0.78, 0.76, -0.18)
  pillowA.rotation.z = 0.14
  const pillowB = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.35, 0.15, 3, 0.05), fab(0xe7e9df))
  pillowB.position.set(0.72, 0.75, -0.18)
  pillowB.rotation.z = -0.12
  const sofaThrow = new THREE.Mesh(new RoundedBoxGeometry(0.29, 0.045, 0.62, 3, 0.015), fab(0x9eb9ca))
  sofaThrow.position.set(-1.3, 0.685, 0.08)
  sofa.add(sofaBase, sofaBack, armL, armR, cushL, cushR, pillowA, pillowB, sofaThrow)
  const sofaPiping = mat(0x5f8177, 0.9)
  const backPiping = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.LineCurve3(
      new THREE.Vector3(-1.08, 0.95, -0.52),
      new THREE.Vector3(1.08, 0.95, -0.52),
    ), 12, 0.0045, 8, false),
    sofaPiping,
  )
  const armPiping = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.63, -0.38),
    new THREE.Vector3(0, 0.63, 0.36),
    new THREE.Vector3(0, 0.59, 0.425),
    new THREE.Vector3(0, 0.3, 0.425),
  ])
  for (const x of [-1.42, 1.42]) {
    const piping = new THREE.Mesh(new THREE.TubeGeometry(armPiping, 32, 0.004, 8, false), sofaPiping)
    piping.position.x = x
    sofa.add(piping)
  }
  const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 8), sofaPiping)
  for (const x of [-0.68, 0, 0.68]) {
    const button = tuft.clone()
    button.position.set(x, 0.73, -0.268)
    button.scale.z = 0.45
    sofa.add(button)
  }
  sofa.add(backPiping)
  const cushionSeam = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.46, 0, -0.405),
    new THREE.Vector3(0.46, 0, -0.405),
    new THREE.Vector3(0.52, 0, -0.345),
    new THREE.Vector3(0.52, 0, 0.345),
    new THREE.Vector3(0.46, 0, 0.405),
    new THREE.Vector3(-0.46, 0, 0.405),
    new THREE.Vector3(-0.52, 0, 0.345),
    new THREE.Vector3(-0.52, 0, -0.345),
  ], true, 'catmullrom', 0.05), 48, 0.0035, 4, true)
  const seamMaterial = mat(0x78998b)
  for (const x of [-0.55, 0.55]) {
    const seam = new THREE.Mesh(cushionSeam, seamMaterial)
    seam.position.set(x, 0.55, 0.06)
    sofa.add(seam)
  }
  const legMat = mat(0x6f6555)
  for (const x of [-1.08, 1.08]) {
    for (const z of [-0.32, 0.32]) {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.027, 0.16, 10), legMat)
      foot.position.set(x, 0.08, z)
      sofa.add(foot)
    }
  }
  sofa.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    object.castShadow = object.receiveShadow = true
    object.userData = { interactive: true, kind: 'sofa' }
  })
  sofa.position.set(-0.86, 0.02, 1.55)
  sofa.rotation.y = Math.PI
  g.add(sofa)

  const { group: cat, head: catHead, tail, eyes: catEyes, paw: catPaw, ears: catEars } = buildCat(catQuality)
  cat.position.set(-0.3, 0.59, 0.06)
  sofa.add(cat)

  // 桌面小物全部使用桌子的局部坐标，移动桌子时不会悬空或陷入台面。
  const table = new THREE.Group()
  table.name = 'nest-coffee-table'
  const tableWood = new THREE.MeshStandardMaterial({
    map: makeCanvasTexture((ctx, w, h) => {
      ctx.fillStyle = '#c7b296'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 110; i++) {
        const y = i * h / 110
        const curve = Math.sin(i * 0.27) * 8
        ctx.strokeStyle = i % 4 === 0 ? 'rgba(102,77,49,0.1)' : 'rgba(102,77,49,0.055)'
        ctx.lineWidth = i % 3 === 0 ? 1.2 : 0.6
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.bezierCurveTo(w * 0.24, y + curve, w * 0.72, y - curve * 0.6, w, y + Math.sin(i) * 2)
        ctx.stroke()
      }
    }, 1024, 512),
    roughness: 0.76,
  })
  const tableTop = new THREE.Mesh(new RoundedBoxGeometry(1.4, 0.10, 0.82, 3, 0.045), tableWood)
  tableTop.position.y = 0.49
  table.add(tableTop)
  const tableApron = tableWood.clone()
  tableApron.color.setHex(0xd8bba1)
  tableApron.roughness = 0.82
  for (const [w, d, x, z] of [
    [1.06, 0.045, 0, -0.34],
    [1.06, 0.045, 0, 0.34],
    [0.045, 0.55, -0.57, 0],
    [0.045, 0.55, 0.57, 0],
  ] as const) {
    const rail = new THREE.Mesh(new RoundedBoxGeometry(w, 0.075, d, 2, 0.012), tableApron)
    rail.position.set(x, 0.38, z)
    table.add(rail)
  }
  for (const x of [-0.51, 0.51]) {
    for (const z of [-0.26, 0.26]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.025, 0.44, 10), legMat)
      leg.position.set(x, 0.22, z)
      table.add(leg)
    }
  }
  const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.022, 64), mat(0x879e96, 0.55))
  tray.position.set(0.23, 0.551, 0.02)
  tray.userData = { interactive: true, kind: 'tea' }
  const trayRim = new THREE.Mesh(new THREE.TorusGeometry(0.163, 0.009, 12, 64), mat(0x6f8d84, 0.58))
  trayRim.rotation.x = Math.PI / 2
  trayRim.position.set(0.23, 0.568, 0.02)
  trayRim.userData = { interactive: true, kind: 'tea' }
  table.add(tray, trayRim)
  const porcelain = mat(0xf1eee5, 0.4)
  const teapot = new THREE.Group()
  teapot.name = 'nest-teapot'
  const pot = new THREE.Mesh(new THREE.SphereGeometry(0.075, 24, 16), porcelain)
  pot.scale.y = 0.8
  pot.position.set(0.25, 0.622, 0.01)
  const potLid = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), porcelain)
  potLid.scale.y = 0.4
  potLid.position.set(0.25, 0.684, 0.01)
  const potKnob = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 8), porcelain)
  potKnob.position.set(0.25, 0.702, 0.01)
  const potSpout = new THREE.Mesh(new THREE.LatheGeometry([
    new THREE.Vector2(0.025, -0.04),
    new THREE.Vector2(0.019, 0.01),
    new THREE.Vector2(0.016, 0.04),
    new THREE.Vector2(0.012, 0.04),
    new THREE.Vector2(0.012, 0.03),
    new THREE.Vector2(0.021, -0.04),
  ], 24), porcelain)
  potSpout.rotation.z = -0.8
  potSpout.position.set(0.315, 0.639, 0.01)
  const potSpoutInside = new THREE.Mesh(new THREE.CircleGeometry(0.013, 24), mat(0x7c827a, 0.7))
  potSpoutInside.rotation.x = -Math.PI / 2
  potSpoutInside.position.y = 0.029
  potSpout.add(potSpoutInside)
  const potHandle = new THREE.Mesh(new THREE.TorusGeometry(0.041, 0.009, 12, 32), porcelain)
  potHandle.position.set(0.173, 0.632, 0.01)
  teapot.add(pot, potLid, potKnob, potSpout, potHandle)
  teapot.traverse((object) => {
    object.userData = { interactive: true, kind: 'tea' }
  })
  table.add(teapot)
  const pageEdges = makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#efeee4'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(117,115,102,0.15)'
    for (let y = 5; y < h; y += 12) ctx.fillRect(0, y, w, 1)
  }, 128, 128)
  const pageMaterial = new THREE.MeshStandardMaterial({ map: pageEdges, roughness: 0.95 })
  const stackedBook = new THREE.Group()
  stackedBook.name = 'nest-stacked-book'
  stackedBook.position.set(-0.29, 0.54, -0.11)
  stackedBook.rotation.y = 0.18
  const bookCloth = fab(0x668c9e)
  const bookA = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.006, 0.21, 2, 0.002), bookCloth)
  bookA.position.y = 0.003
  const bookTopA = bookA.clone()
  bookTopA.position.y = 0.031
  const bookPagesA = new THREE.Mesh(
    new RoundedBoxGeometry(0.27, 0.022, 0.18, 2, 0.004),
    pageMaterial,
  )
  bookPagesA.position.y = 0.017
  const bookSpineA = new THREE.Mesh(new RoundedBoxGeometry(0.014, 0.034, 0.21, 2, 0.003), bookCloth)
  bookSpineA.position.set(-0.143, 0.017, 0)
  stackedBook.add(bookA, bookTopA, bookPagesA, bookSpineA)
  stackedBook.traverse((object) => {
    object.userData = { interactive: true, kind: 'book' }
  })
  const notebook = new THREE.Group()
  notebook.name = 'nest-notebook'
  notebook.position.set(-0.29, 0.575, -0.11)
  notebook.rotation.y = -0.08
  notebook.userData.dynamic = true
  const coverMaterial = fab(0xc99a87)
  const bottomCover = new THREE.Mesh(new RoundedBoxGeometry(0.274, 0.006, 0.194, 2, 0.002), coverMaterial)
  bottomCover.position.y = 0.003
  const paper = makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#f4f1e7'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = 'rgba(129,151,151,0.24)'
    ctx.lineWidth = 1
    for (let y = 30; y < h - 18; y += 18) {
      ctx.beginPath()
      ctx.moveTo(20, y)
      ctx.lineTo(w - 20, y)
      ctx.stroke()
    }
    ctx.strokeStyle = 'rgba(87,105,99,0.6)'
    ctx.lineWidth = 1.5
    for (let row = 0; row < 4; row++) {
      ctx.beginPath()
      ctx.moveTo(28, 27 + row * 18)
      for (let x = 30; x < 160 - row * 14; x += 5) {
        ctx.lineTo(x, 26 + row * 18 + Math.sin(x * 1.7 + row) * 2)
      }
      ctx.stroke()
    }
    ctx.strokeStyle = 'rgba(166,122,116,0.6)'
    ctx.beginPath()
    ctx.moveTo(185, 126)
    ctx.bezierCurveTo(153, 106, 160, 147, 185, 157)
    ctx.bezierCurveTo(212, 142, 214, 108, 185, 126)
    ctx.stroke()
  }, 256, 192)
  const paperMaterial = new THREE.MeshStandardMaterial({ map: paper, roughness: 0.95 })
  const pages = new THREE.Mesh(new THREE.BoxGeometry(0.254, 0.019, 0.176), [
    pageMaterial, pageMaterial, paperMaterial, pageMaterial, pageMaterial, pageMaterial,
  ])
  pages.position.set(0.003, 0.0155, 0)
  const spine = new THREE.Mesh(new RoundedBoxGeometry(0.012, 0.027, 0.194, 2, 0.003), coverMaterial)
  spine.position.set(-0.131, 0.0165, 0)
  const bookmark = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.001, 0.08), mat(0x889e94))
  bookmark.position.set(0.067, 0.0255, 0.081)
  const bookCover = new THREE.Group()
  bookCover.name = 'nest-book-cover'
  bookCover.position.set(-0.137, 0.028, 0)
  bookCover.userData.dynamic = true
  // The local Z hinge opens upward from 0 to a positive angle.
  bookCover.userData.openRotationZ = 2.05
  const cover = new THREE.Mesh(new RoundedBoxGeometry(0.274, 0.006, 0.194, 2, 0.002), coverMaterial)
  cover.position.x = 0.137
  const coverLabel = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.001, 0.022), mat(0xe6cbb0, 0.8))
  coverLabel.position.set(0.137, 0.0035, -0.035)
  bookCover.add(cover, coverLabel)
  notebook.add(bottomCover, pages, spine, bookmark, bookCover)
  notebook.traverse((object) => {
    object.userData = { ...object.userData, interactive: true, kind: 'book', dynamic: true }
  })
  table.add(stackedBook, notebook)
  const saucer = new THREE.Mesh(new THREE.LatheGeometry([
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.06, 0),
    new THREE.Vector2(0.077, 0.006),
    new THREE.Vector2(0.078, 0.011),
    new THREE.Vector2(0.07, 0.014),
    new THREE.Vector2(0.046, 0.009),
    new THREE.Vector2(0, 0.009),
  ], 48), porcelain)
  saucer.position.set(-0.16, 0.54, 0.18)
  saucer.userData = { interactive: true, kind: 'tea' }
  table.add(saucer)
  const teaGroup = new THREE.Group()
  teaGroup.name = 'nest-tea-cup'
  teaGroup.position.set(-0.16, 0.549, 0.18)
  teaGroup.userData.baseY = teaGroup.position.y
  const cup = new THREE.Mesh(new THREE.LatheGeometry([
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.028, 0),
    new THREE.Vector2(0.034, 0.006),
    new THREE.Vector2(0.043, 0.071),
    new THREE.Vector2(0.043, 0.08),
    new THREE.Vector2(0.037, 0.08),
    new THREE.Vector2(0.037, 0.073),
    new THREE.Vector2(0.03, 0.012),
    new THREE.Vector2(0, 0.012),
  ], 40), porcelain)
  const cupHandle = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.006, 12, 32), porcelain)
  cupHandle.position.set(0.047, 0.044, 0)
  const tea = new THREE.Mesh(new THREE.CircleGeometry(0.0365, 24), mat(0x786342, 0.24))
  tea.rotation.x = -Math.PI / 2
  tea.position.y = 0.071
  const steamMap = makeCanvasTexture((ctx, w, h) => {
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2)
    gradient.addColorStop(0, 'rgba(255,255,255,0.6)')
    gradient.addColorStop(0.35, 'rgba(255,255,255,0.2)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, w, h)
  }, 64, 64)
  const steamPositions = new Float32Array(30)
  for (let i = 0; i < 10; i++) {
    steamPositions[i * 3] = Math.sin(i * 1.4) * 0.013
    steamPositions[i * 3 + 1] = i * 0.025
    steamPositions[i * 3 + 2] = Math.cos(i * 1.1) * 0.009
  }
  const steamGeometry = new THREE.BufferGeometry()
  steamGeometry.setAttribute('position', new THREE.BufferAttribute(steamPositions, 3))
  const teaSteam = new THREE.Points(steamGeometry, new THREE.PointsMaterial({
    map: steamMap, size: 0.055, transparent: true, opacity: 0.28, depthWrite: false,
  }))
  teaSteam.name = 'nest-tea-steam'
  teaSteam.position.y = 0.079
  teaSteam.visible = false
  teaSteam.raycast = () => {}
  teaGroup.add(cup, cupHandle, tea, teaSteam)
  teaGroup.traverse((object) => {
    object.userData = { ...object.userData, interactive: true, kind: 'tea', dynamic: true }
  })
  table.add(teaGroup)
  table.traverse((object) => {
    if (object instanceof THREE.Mesh) object.castShadow = object.receiveShadow = true
  })
  table.position.set(-0.86, 0.045, -0.18)
  g.add(table)

  const yarn = new THREE.Mesh(
    new THREE.SphereGeometry(0.095, 18, 14),
    new THREE.MeshStandardMaterial({ map: yarnTexture(), color: 0xd9c9d0, roughness: 0.95 }),
  )
  yarn.position.set(-1.9, 0.14, 0.55)
  yarn.castShadow = true
  yarn.userData = { interactive: true, kind: 'yarn', baseY: yarn.position.y, dynamic: true }
  g.add(yarn)
  const looseThread = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.83, 0.08, 0.58),
      new THREE.Vector3(-1.73, 0.055, 0.69),
      new THREE.Vector3(-1.60, 0.055, 0.64),
      new THREE.Vector3(-1.47, 0.055, 0.78),
      new THREE.Vector3(-1.31, 0.055, 0.73),
    ]), 32, 0.008, 6, false),
    mat(0xb994a7),
  )
  looseThread.userData = { interactive: true, kind: 'yarn' }
  g.add(looseThread)

  const bed = new THREE.Group()
  const bedFrame = new THREE.Mesh(new RoundedBoxGeometry(1.36, 0.25, 2.3, 3, 0.055), mat(0xab927b))
  bedFrame.position.y = 0.22
  const headboard = new THREE.Mesh(new RoundedBoxGeometry(1.42, 0.92, 0.12, 3, 0.05), fab(0xc5a7a4))
  headboard.position.set(0, 0.49, -1.11)
  const mattress = new THREE.Mesh(new RoundedBoxGeometry(1.25, 0.22, 2.16, 3, 0.07), fab(0xeaece6))
  mattress.position.y = 0.43
  const pillow = new THREE.Mesh(new RoundedBoxGeometry(0.85, 0.15, 0.46, 3, 0.06), fab(0xf5f4ec))
  pillow.position.set(-0.05, 0.615, -0.75)
  const pillow2 = new THREE.Mesh(new RoundedBoxGeometry(0.43, 0.14, 0.29, 3, 0.05), fab(0xb6c8c4))
  pillow2.position.set(0.20, 0.70, -0.72)
  pillow2.rotation.z = -0.06
  const blanket = new THREE.Mesh(new RoundedBoxGeometry(1.26, 0.10, 1.4, 3, 0.04), fab(0xcba5a3))
  blanket.position.set(0, 0.58, 0.37)
  const throwBlanket = new THREE.Mesh(new RoundedBoxGeometry(1.28, 0.05, 0.45, 3, 0.02), fab(0x7d9ea5))
  throwBlanket.position.set(0, 0.65, 0.82)
  bed.add(bedFrame, headboard, mattress, pillow, pillow2, blanket, throwBlanket)
  for (const x of [-0.50, 0.50]) {
    for (const z of [-0.91, 0.91]) {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.12, 10), legMat)
      foot.position.set(x, 0.06, z)
      bed.add(foot)
    }
  }
  bed.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.castShadow = object.receiveShadow = true
      object.userData = { interactive: true, kind: 'bed' }
    }
  })
  bed.position.set(3, 0, -1.7)
  g.add(bed)

  // Snow panorama for the existing bedside window.
  const mountainCanvas = makeCanvasTexture((ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#16233a')
    sky.addColorStop(0.6, '#2c4060')
    sky.addColorStop(1, '#4a6280')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, h)
    // 和后墙窗外一致的夜景：几颗星
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(255,250,230,${0.35 + (i % 3) * 0.2})`
      ctx.fillRect((i * 97) % w, ((i * 53) % (h * 0.45)), 2, 2)
    }

    // 远山
    ctx.fillStyle = '#34485e'
    ctx.beginPath()
    ctx.moveTo(0, h * 0.7)
    for (let i = 0; i <= 20; i++) {
      const x = i * w / 20
      const y = h * 0.7 - Math.abs(Math.sin(i * 0.5)) * h * 0.15
      ctx.lineTo(x, y)
    }
    ctx.lineTo(w, h)
    ctx.lineTo(0, h)
    ctx.fill()

    // 雪山主峰
    ctx.fillStyle = '#7f93a8'
    ctx.beginPath()
    ctx.moveTo(w * 0.3, h)
    ctx.lineTo(w * 0.45, h * 0.35)
    ctx.lineTo(w * 0.55, h * 0.25)
    ctx.lineTo(w * 0.65, h * 0.4)
    ctx.lineTo(w * 0.8, h)
    ctx.fill()

    // 雪顶（月光下）
    ctx.fillStyle = '#dfe8f2'
    ctx.beginPath()
    ctx.moveTo(w * 0.52, h * 0.25)
    ctx.lineTo(w * 0.55, h * 0.25)
    ctx.lineTo(w * 0.58, h * 0.35)
    ctx.lineTo(w * 0.48, h * 0.38)
    ctx.fill()
    paintSnowPeaks(ctx, w, h)
  }, 1024, 1024)

  g.userData.bedsideMountainTexture = mountainCanvas

  const nightstand = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.48, 0.5, 2, 0.025), mat(0xb7a38d))
  nightstand.position.set(3.7, 0.24, -2.55)
  nightstand.castShadow = true
  g.add(nightstand)
  const drawer = box(0.41, 0.21, 0.018, 0xc7b7a4)
  drawer.position.set(3.7, 0.30, -2.292)
  const handle = box(0.1, 0.018, 0.025, 0x78887e)
  handle.position.set(3.7, 0.31, -2.275)
  g.add(drawer, handle)
  const nsPole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, 0.27, 10), mat(0xa69b7d, 0.5))
  nsPole.position.set(3.7, 0.615, -2.55)
  const nsShade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.16, 0.18, 16, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0xebe9da, roughness: 0.8, side: THREE.DoubleSide,
      emissive: 0xffdeb0, emissiveIntensity: 0.18,
    }),
  )
  nsShade.position.set(3.7, 0.8, -2.55)
  const nsGlow = new THREE.PointLight(0xffe3bd, 0.7, 2.4)
  nsGlow.position.set(3.6, 0.86, -2.4)
  g.add(nsPole, nsShade, nsGlow)

  g.updateWorldMatrix(true, true)
  // Decorations and animated children must not enlarge a furniture collision footprint.
  const sofaBounds = new THREE.Box3()
  for (const part of [sofaBase, sofaBack, armL, armR]) {
    sofaBounds.union(new THREE.Box3().setFromObject(part))
  }
  const obstacles = [sofaBounds, new THREE.Box3().setFromObject(tableTop),
    new THREE.Box3().setFromObject(bed), new THREE.Box3().setFromObject(nightstand)]
  return {
    group: g, enclosure, obstacles, cat, catHead, catTail: tail,
    catEyes, catPaw, catEars, teaGroup, teaSteam, bookCover, yarn, sofa,
  }
}
