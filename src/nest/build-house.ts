import * as THREE from 'three'
import { box, makeCanvasTexture, moonPatchTexture, smokeTexture, woodTexture } from './helpers'

export interface HouseScene {
  group: THREE.Group
  smoke: THREE.Sprite[]
  fireflies: THREE.Sprite[]
}

/** 远观：悬浮小岛上的小屋（小岛 + 小屋 + 树 + 岩石 + 光圈 + 炊烟 + 萤火虫） */
export function buildHouse(): HouseScene {
  const g = new THREE.Group()

  const platform = new THREE.Mesh(
    new THREE.CylinderGeometry(2.7, 2.95, 0.18, 40),
    new THREE.MeshStandardMaterial({ color: 0x6e4a30, roughness: 0.85 }),
  )
  platform.position.y = -1.12
  platform.receiveShadow = true
  g.add(platform)
  const platformTop = new THREE.Mesh(
    new THREE.CircleGeometry(2.7, 40),
    new THREE.MeshStandardMaterial({ map: woodTexture('#4e7a4a', '#3d6239'), roughness: 0.95 }),
  )
  platformTop.rotation.x = -Math.PI / 2
  platformTop.position.y = -1.02
  platformTop.receiveShadow = true
  g.add(platformTop)
  for (const [rx, rz, s] of [
    [2.1, 1.4, 0.34],
    [-1.9, -1.2, 0.26],
    [1.4, -1.9, 0.2],
  ]) {
    const rock = new THREE.Mesh(
      new THREE.IcosahedronGeometry(s, 0),
      new THREE.MeshStandardMaterial({ color: 0x565a74, roughness: 0.95 }),
    )
    rock.position.set(rx, -1.05, rz)
    rock.rotation.set(Math.random(), Math.random(), Math.random())
    g.add(rock)
  }

  const tree = new THREE.Group()
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.1, 0.7, 8),
    new THREE.MeshStandardMaterial({ color: 0x6e4a30, roughness: 0.9 }),
  )
  trunk.position.y = 0.35
  const crown = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.52, 1),
    new THREE.MeshStandardMaterial({ color: 0x4d9b64, roughness: 0.9, flatShading: true }),
  )
  crown.position.y = 0.95
  crown.castShadow = true
  tree.add(trunk, crown)
  tree.position.set(-1.75, -0.94, 0.9)
  g.add(tree)

  const body = box(3.1, 1.9, 2.6, 0x6b5fa8, { roughness: 0.7 })
  body.position.y = 0.95
  g.add(body)

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(2.55, 1.25, 4),
    new THREE.MeshStandardMaterial({ color: 0xf06ab4, roughness: 0.6, metalness: 0.05 }),
  )
  roof.position.y = 2.5
  roof.rotation.y = Math.PI / 4
  roof.castShadow = true
  g.add(roof)

  const door = box(0.62, 1.05, 0.08, 0xf3c98a, {
    emissive: 0xffb968,
    emissiveIntensity: 0.85,
    roughness: 0.5,
  })
  door.position.set(0, 0.55, 1.32)
  g.add(door)

  const winMat = new THREE.MeshStandardMaterial({
    color: 0xffe3ad,
    emissive: 0xffcf7a,
    emissiveIntensity: 1.15,
  })
  for (const x of [-0.92, 0.92]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.5, 0.06), winMat)
    win.position.set(x, 1.18, 1.32)
    g.add(win)
  }

  const chimney = box(0.3, 0.75, 0.3, 0x454273)
  chimney.position.set(0.95, 2.85, -0.5)
  g.add(chimney)

  const glowTex = makeCanvasTexture((ctx, w, h) => {
    const grad = ctx.createRadialGradient(w / 2, h / 2, 8, w / 2, h / 2, w / 2)
    grad.addColorStop(0, 'rgba(255,200,140,0.45)')
    grad.addColorStop(0.6, 'rgba(255,180,120,0.12)')
    grad.addColorStop(1, 'rgba(255,180,120,0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
  })
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(6.4, 2.6),
    new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false }),
  )
  glow.rotation.x = -Math.PI / 2
  glow.position.y = -1.24
  g.add(glow)

  const innerLight = new THREE.PointLight(0xffc98a, 3.2, 7)
  innerLight.position.set(0, 1.1, 0.6)
  g.add(innerLight)

  // 炊烟：烟囱口 7 团循环上升的烟
  const smokeTex = smokeTexture()
  const smoke: THREE.Sprite[] = []
  for (let i = 0; i < 7; i++) {
    const p = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: smokeTex, color: 0xbfc6de, transparent: true, depthWrite: false }),
    )
    p.position.set(0.95, 3.25, -0.5)
    p.scale.set(0.3, 0.3, 1)
    p.userData.phase = i / 7
    smoke.push(p)
    g.add(p)
  }

  // 萤火虫：绕岛漂浮的小光点
  const fireflyTex = moonPatchTexture()
  const fireflies: THREE.Sprite[] = []
  for (let i = 0; i < 8; i++) {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: fireflyTex,
        color: 0xd8f27a,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    s.scale.set(0.1, 0.1, 1)
    s.userData.seed = {
      a: Math.random() * Math.PI * 2,
      r: 2.2 + Math.random() * 1.5,
      y: 0.15 + Math.random() * 1.2,
      sp: 0.35 + Math.random() * 0.5,
    }
    fireflies.push(s)
    g.add(s)
  }

  return { group: g, smoke, fireflies }
}
