<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import * as THREE from 'three'

type Phase = 'far' | 'entering' | 'inside' | 'leaving'

const phase = ref<Phase>('far')
const dragging = ref(false)
const lightsOn = ref(true)
const tvOn = ref(true)

const canvasRef = ref<HTMLCanvasElement | null>(null)

const houseGroupState = { group: null as THREE.Group | null }
const catGroup = { group: null as THREE.Group | null }
const tvState = { light: null as THREE.PointLight | null, screen: null as THREE.Mesh | null }
const lampState = { light: null as THREE.PointLight | null, shade: null as THREE.Mesh | null }

let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let camera: THREE.PerspectiveCamera | null = null
let world: THREE.Group | null = null
let houseGroup: THREE.Group | null = null
let roomGroup: THREE.Group | null = null
let rafId = 0
let disposed = false
let reducedMotion = false

const FAR_CAM = new THREE.Vector3(6.4, 2.9, 8.6)
const FAR_TARGET = new THREE.Vector3(0, 1.15, 0)
const INSIDE_CAM = new THREE.Vector3(0.4, 1.62, 4.35)
const INSIDE_TARGET = new THREE.Vector3(0, 1.05, -0.6)

const camPos = FAR_CAM.clone()
const camTarget = FAR_TARGET.clone()
let yaw = 0
let pitch = 0

// ---------- 相机补间 ----------
type Tween = {
  from: THREE.Vector3
  to: THREE.Vector3
  fromT: THREE.Vector3
  toT: THREE.Vector3
  start: number
  dur: number
  onDone?: () => void
}
let camTween: Tween | null = null

function tweenCamera(to: THREE.Vector3, toT: THREE.Vector3, dur = 1150, onDone?: () => void): void {
  camTween = {
    from: camPos.clone(),
    to: to.clone(),
    fromT: camTarget.clone(),
    toT: toT.clone(),
    start: performance.now(),
    dur,
    onDone,
  }
}

function stepCamera(now: number): void {
  if (!camTween) return
  const p = Math.min(1, (now - camTween.start) / camTween.dur)
  const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2
  camPos.lerpVectors(camTween.from, camTween.to, eased)
  camTarget.lerpVectors(camTween.fromT, camTween.toT, eased)
  if (p >= 1) {
    const done = camTween.onDone
    camTween = null
    done?.()
  }
}

// ---------- 相位切换 ----------
function enterNest(): void {
  if (phase.value !== 'far') return
  phase.value = 'entering'
  tweenCamera(new THREE.Vector3(0, 1.2, 3.6), new THREE.Vector3(0, 1.1, 0), 1000, () => {
    phase.value = 'inside'
    yaw = 0
    pitch = 0
    world?.rotation.set(0, 0, 0)
    tweenCamera(INSIDE_CAM, INSIDE_TARGET, 950)
  })
}

function leaveNest(): void {
  if (phase.value !== 'inside') return
  phase.value = 'leaving'
  tweenCamera(FAR_CAM.clone(), FAR_TARGET.clone(), 1000, () => {
    phase.value = 'far'
  })
}

// ---------- 拖动环视与点按 ----------
let pointerId: number | null = null
let lastX = 0
let lastY = 0
let moved = 0

function onDown(event: PointerEvent): void {
  if (phase.value === 'entering' || phase.value === 'leaving') return
  pointerId = event.pointerId
  lastX = event.clientX
  lastY = event.clientY
  moved = 0
  dragging.value = true
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function onMove(event: PointerEvent): void {
  if (pointerId !== event.pointerId) return
  const dx = event.clientX - lastX
  const dy = event.clientY - lastY
  lastX = event.clientX
  lastY = event.clientY
  moved += Math.abs(dx) + Math.abs(dy)
  yaw += dx * 0.0045
  pitch = Math.max(-0.12, Math.min(0.2, pitch + dy * 0.0022))
}

function onUp(event: PointerEvent): void {
  if (pointerId !== event.pointerId) return
  pointerId = null
  dragging.value = false
  if (moved < 8 && renderer && camera) {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
    const ndc = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    )
    const ray = new THREE.Raycaster()
    ray.setFromCamera(ndc, camera)
    const hits = ray.intersectObjects(world?.children ?? [], true)
    const hit = hits.find((h) => (h.object as THREE.Mesh).userData?.interactive)
    if (hit) {
      const kind = (hit.object as THREE.Mesh).userData.kind as string
      if (kind === 'tv') tvOn.value = !tvOn.value
      if (kind === 'lamp') lightsOn.value = !lightsOn.value
    }
  }
}

// ---------- 材质小工具 ----------
function makeCanvasTexture(
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  w = 256,
  h = 256,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  draw(ctx, w, h)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function box(
  w: number,
  h: number,
  d: number,
  color: number,
  opts: { roughness?: number; emissive?: number; emissiveIntensity?: number } = {},
): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.82,
    metalness: 0.04,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
  })
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

// ---------- 场景构建 ----------
function buildScene(): void {
  if (!canvasRef.value) return
  renderer = new THREE.WebGLRenderer({ canvas: canvasRef.value, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(44, 1, 0.1, 100)
  camera.position.copy(camPos)
  camera.lookAt(camTarget)

  world = new THREE.Group()
  scene.add(world)

  scene.add(new THREE.AmbientLight(0x9aa3cc, 0.55))
  const moon = new THREE.DirectionalLight(0xbcd0ff, 1.15)
  moon.position.set(-5, 7, 5)
  moon.castShadow = true
  moon.shadow.mapSize.set(1024, 1024)
  scene.add(moon)

  // ===== 远观：悬浮小屋 =====
  houseGroup = new THREE.Group()
  houseGroupState.group = houseGroup
  world.add(houseGroup)

  // 底部小平台（远观时小屋浮在小岛上）
  const platform = new THREE.Mesh(
    new THREE.CylinderGeometry(2.35, 2.55, 0.16, 36),
    new THREE.MeshStandardMaterial({ color: 0x6e4a30, roughness: 0.85 }),
  )
  platform.position.y = -1.12
  platform.receiveShadow = true
  houseGroup.add(platform)
  const platformTop = new THREE.Mesh(
    new THREE.CircleGeometry(2.35, 36),
    new THREE.MeshStandardMaterial({ color: 0x8a6242, roughness: 0.85 }),
  )
  platformTop.rotation.x = -Math.PI / 2
  platformTop.position.y = -1.03
  platformTop.receiveShadow = true
  houseGroup.add(platformTop)

  const body = box(3.1, 1.9, 2.6, 0x5c63a8, { roughness: 0.7 })
  body.position.y = 0.95
  houseGroup.add(body)

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(2.55, 1.25, 4),
    new THREE.MeshStandardMaterial({ color: 0xf06ab4, roughness: 0.6, metalness: 0.05 }),
  )
  roof.position.y = 2.5
  roof.rotation.y = Math.PI / 4
  roof.castShadow = true
  houseGroup.add(roof)

  const door = box(0.62, 1.05, 0.08, 0xf3c98a, {
    emissive: 0xffb968,
    emissiveIntensity: 0.85,
    roughness: 0.5,
  })
  door.position.set(0, 0.55, 1.32)
  houseGroup.add(door)

  const winMat = new THREE.MeshStandardMaterial({
    color: 0xffe3ad,
    emissive: 0xffcf7a,
    emissiveIntensity: 1.15,
  })
  for (const x of [-0.92, 0.92]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.5, 0.06), winMat)
    win.position.set(x, 1.18, 1.32)
    houseGroup.add(win)
  }

  const chimney = box(0.3, 0.75, 0.3, 0x454273)
  chimney.position.set(0.95, 2.85, -0.5)
  houseGroup.add(chimney)

  const glowTex = makeCanvasTexture((ctx, w, h) => {
    const grad = ctx.createRadialGradient(w / 2, h / 2, 8, w / 2, h / 2, w / 2)
    grad.addColorStop(0, 'rgba(129,140,248,0.5)')
    grad.addColorStop(0.6, 'rgba(129,140,248,0.12)')
    grad.addColorStop(1, 'rgba(129,140,248,0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
  })
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(5.4, 2.2),
    new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false }),
  )
  glow.rotation.x = -Math.PI / 2
  glow.position.y = -1.06
  houseGroup.add(glow)

  const innerLight = new THREE.PointLight(0xffc98a, 3.2, 7)
  innerLight.position.set(0, 1.1, 0.6)
  houseGroup.add(innerLight)

  // ===== 屋内：房间与家具 =====
  roomGroup = new THREE.Group()
  world.add(roomGroup)

  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 0.12, 4),
    new THREE.MeshStandardMaterial({ color: 0x8a6242, roughness: 0.85 }),
  )
  floor.position.set(0, -0.06, 0)
  floor.receiveShadow = true
  roomGroup.add(floor)

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x3b375f, roughness: 0.95 })
  const wallBack = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.8, 0.12), wallMat)
  wallBack.position.set(0, 1.34, -2.06)
  wallBack.receiveShadow = true
  roomGroup.add(wallBack)

  const wallLeft = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.8, 4), wallMat.clone())
  wallLeft.position.set(-2.86, 1.34, 0)
  wallLeft.receiveShadow = true
  roomGroup.add(wallLeft)

  const rugTex = makeCanvasTexture((ctx, w, h) => {
    const grad = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2)
    grad.addColorStop(0, '#c25e78')
    grad.addColorStop(0.75, '#9e4a63')
    grad.addColorStop(1, '#7e3a50')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.arc(w / 2, h / 2, w / 2 - 14, 0, Math.PI * 2)
    ctx.stroke()
  })
  const rug = new THREE.Mesh(
    new THREE.CircleGeometry(1.15, 40),
    new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.95 }),
  )
  rug.rotation.x = -Math.PI / 2
  rug.position.set(-0.55, 0.012, 0.55)
  rug.receiveShadow = true
  roomGroup.add(rug)

  // 沙发（面朝电视）
  const sofa = new THREE.Group()
  const sofaBase = box(2.0, 0.42, 0.85, 0x5d6cb4)
  sofaBase.position.set(0, 0.3, 0)
  const sofaBack = box(2.0, 0.62, 0.28, 0x6776c0)
  sofaBack.position.set(0, 0.72, -0.32)
  const armL = box(0.26, 0.56, 0.85, 0x7281cc)
  armL.position.set(-1.08, 0.38, 0)
  const armR = armL.clone()
  armR.position.x = 1.08
  const cushL = box(0.88, 0.16, 0.78, 0x8d9ae0)
  cushL.position.set(-0.46, 0.58, 0.02)
  const cushR = cushL.clone()
  cushR.position.x = 0.46
  sofa.add(sofaBase, sofaBack, armL, armR, cushL, cushR)
  sofa.position.set(-0.55, 0.06, -1.25)
  roomGroup.add(sofa)

  // 猫（睡在沙发上）
  const cat = new THREE.Group()
  const catBody = box(0.46, 0.16, 0.24, 0xf0b26a, { roughness: 0.9 })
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
    ear.position.set(0.26 + ex, 0.15, 0)
    cat.add(ear)
  }
  const tail = new THREE.Mesh(
    new THREE.TorusGeometry(0.11, 0.03, 8, 16, Math.PI * 1.2),
    new THREE.MeshStandardMaterial({ color: 0xd98f3e, roughness: 0.9 }),
  )
  tail.position.set(-0.28, 0.05, 0.06)
  tail.rotation.y = Math.PI / 2
  cat.add(tail)
  cat.position.set(0.42, 0.62, -1.22)
  catGroup.group = cat
  roomGroup.add(cat)

  // 茶几
  const table = new THREE.Group()
  const tableTop = box(0.95, 0.06, 0.55, 0xa9784e, { roughness: 0.6 })
  tableTop.position.y = 0.4
  table.add(tableTop)
  const legMat = new THREE.MeshStandardMaterial({ color: 0x5f3f28, roughness: 0.8 })
  for (const [lx, lz] of [
    [-0.4, -0.2],
    [0.4, -0.2],
    [-0.4, 0.2],
    [0.4, 0.2],
  ]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.38, 0.06), legMat)
    leg.position.set(lx, 0.19, lz)
    leg.castShadow = true
    table.add(leg)
  }
  table.position.set(-0.5, 0.06, 0.42)
  roomGroup.add(table)

  // 床（沿左墙）
  const bed = new THREE.Group()
  const bedFrame = box(1.15, 0.26, 2.1, 0x7e5636)
  bedFrame.position.y = 0.16
  const mattress = box(1.05, 0.2, 1.98, 0xf2ead8, { roughness: 0.95 })
  mattress.position.y = 0.4
  const pillow = box(0.72, 0.13, 0.42, 0xffffff, { roughness: 0.95 })
  pillow.position.set(0, 0.56, -0.72)
  const blanket = box(1.07, 0.1, 1.28, 0xf06ab4, { roughness: 0.95 })
  blanket.position.set(0, 0.53, 0.32)
  bed.add(bedFrame, mattress, pillow, blanket)
  bed.position.set(-2.05, 0.06, 0.15)
  roomGroup.add(bed)

  // 电视（挂背墙）
  const tvBezel = box(1.62, 0.95, 0.07, 0x15131f)
  tvBezel.position.set(1.35, 1.55, -1.96)
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 0.84),
    new THREE.MeshBasicMaterial({ color: 0x0a0d1f }),
  )
  screen.position.set(1.35, 1.55, -1.915)
  screen.userData = { interactive: true, kind: 'tv' }
  tvState.screen = screen
  roomGroup.add(tvBezel, screen)

  const tvLight = new THREE.PointLight(0x8b9dff, 0, 3.4)
  tvLight.position.set(1.35, 1.5, -1.6)
  tvState.light = tvLight
  roomGroup.add(tvLight)

  // 壁画：星空 + T♥L
  const starArtTex = makeCanvasTexture((ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h)
    grad.addColorStop(0, '#101636')
    grad.addColorStop(1, '#2b1e4e')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#fff'
    for (const [x, y, r] of [
      [40, 46, 3],
      [110, 78, 2.2],
      [76, 130, 2.6],
      [170, 52, 2.4],
      [190, 120, 2],
      [30, 150, 2.2],
    ]) {
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
  })
  const starArt = new THREE.Mesh(
    new THREE.PlaneGeometry(0.78, 0.58),
    new THREE.MeshStandardMaterial({ map: starArtTex, roughness: 0.9 }),
  )
  starArt.position.set(-1.15, 1.62, -1.985)
  roomGroup.add(starArt)

  const heartArtTex = makeCanvasTexture((ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h)
    grad.addColorStop(0, '#2b1e4e')
    grad.addColorStop(1, '#101636')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
    ctx.font = '600 64px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#fb7dc0'
    ctx.fillText('T ♥ L', w / 2, h / 2 - 6)
  })
  const heartArt = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.62),
    new THREE.MeshStandardMaterial({ map: heartArtTex, roughness: 0.9 }),
  )
  heartArt.position.set(0.05, 1.7, -1.985)
  roomGroup.add(heartArt)

  // 窗（左墙）：星空
  const winTex = makeCanvasTexture((ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h)
    grad.addColorStop(0, '#0c1230')
    grad.addColorStop(1, '#1c2350')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#fff'
    for (const [x, y, r] of [
      [36, 40, 2.6],
      [96, 66, 2],
      [60, 110, 2.4],
      [130, 90, 2],
      [150, 30, 2.2],
    ]) {
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
  })
  const winFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 1.15, 1.5),
    new THREE.MeshStandardMaterial({ color: 0xd8c49a, roughness: 0.6 }),
  )
  winFrame.position.set(-2.79, 1.55, -0.4)
  roomGroup.add(winFrame)
  const winGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(1.34, 1.0),
    new THREE.MeshStandardMaterial({ map: winTex, roughness: 0.4, emissive: 0x1c2350, emissiveIntensity: 0.55 }),
  )
  winGlass.rotation.y = Math.PI / 2
  winGlass.position.set(-2.72, 1.55, -0.4)
  roomGroup.add(winGlass)

  // 台灯
  const lamp = new THREE.Group()
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.04, 1.3, 10),
    new THREE.MeshStandardMaterial({ color: 0xc9b28a, roughness: 0.5 }),
  )
  pole.position.y = 0.65
  const shade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.24, 0.3, 16, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xf6d794, roughness: 0.7, side: THREE.DoubleSide }),
  )
  shade.position.y = 1.36
  lampState.shade = shade
  const lampGlowLight = new THREE.PointLight(0xffd9a0, 2.6, 4.2)
  lampGlowLight.position.y = 1.3
  lampState.light = lampGlowLight
  lamp.add(pole, shade, lampGlowLight)
  lamp.position.set(-2.3, 0.06, 1.2)
  const lampHit = new THREE.Mesh(
    new THREE.SphereGeometry(0.3),
    new THREE.MeshBasicMaterial({ visible: false }),
  )
  lampHit.position.y = 1.1
  lampHit.userData = { interactive: true, kind: 'lamp' }
  lamp.add(lampHit)
  roomGroup.add(lamp)

  // 绿植
  const plant = new THREE.Group()
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.1, 0.24, 12),
    new THREE.MeshStandardMaterial({ color: 0xc96f4a, roughness: 0.85 }),
  )
  pot.position.y = 0.12
  plant.add(pot)
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x6cbf80, roughness: 0.8 })
  for (const [lx, s, r] of [
    [-0.05, 0.34, -0.4],
    [0.02, 0.42, 0],
    [0.08, 0.3, 0.5],
  ]) {
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 0), leafMat)
    leaf.position.set(lx, 0.3 + s * 0.5, 0)
    leaf.scale.set(1, s / 0.3, 1)
    leaf.rotation.z = r
    leaf.castShadow = true
    plant.add(leaf)
  }
  plant.position.set(2.3, 0.06, -1.4)
  roomGroup.add(plant)

  // 屋内暖光主灯
  const roomWarm = new THREE.PointLight(0xffd9b0, 2.2, 7.5)
  roomWarm.position.set(0, 2.5, 0.4)
  roomGroup.add(roomWarm)
}

// ---------- 尺寸与渲染循环 ----------
function resize(): void {
  if (!renderer || !camera || !canvasRef.value) return
  const el = canvasRef.value.parentElement ?? canvasRef.value
  const w = el.clientWidth
  const h = el.clientHeight
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
}

function tick(now: number): void {
  if (disposed || !renderer || !scene || !camera) return
  stepCamera(now)
  if (world) {
    world.rotation.y = yaw
    world.rotation.x = pitch
  }
  if (houseGroupState.group) {
    houseGroupState.group.visible = phase.value !== 'inside' && phase.value !== 'leaving'
    const bob = phase.value === 'far' && !reducedMotion ? Math.sin(now / 900) * 0.07 : 0
    houseGroupState.group.position.y = bob
  }
  if (roomGroup) {
    roomGroup.visible = phase.value === 'inside'
  }
  if (catGroup.group) {
    const s = 1 + Math.sin(now / 520) * 0.035
    catGroup.group.scale.set(1, s, 1)
  }
  if (tvState.screen && tvState.light) {
    const on = tvOn.value && phase.value === 'inside'
    const mat = tvState.screen.material as THREE.MeshBasicMaterial
    mat.color.setHex(on ? 0x9aa8ff : 0x0a0d1f)
    tvState.light.intensity = on ? 1.4 + Math.sin(now / 240) * 0.35 : 0
  }
  if (lampState.light && lampState.shade) {
    const on = lightsOn.value && phase.value === 'inside'
    const target = on ? 2.6 : 0
    lampState.light.intensity += (target - lampState.light.intensity) * 0.12
    const shadeMat = lampState.shade.material as THREE.MeshStandardMaterial
    shadeMat.color.setHex(on ? 0xf6d794 : 0x8d7f5f)
  }
  camera.lookAt(camTarget)
  renderer.render(scene, camera)
  rafId = requestAnimationFrame(tick)
}

function onResize(): void {
  resize()
}

onMounted(() => {
  reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  buildScene()
  resize()
  window.addEventListener('resize', onResize)
  rafId = requestAnimationFrame(tick)
})

onBeforeUnmount(() => {
  disposed = true
  cancelAnimationFrame(rafId)
  window.removeEventListener('resize', onResize)
  renderer?.dispose()
  renderer = null
  scene = null
  world = null
  houseGroup = null
  roomGroup = null
})
</script>

<template>
  <div class="nest-page" :data-phase="phase">
    <header class="nest-top">
      <RouterLink class="back-link glass-chip" to="/" aria-label="返回主页">← 主页</RouterLink>
      <span class="nest-title">我们的小窝</span>
      <span class="top-spacer" aria-hidden="true"></span>
    </header>

    <div
      class="nest-stage"
      :class="{ 'is-dragging': dragging }"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
    >
      <canvas ref="canvasRef" class="nest-canvas"></canvas>
      <p class="hint" aria-hidden="true">
        {{ phase === 'far' ? '拖动环视 · 它就悬浮在这片星空里' : '拖动环视 · 点电视和灯试试' }}
      </p>
    </div>

    <button v-if="phase === 'far'" class="enter-btn glass" type="button" @click="enterNest">进入小窝</button>
    <button v-if="phase === 'inside'" class="exit-btn glass" type="button" @click="leaveNest">← 远观</button>
  </div>
</template>

<style scoped>
.nest-page {
  min-height: 100vh;
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.nest-top {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px 20px;
  position: relative;
  z-index: 30;
}

.back-link {
  padding: 8px 16px;
  font-size: 13.5px;
  color: var(--text-normal);
  text-decoration: none;
}

.nest-title {
  font-family: 'Pacifico', cursive;
  font-size: 21px;
  color: var(--text-strong);
  text-shadow: 0 2px 14px rgba(2, 6, 23, 0.55);
}

.top-spacer {
  flex: 1;
}

.nest-stage {
  flex: 1;
  position: relative;
  touch-action: none;
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
}

.nest-stage.is-dragging {
  cursor: grabbing;
}

.nest-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

.hint {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 8vh;
  text-align: center;
  font-size: 13px;
  color: var(--text-dim);
  letter-spacing: 0.08em;
  pointer-events: none;
  text-shadow: 0 2px 10px rgba(2, 6, 23, 0.6);
}

.enter-btn,
.exit-btn {
  position: absolute;
  z-index: 30;
  cursor: pointer;
  transition: transform 0.25s var(--ease-spring), background 0.25s;
}

.enter-btn {
  left: 50%;
  bottom: 13vh;
  transform: translateX(-50%);
  padding: 13px 34px;
  border-radius: 999px;
  font-size: 15px;
  font-weight: 600;
  color: #fff;
  background: linear-gradient(135deg, #818cf8, #6366f1 55%, #d946ef);
  border: 1px solid rgba(255, 255, 255, 0.3);
  box-shadow: 0 10px 30px rgba(99, 102, 241, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.35);
}

.enter-btn:hover {
  transform: translateX(-50%) translateY(-2px);
  filter: brightness(1.08);
}

.exit-btn {
  left: 20px;
  bottom: 20px;
  padding: 9px 18px;
  border-radius: 12px;
  font-size: 13.5px;
  font-weight: 500;
  color: var(--text-normal);
  background: rgba(13, 18, 42, 0.6);
  backdrop-filter: blur(14px);
  border: 1px solid rgba(255, 255, 255, 0.16);
}

.exit-btn:hover {
  background: rgba(13, 18, 42, 0.8);
  color: var(--text-strong);
  transform: translateY(-2px);
}

@media (prefers-reduced-motion: reduce) {
  .enter-btn,
  .exit-btn {
    transition-duration: 0.15s;
  }
}
</style>
