import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {
  box,
  fabricTexture,
  makeCanvasTexture,
  plasterTexture,
  shadowBlobTexture,
  woodTexture,
  yarnTexture,
} from './helpers'

function mat(color: number, roughness = 0.82): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.04 })
}

function fab(color: number, roughness = 0.95): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02, map: fabricTexture() })
}

export interface RoomCore {
  group: THREE.Group
  cat: THREE.Group
  catHead: THREE.Mesh
  catTail: THREE.Mesh
  yarn: THREE.Mesh
}

/** 屋内：暖色壳 + 沙发/猫/茶几/床/床头柜 */
export function buildRoom(): RoomCore {
  const g = new THREE.Group()

  const floorTex = woodTexture('#a07850', '#7e5a38')
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(8, 0.14, 6),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.85 }),
  )
  floor.position.set(0, -0.07, 0)
  floor.receiveShadow = true
  g.add(floor)

  const wallMat = new THREE.MeshStandardMaterial({ map: plasterTexture(), roughness: 0.95 })
  const wallBack = new THREE.Mesh(new THREE.BoxGeometry(8, 3.2, 0.14), wallMat)
  wallBack.position.set(0, 1.53, -3.07)
  wallBack.receiveShadow = true
  g.add(wallBack)
  const wallLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.2, 6), wallMat.clone())
  wallLeft.position.set(-4.07, 1.53, 0)
  wallLeft.receiveShadow = true
  g.add(wallLeft)
  const skirtMat = new THREE.MeshStandardMaterial({ color: 0x8a6242, roughness: 0.9 })
  const skirtBack = new THREE.Mesh(new THREE.BoxGeometry(8, 0.18, 0.05), skirtMat)
  skirtBack.position.set(0, 0.09, -2.96)
  g.add(skirtBack)
  const skirtLeft = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 6), skirtMat)
  skirtLeft.position.set(-3.96, 0.09, 0)
  g.add(skirtLeft)

  // 吊顶（封住屋顶开口，屋内更完整）
  const ceiling = new THREE.Mesh(
    new THREE.BoxGeometry(8, 0.14, 6),
    new THREE.MeshStandardMaterial({ map: plasterTexture(), roughness: 0.96 }),
  )
  ceiling.position.set(0, 3.2, 0)
  ceiling.receiveShadow = true
  g.add(ceiling)

  // 接触阴影：家具脚下压一圈柔影，物件不再"飘"
  const blob = shadowBlobTexture()
  const contact = (w: number, d: number, x: number, z: number, y = 0.012) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }),
    )
    m.rotation.x = -Math.PI / 2
    m.position.set(x, y, z)
    m.renderOrder = 1
    g.add(m)
  }
  contact(3.1, 1.7, -0.9, 0.8, 0.022)
  contact(1.5, 0.9, -0.9, -0.35, 0.022)
  contact(1.9, 2.9, 3.0, -1.7)
  contact(0.75, 1.9, -3.55, 1.6)
  contact(0.6, 0.6, 3.3, 2.3)
  contact(0.7, 0.7, -2.75, 2.0)
  contact(2.0, 1.0, -3.1, -2.72)
  contact(0.9, 0.9, 3.7, -2.55)
  contact(2.1, 0.9, -0.9, -2.72)
  contact(0.45, 0.45, 0.45, 1.1)

  const rugTex = makeCanvasTexture((ctx, w, h) => {
    const grad = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2)
    grad.addColorStop(0, '#d97a5a')
    grad.addColorStop(0.75, '#c05a48')
    grad.addColorStop(1, '#9e4638')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = 'rgba(255,235,200,0.3)'
    ctx.lineWidth = 7
      ctx.beginPath()
      ctx.arc(w / 2, h / 2, w / 2 - 16, 0, Math.PI * 2)
      ctx.stroke()
      // 内圈细环 + 边缘菱形纹，地毯不再是一张纯色圆片
      ctx.strokeStyle = 'rgba(255,235,200,0.18)'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(w / 2, h / 2, w / 2 - 34, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = 'rgba(255,235,200,0.22)'
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2
        ctx.save()
        ctx.translate(w / 2 + Math.cos(a) * (w / 2 - 25), h / 2 + Math.sin(a) * (h / 2 - 25))
        ctx.rotate(a)
        ctx.fillRect(-4, -4, 8, 8)
        ctx.restore()
      }
    }, 512, 512)
  const rug = new THREE.Mesh(
    new THREE.CircleGeometry(1.6, 44),
    new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.95 }),
  )
  rug.rotation.x = -Math.PI / 2
  rug.position.set(-0.9, 0.015, 0.25)
  rug.receiveShadow = true
  g.add(rug)

  const sofa = new THREE.Group()
  const sofaBase = new THREE.Mesh(new RoundedBoxGeometry(2.4, 0.44, 1.0, 3, 0.09), fab(0xe8b98a))
  sofaBase.position.set(0, 0.32, 0)
  const sofaBack = new THREE.Mesh(new RoundedBoxGeometry(2.4, 0.7, 0.3, 3, 0.09), fab(0xdba06a))
  sofaBack.position.set(0, 0.8, -0.4)
  const armL = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.62, 1.0, 3, 0.08), fab(0xe2ad78))
  armL.position.set(-1.36, 0.4, 0)
  const armR = armL.clone()
  armR.position.x = 1.36
  const cushL = new THREE.Mesh(new RoundedBoxGeometry(1.06, 0.18, 0.9, 3, 0.07), fab(0xf2c99a))
  cushL.position.set(-0.55, 0.62, 0.03)
  const cushR = cushL.clone()
  cushR.position.x = 0.55
  const pillowA = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.38, 0.13, 3, 0.05), fab(0xf472b6))
  pillowA.position.set(-0.78, 0.86, -0.2)
  pillowA.rotation.z = 0.16
  const pillowB = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.38, 0.13, 3, 0.05), fab(0xa78bfa))
  pillowB.position.set(0.72, 0.86, -0.2)
  pillowB.rotation.z = -0.12
  // 左扶手搭毯
  const sofaThrow = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.045, 0.55, 3, 0.015), fab(0xf0a5c0))
  sofaThrow.position.set(-1.36, 0.735, 0)
  sofaThrow.rotation.z = 0.04
  sofa.add(sofaBase, sofaBack, armL, armR, cushL, cushR, pillowA, pillowB, sofaThrow)
  // 沙发可点击：猫会抬头看
  sofa.children.forEach((c) => {
    c.userData = { interactive: true, kind: 'sofa' }
  })
  sofa.position.set(-0.9, 0.07, 0.8)
  sofa.rotation.y = Math.PI
  g.add(sofa)

  const cat = new THREE.Group()
  const catBody = new THREE.Mesh(
    new RoundedBoxGeometry(0.46, 0.16, 0.24, 3, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xf0b26a, roughness: 0.9 }),
  )
  cat.add(catBody)
  const catHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 18, 14),
    new THREE.MeshStandardMaterial({ color: 0xf6c07d, roughness: 0.9 }),
  )
  catHead.position.set(0.26, 0.05, 0)
  cat.add(catHead)
  for (const ex of [-0.03, 0.03]) {
    const ear = new THREE.Mesh(
      new THREE.ConeGeometry(0.035, 0.07, 4),
      new THREE.MeshStandardMaterial({ color: 0xd98f3e }),
    )
    ear.position.set(ex, 0.1, 0)
    catHead.add(ear)
  }
  const tail = new THREE.Mesh(
    new THREE.TorusGeometry(0.11, 0.03, 8, 16, Math.PI * 1.2),
    new THREE.MeshStandardMaterial({ color: 0xd98f3e, roughness: 0.9 }),
  )
  tail.position.set(-0.28, 0.05, 0.06)
  tail.rotation.y = Math.PI / 2
  cat.add(tail)
  cat.position.set(-1.4, 0.87, 0.85)
  cat.rotation.y = Math.PI
  g.add(cat)

  const table = new THREE.Group()
  const tableTop = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.07, 0.62, 2, 0.025), mat(0xb98a5e, 0.6))
  tableTop.position.y = 0.42
  table.add(tableTop)
  const legMat = new THREE.MeshStandardMaterial({ color: 0x6e4a30, roughness: 0.8 })
  for (const [lx, lz] of [
    [-0.46, -0.24],
    [0.46, -0.22],
    [-0.46, 0.24],
    [0.46, 0.22],
  ]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.06), legMat)
    leg.position.set(lx, 0.2, lz)
    leg.castShadow = true
    table.add(leg)
  }
  table.position.set(-0.9, 0.07, -0.35)
  g.add(table)
  // 茶几上：托盘 + 茶壶 + 两本书 + 茶杯
  const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.022, 20), mat(0x8a5c3a, 0.55))
  tray.position.set(-0.72, 0.465, -0.3)
  g.add(tray)
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.08, 0.1, 14),
    new THREE.MeshStandardMaterial({ color: 0xfff4e0, roughness: 0.5 }),
  )
  pot.position.set(-0.72, 0.528, -0.3)
  g.add(pot)
  const potLid = new THREE.Mesh(
    new THREE.SphereGeometry(0.034, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xfff4e0, roughness: 0.5 }),
  )
  potLid.position.set(-0.72, 0.585, -0.3)
  g.add(potLid)
  const potSpout = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.026, 0.09, 8),
    new THREE.MeshStandardMaterial({ color: 0xfff4e0, roughness: 0.5 }),
  )
  potSpout.rotation.z = 0.9
  potSpout.position.set(-0.64, 0.545, -0.3)
  g.add(potSpout)
  const bookA = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.03, 0.16, 2, 0.008), mat(0x818cf8, 0.7))
  bookA.position.set(-1.12, 0.485, -0.42)
  bookA.rotation.y = 0.3
  const bookB = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.026, 0.15, 2, 0.008), mat(0x34d399, 0.7))
  bookB.position.set(-1.12, 0.512, -0.42)
  bookB.rotation.y = 0.14
  g.add(bookA, bookB)
  const cup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.04, 0.1, 10),
    new THREE.MeshStandardMaterial({ color: 0xfff4e0, roughness: 0.7 }),
  )
  cup.position.set(-1.05, 0.49, -0.3)
  g.add(cup)

  // 毛线球（点击后滚动，猫会看）
  const yarn = new THREE.Mesh(
    new THREE.SphereGeometry(0.075, 16, 12),
    new THREE.MeshStandardMaterial({ map: yarnTexture(), roughness: 0.9 }),
  )
  yarn.position.set(0.45, 0.09, 1.1)
  yarn.castShadow = true
  yarn.userData = { interactive: true, kind: 'yarn' }
  g.add(yarn)

  const bed = new THREE.Group()
  const bedFrame = new THREE.Mesh(new RoundedBoxGeometry(1.3, 0.28, 2.3, 3, 0.05), mat(0x9e6a42))
  bedFrame.position.y = 0.17
  const mattress = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.22, 2.16, 3, 0.07), fab(0xfff4e0))
  mattress.position.y = 0.42
  const pillow = new THREE.Mesh(new RoundedBoxGeometry(0.78, 0.14, 0.46, 3, 0.05), fab(0xffffff))
  pillow.position.set(0, 0.58, -0.78)
  const pillow2 = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.15, 0.3, 3, 0.05), fab(0xf6d7e0))
  pillow2.position.set(0.14, 0.62, -0.72)
  pillow2.rotation.z = -0.07
  const blanket = new THREE.Mesh(new RoundedBoxGeometry(1.22, 0.1, 1.4, 3, 0.05), fab(0xf472b6))
  blanket.position.set(0, 0.55, 0.38)
  const throwBlanket = new THREE.Mesh(new RoundedBoxGeometry(1.24, 0.05, 0.5, 3, 0.02), fab(0xb8a1cf))
  throwBlanket.position.set(0, 0.545, 0.85)
  bed.add(bedFrame, mattress, pillow, pillow2, blanket, throwBlanket)
  bed.position.set(3.0, 0.07, -1.7)
  g.add(bed)

  const nightstand = box(0.5, 0.5, 0.5, 0x9e6a42)
  nightstand.position.set(3.7, 0.31, -2.55)
  g.add(nightstand)
  // 床头小灯（暖光常亮）
  const nsPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.035, 0.34, 8),
    new THREE.MeshStandardMaterial({ color: 0xc9b28a, roughness: 0.5 }),
  )
  nsPole.position.set(3.7, 0.73, -2.55)
  g.add(nsPole)
  const nsShade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.15, 0.18, 12, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0xf6d794,
      roughness: 0.7,
      side: THREE.DoubleSide,
      emissive: 0xffd9a0,
      emissiveIntensity: 0.32,
    }),
  )
  nsShade.position.set(3.7, 0.98, -2.55)
  g.add(nsShade)
  const nsGlow = new THREE.PointLight(0xffd9a0, 0.6, 2.4)
  nsGlow.position.set(3.6, 1.05, -2.4)
  g.add(nsGlow)

  return { group: g, cat, catHead, catTail: tail, yarn }
}
