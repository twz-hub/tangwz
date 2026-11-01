import * as THREE from 'three'
import { buildHouse } from './build-house'
import { buildRoom } from './build-room'
import { buildRoomDecor } from './build-room-decor'
import { meteorTexture } from './helpers'

export type NestPhase = 'far' | 'entering' | 'inside' | 'leaving'

// 电视频道：0 关屏 / 1 暖色电影 / 2 夜色山月（屏保纹理）
const TV_CHANNELS: Array<{ color: number; light: number; bright: number }> = [
  { color: 0x0a0d1f, light: 0x8b9dff, bright: 0 },
  { color: 0xffc9a0, light: 0xffc98a, bright: 1.35 },
  { color: 0xffffff, light: 0x8b9dff, bright: 1.5 },
]

const FAR_CAM = new THREE.Vector3(7.6, 3.4, 10.6)
const FAR_TARGET = new THREE.Vector3(0, 1.2, 0)
const INSIDE_CAM = new THREE.Vector3(1.3, 1.9, 5.9)
const INSIDE_TARGET = new THREE.Vector3(-0.2, 1.15, -0.8)

export class NestScene {
  phase: NestPhase = 'far'
  lightsOn = true
  dragging = false

  private renderer: THREE.WebGLRenderer
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private world: THREE.Group
  private houseGroup: THREE.Group
  private smoke: THREE.Sprite[]
  private fireflies: THREE.Sprite[]
  private meteor: THREE.Sprite
  private meteorActiveUntil = 0
  private meteorStart = new THREE.Vector3()
  private meteorDir = new THREE.Vector3()
  private nextMeteorAt = 2500
  private wobbleTarget: THREE.Object3D | null = null
  private wobbleBaseZ = 0
  private wobbleUntil = 0
  private roomGroup: THREE.Group
  private cat: THREE.Group
  private catHead: THREE.Mesh
  private catTail: THREE.Mesh
  private tvScreen: THREE.Mesh
  private tvLight: THREE.PointLight
  private screenMap: THREE.Texture | null = null
  private firePlanes: THREE.Sprite[]
  private fireLight: THREE.PointLight
  private firePatch: THREE.Mesh
  private yarn: THREE.Mesh
  private lampLight: THREE.PointLight
  private lampShade: THREE.Mesh
  private hourHand: THREE.Mesh
  private minuteHand: THREE.Mesh
  private moonLight: THREE.DirectionalLight
  private hemiLight: THREE.HemisphereLight
  private leaves: THREE.Mesh[]
  private dust: THREE.Points
  private tvChannel = 2
  private catMeowUntil = 0
  private fireFlareUntil = 0
  private yarnSpinUntil = 0
  private hoverCheckAt = 0
  private clock = new THREE.Clock()
  private rafId = 0
  private disposed = false
  private reducedMotion: boolean

  private camPos = FAR_CAM.clone()
  private camTarget = FAR_TARGET.clone()
  private camTween: { from: THREE.Vector3; to: THREE.Vector3; fromT: THREE.Vector3; toT: THREE.Vector3; start: number; dur: number; onDone?: () => void } | null = null
  private yaw = 0
  private pitch = 0.04
  private velYaw = 0
  private velPitch = 0
  private pointerId: number | null = null
  private lastX = 0
  private lastY = 0
  private moved = 0

  constructor(canvas: HTMLCanvasElement, reducedMotion: boolean) {
    this.reducedMotion = reducedMotion
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
    // 桌面 dpr=1 屏强制 1.5x 超采样（上限 2）；触屏设备降采样保帧率
    const coarse = window.matchMedia('(pointer: coarse)').matches
    this.renderer.setPixelRatio(coarse ? Math.min(window.devicePixelRatio || 1, 1.5) : Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 2))
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 0.74
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap

    this.scene = new THREE.Scene()
    this.scene.fog = new THREE.Fog(0x0b1020, 17, 36)

    this.camera = new THREE.PerspectiveCamera(46, 1, 0.1, 100)
    this.camera.position.copy(this.camPos)
    this.camera.lookAt(this.camTarget)

    this.world = new THREE.Group()
    this.scene.add(this.world)

    this.scene.add(this.hemiLight = new THREE.HemisphereLight(0x8b96cc, 0x2a2438, 0.2))
    // 月光不投影：屋顶阴影锥会吞掉远观屋身，吊顶漏光还会在屋内墙上打出锐利三角斑
    this.moonLight = new THREE.DirectionalLight(0xbcd0ff, 1.15)
    this.moonLight.position.set(-6, 8, 6)
    this.scene.add(this.moonLight)

    // 流星：偶发划过夜空（挂 scene 空间不随环视转）
    this.meteor = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: meteorTexture(),
        color: 0xdde6ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        rotation: -0.65,
      }),
    )
    this.meteor.scale.set(2.6, 0.16, 1)
    this.meteor.visible = false
    this.scene.add(this.meteor)

    const house = buildHouse()
    this.houseGroup = house.group
    this.smoke = house.smoke
    this.fireflies = house.fireflies
    this.world.add(this.houseGroup)
    const room = buildRoom()
    this.roomGroup = room.group
    this.cat = room.cat
    this.catHead = room.catHead
    this.catTail = room.catTail
    this.yarn = room.yarn
    this.world.add(this.roomGroup)
    const decor = buildRoomDecor()
    this.firePatch = decor.firePatch
    this.tvScreen = decor.tvScreen
    this.tvLight = decor.tvLight
    this.fireLight = decor.fireLight
    this.firePlanes = decor.firePlanes
    this.lampLight = decor.lampLight
    this.lampShade = decor.lampShade
    this.hourHand = decor.hourHand
    this.minuteHand = decor.minuteHand
    this.leaves = decor.leaves
    this.dust = decor.dust
    this.screenMap = (decor.tvScreen.material as THREE.MeshBasicMaterial).map
    this.roomGroup.add(decor.group)
  }

  enterNest(): void {
    if (this.phase !== 'far') return
    this.phase = 'entering'
    this.tweenCamera(new THREE.Vector3(0, 1.5, 5.2), new THREE.Vector3(0, 1.25, 0), 1100, () => {
      this.phase = 'inside'
      this.yaw = 0
      this.pitch = 0.05
      this.velYaw = 0
      this.velPitch = 0
      this.world.rotation.set(0, 0, 0)
      this.tweenCamera(INSIDE_CAM, INSIDE_TARGET, 1000)
    })
  }

  leaveNest(): void {
    if (this.phase !== 'inside') return
    this.phase = 'leaving'
    this.tweenCamera(FAR_CAM.clone(), FAR_TARGET.clone(), 1050, () => {
      this.phase = 'far'
    })
  }

  pointerDown(event: PointerEvent, el: HTMLElement): void {
    if (this.phase === 'entering' || this.phase === 'leaving') return
    this.pointerId = event.pointerId
    this.lastX = event.clientX
    this.lastY = event.clientY
    this.moved = 0
    this.velYaw = 0
    this.velPitch = 0
    this.dragging = true
    // setPointerCapture 在极端时序下会抛 NotFoundError（不影响拖动数学），兜住
    try {
      el.setPointerCapture(event.pointerId)
    } catch {
      /* 捕获失败仅影响指针越界跟踪 */
    }
  }

  pointerMove(event: PointerEvent): void {
    if (this.pointerId !== null) {
      if (this.pointerId !== event.pointerId) return
      const dx = event.clientX - this.lastX
      const dy = event.clientY - this.lastY
      this.lastX = event.clientX
      this.lastY = event.clientY
      this.moved += Math.abs(dx) + Math.abs(dy)
      this.yaw += dx * 0.0045
      this.pitch = Math.max(-0.1, Math.min(0.26, this.pitch + dy * 0.0022))
      this.velYaw = dx * 0.0032
      this.velPitch = dy * 0.0012
      return
    }
    // 悬停探测（节流 90ms）：命中互动件变手型
    if (this.phase !== 'inside') return
    const now = performance.now()
    if (now - this.hoverCheckAt < 90) return
    this.hoverCheckAt = now
    const el = this.renderer.domElement
    const rect = el.getBoundingClientRect()
    const ndc = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    )
    const ray = new THREE.Raycaster()
    ray.setFromCamera(ndc, this.camera)
    const hits = ray.intersectObjects(this.world.children, true)
    const hit = hits.find((h) => (h.object as THREE.Mesh).userData?.interactive)
    el.style.cursor = hit ? 'pointer' : ''
  }

  pointerUp(event: PointerEvent, el: HTMLElement): void {
    if (this.pointerId !== event.pointerId) return
    this.pointerId = null
    this.dragging = false
    if (this.moved < 8) {
      const rect = el.getBoundingClientRect()
      const ndc = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      )
      const ray = new THREE.Raycaster()
      ray.setFromCamera(ndc, this.camera)
      const hits = ray.intersectObjects(this.world.children, true)
      const hit = hits.find((h) => (h.object as THREE.Mesh).userData?.interactive)
      const kind = hit ? ((hit.object as THREE.Mesh).userData.kind as string) : ''
      if (kind === 'tv') {
        // 换台循环：关屏 → 暖色电影 → 夜色山月
        this.tvChannel = (this.tvChannel + 1) % TV_CHANNELS.length
      } else if (kind === 'lamp') {
        this.lightsOn = !this.lightsOn
      } else if (kind === 'sofa') {
        // 点沙发：猫抬头看 0.9 秒
        this.catMeowUntil = performance.now() + 900
      } else if (kind === 'fire') {
        // 点壁炉：火苗窜高 1 秒
        this.fireFlareUntil = performance.now() + 1000
      } else if (kind === 'yarn') {
        // 点毛线球：滚起来逗猫
        this.yarnSpinUntil = performance.now() + 1600
      } else if (kind === 'art' && hit) {
        // 点挂画：晃一晃再回正
        this.wobbleTarget = hit.object
        this.wobbleBaseZ = hit.object.rotation.z
        this.wobbleUntil = performance.now() + 1300
      }
    }
  }

  get draggingNow(): boolean {
    return this.dragging
  }

  resize(w: number, h: number): void {
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  start(): void {
    const loop = (nowMs: number): void => {
      if (this.disposed) return
      this.frame(nowMs)
      this.rafId = requestAnimationFrame(loop)
    }
    this.rafId = requestAnimationFrame(loop)
  }

  private tweenCamera(to: THREE.Vector3, toT: THREE.Vector3, dur: number, onDone?: () => void): void {
    this.camTween = {
      from: this.camPos.clone(),
      to: to.clone(),
      fromT: this.camTarget.clone(),
      toT: toT.clone(),
      start: performance.now(),
      dur,
      onDone,
    }
  }

  private stepCamera(now: number): void {
    if (!this.camTween) return
    const p = Math.min(1, (now - this.camTween.start) / this.camTween.dur)
    const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2
    this.camPos.lerpVectors(this.camTween.from, this.camTween.to, eased)
    this.camTarget.lerpVectors(this.camTween.fromT, this.camTween.toT, eased)
    if (p >= 1) {
      const done = this.camTween.onDone
      this.camTween = null
      done?.()
    }
  }

  private frame(nowMs: number): void {
    const t = this.clock.getElapsedTime() * 1000
    this.stepCamera(nowMs)

    if (!this.dragging && (Math.abs(this.velYaw) > 0.0001 || Math.abs(this.velPitch) > 0.0001)) {
      this.yaw += this.velYaw
      this.pitch = Math.max(-0.1, Math.min(0.24, this.pitch + this.velPitch))
      this.velYaw *= 0.93
      this.velPitch *= 0.9
    }
    // 环视限位：屋内 ±37°、远观 ±69°，保证房间不转出画面
    const maxYaw = this.phase === 'inside' ? 0.65 : 1.2
    this.yaw = Math.max(-maxYaw, Math.min(maxYaw, this.yaw))
    this.world.rotation.y = this.yaw
    this.world.rotation.x = this.pitch

    this.houseGroup.visible = this.phase !== 'inside' && this.phase !== 'leaving'
    this.roomGroup.visible = this.phase === 'inside'

    // 照明随阶段过渡：远观月光为主，屋内纯暖光
    const wantMoon = this.phase === 'inside' ? 0 : 3.2
    const wantHemi = this.phase === 'inside' ? 0.2 : 0.62
    this.moonLight.intensity += (wantMoon - this.moonLight.intensity) * 0.05
    this.hemiLight.intensity += (wantHemi - this.hemiLight.intensity) * 0.05

    const bob = this.phase === 'far' && !this.reducedMotion ? Math.sin(t / 900) * 0.07 : 0
    this.houseGroup.position.y = bob

    // 远观氛围：炊烟 / 萤火虫 / 流星
    if (this.phase !== 'inside') {
      this.smoke.forEach((p) => {
        const ph = (((t / 5200 + (p.userData.phase as number)) % 1) + 1) % 1
        p.position.set(0.95 + Math.sin(ph * 9 + (p.userData.phase as number) * 9) * 0.14 * ph, 3.25 + ph * 1.9, -0.5)
        const s = 0.25 + ph * 0.8
        p.scale.set(s, s, 1)
        ;(p.material as THREE.SpriteMaterial).opacity = 0.36 * (1 - ph) * Math.min(1, ph * 6)
      })
      this.fireflies.forEach((f) => {
        const sd = f.userData.seed as { a: number; r: number; y: number; sp: number }
        const a = sd.a + (t / 1000) * sd.sp
        f.position.set(Math.cos(a) * sd.r, -0.2 + sd.y + Math.sin(t / 700 + sd.a * 3) * 0.18, Math.sin(a) * sd.r)
        ;(f.material as THREE.SpriteMaterial).opacity = 0.4 + Math.sin(t / 300 + sd.a * 7) * 0.32
      })
      if (!this.meteor.visible && nowMs > this.nextMeteorAt) {
        this.meteorStart.set(-8 - Math.random() * 3, 6.5 + Math.random() * 2, -11 + Math.random() * 4)
        this.meteorDir.set(1.15, -0.5, 0.55).normalize()
        this.meteor.visible = true
        this.meteorActiveUntil = nowMs + 950
      }
      if (this.meteor.visible) {
        const p = 1 - (this.meteorActiveUntil - nowMs) / 950
        if (p >= 1) {
          this.meteor.visible = false
          this.nextMeteorAt = nowMs + 7000 + Math.random() * 9000
        } else {
          this.meteor.position.copy(this.meteorStart).addScaledVector(this.meteorDir, p * 6.5)
          ;(this.meteor.material as THREE.SpriteMaterial).opacity = Math.sin(p * Math.PI) * 0.9
        }
      }
    } else {
      this.meteor.visible = false
    }

    const catS = 1 + Math.sin(t / 520) * 0.035
    this.cat.scale.set(1, catS, 1)
    // 点沙发：猫抬头张望 + 尾巴快摇；平时慢摇
    const meowing = nowMs < this.catMeowUntil
    this.catHead.rotation.z += ((meowing ? 0.5 : 0) - this.catHead.rotation.z) * 0.16
    this.catHead.position.y = 0.05 + this.catHead.rotation.z * 0.06
    this.catTail.rotation.z = meowing ? Math.sin(t / 130) * 0.6 : Math.sin(t / 700) * 0.35
    // 点挂画：晃动衰减回正
    if (this.wobbleTarget && nowMs < this.wobbleUntil) {
      const p = 1 - (this.wobbleUntil - nowMs) / 1300
      this.wobbleTarget.rotation.z = this.wobbleBaseZ + Math.sin(p * 22) * 0.09 * (1 - p)
    } else if (this.wobbleTarget) {
      this.wobbleTarget.rotation.z = this.wobbleBaseZ
      this.wobbleTarget = null
    }

    const now = new Date()
    const hA = ((now.getHours() % 12) / 12 + now.getMinutes() / 720) * Math.PI * 2
    const mA = (now.getMinutes() / 60 + now.getSeconds() / 3600) * Math.PI * 2
    this.hourHand.rotation.z = -hA
    this.minuteHand.rotation.z = -mA

    this.leaves.forEach((m, i) => {
      m.rotation.z = (i - 1) * 0.45 + Math.sin(t / 1400 + i * 1.8) * 0.07
    })
    this.dust.rotation.y = t / 24000

    // 壁炉火光摇曳（点击后火苗窜高 1 秒，地面光斑同步）
    const flaring = nowMs < this.fireFlareUntil
    const flareK = flaring ? 1.5 : 1
    this.fireLight.intensity = (1.6 + Math.sin(t / 130) * 0.35 + Math.sin(t / 47) * 0.2) * flareK
    const patchMat = this.firePatch.material as THREE.MeshBasicMaterial
    patchMat.opacity = (0.4 + Math.sin(t / 130) * 0.1 + Math.sin(t / 47) * 0.06) * (flaring ? 1.6 : 1)
    this.firePlanes.forEach((f, i) => {
      f.scale.y = (0.62 + Math.sin(t / 180 + i * 2.1) * 0.1) * flareK
      ;(f.material as THREE.SpriteMaterial).rotation = Math.sin(t / 260 + i * 1.4) * 0.08
    })
    // 毛线球：点击后滚动 1.6 秒
    if (nowMs < this.yarnSpinUntil) {
      this.yarn.rotation.x += 0.22
      this.yarn.rotation.y += 0.09
      this.yarn.position.y = 0.09 + Math.abs(Math.sin(t / 90)) * 0.05
    } else {
      this.yarn.rotation.x *= 0.9
      this.yarn.rotation.y *= 0.9
      this.yarn.position.y += (0.09 - this.yarn.position.y) * 0.1
    }

    // 电视频道：0 关屏 / 1 暖色电影 / 2 夜色山月（屏保纹理）
    const ch = TV_CHANNELS[this.tvChannel]
    const tvMat = this.tvScreen.material as THREE.MeshBasicMaterial
    const wantMap = this.tvChannel === 2 ? this.screenMap : null
    if (tvMat.map !== wantMap) {
      tvMat.map = wantMap
      tvMat.needsUpdate = true
    }
    tvMat.color.setHex(ch.color)
    this.tvLight.color.setHex(ch.light)
    const tvTarget = this.phase === 'inside' ? ch.bright : 0
    this.tvLight.intensity += (tvTarget * (1 + Math.sin(t / 240) * 0.22) - this.tvLight.intensity) * 0.14

    const lampOn = this.lightsOn && this.phase === 'inside'
    const lampTarget = lampOn ? 2.0 : 0
    this.lampLight.intensity += (lampTarget - this.lampLight.intensity) * 0.12
    const shadeMat = this.lampShade.material as THREE.MeshStandardMaterial
    shadeMat.color.setHex(lampOn ? 0xf6d794 : 0x8d7f5f)

    this.camera.position.copy(this.camPos)
    this.camera.lookAt(this.camTarget)
    this.renderer.render(this.scene, this.camera)
  }

  dispose(): void {
    this.disposed = true
    cancelAnimationFrame(this.rafId)
    this.renderer.dispose()
  }
}
