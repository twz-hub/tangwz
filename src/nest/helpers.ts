import * as THREE from 'three'

/** Canvas 纹理工厂 */
export function makeCanvasTexture(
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
  tex.anisotropy = 8
  return tex
}

/** 长木板错缝铺贴，低对比纹理避免远看变成棋盘格。 */
export function woodTexture(base: string, dark: string): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = base
    ctx.fillRect(0, 0, w, h)
    const plankH = h / 12
    for (let row = 0; row < 12; row++) {
      const y = row * plankH
      ctx.globalAlpha = 0.08 + (row % 4) * 0.035
      ctx.fillStyle = dark
      ctx.fillRect(0, y, w, plankH)
      ctx.globalAlpha = 1
      ctx.fillStyle = 'rgba(58,52,41,0.13)'
      ctx.fillRect(0, y, w, 1.5)
      const jointX = ((row * 0.37) % 1) * w
      ctx.fillRect(jointX, y, 1.5, plankH)
      for (let grain = 0; grain < 6; grain++) {
        const grainY = y + (grain + 1) * plankH / 7
        ctx.lineWidth = 1
        ctx.strokeStyle = `rgba(73,61,43,${0.018 + (grain % 3) * 0.008})`
        ctx.beginPath()
        ctx.moveTo(0, grainY)
        ctx.bezierCurveTo(w * 0.28, grainY - 5, w * 0.68, grainY + 5, w, grainY + 1)
        ctx.stroke()
      }
    }
  }, 1024, 1024)
}

/** 柔和接触阴影贴图（家具脚下的暗斑，把物件"压"回地面） */
export function shadowBlobTexture(): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, w, h) => {
    const grad = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2)
    grad.addColorStop(0, 'rgba(0,0,0,0.5)')
    grad.addColorStop(0.55, 'rgba(0,0,0,0.2)')
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
  }, 128, 128)
}

/** 火苗贴图：泪滴形白心→黄→橙→透明，配加性混合 */
export function flameTexture(): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, w, h) => {
    ctx.translate(w / 2, h / 2)
    ctx.scale(0.62, 1)
    ctx.translate(-w / 2, -h / 2)
    const grad = ctx.createRadialGradient(w / 2, h * 0.68, 3, w / 2, h * 0.6, h * 0.52)
    grad.addColorStop(0, 'rgba(255,252,230,1)')
    grad.addColorStop(0.25, 'rgba(255,210,120,0.95)')
    grad.addColorStop(0.55, 'rgba(255,140,60,0.7)')
    grad.addColorStop(1, 'rgba(255,90,40,0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
  }, 128, 128)
}

/** 冷色月光地面光斑（窗外月光洒进来） */
export function moonPatchTexture(): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, w, h) => {
    const grad = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2)
    grad.addColorStop(0, 'rgba(200,215,255,0.55)')
    grad.addColorStop(0.6, 'rgba(190,205,255,0.18)')
    grad.addColorStop(1, 'rgba(190,205,255,0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
  }, 128, 128)
}

/** 石膏墙纹理：颗粒噪点 + 抹刀痕 */
export function plasterTexture(): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#e2e8e4'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 2600; i++) {
      const a = Math.random() * 0.035
      ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(60,80,74,${a})`
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2)
    }
    for (let i = 0; i < 14; i++) {
      ctx.strokeStyle = `rgba(255,255,255,${0.02 + Math.random() * 0.02})`
      ctx.lineWidth = 6 + Math.random() * 10
      ctx.beginPath()
      const y = Math.random() * h
      ctx.moveTo(0, y)
      ctx.quadraticCurveTo(w / 2, y + (Math.random() - 0.5) * 40, w, y + (Math.random() - 0.5) * 30)
      ctx.stroke()
    }
  }, 512, 512)
}

/** 织物纹理：近白底细织纹，配合材质 color 染色 */
export function fabricTexture(): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#f5f5f2'
    ctx.fillRect(0, 0, w, h)
    for (let y = 0; y < h; y += 3) {
      ctx.fillStyle = 'rgba(0,0,0,0.025)'
      ctx.fillRect(0, y, w, 1)
      ctx.fillStyle = 'rgba(255,255,255,0.1)'
      ctx.fillRect(0, y + 1, w, 1)
    }
    for (let x = 0; x < w; x += 4) {
      ctx.fillStyle = 'rgba(0,0,0,0.018)'
      ctx.fillRect(x, 0, 1, h)
    }
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.025})`
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 1)
    }
  }, 256, 256)
}

/** 火光地面光斑（壁炉前摇曳的暖光） */
export function firePatchTexture(): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, w, h) => {
    const grad = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2)
    grad.addColorStop(0, 'rgba(255,150,70,0.55)')
    grad.addColorStop(0.5, 'rgba(255,110,50,0.2)')
    grad.addColorStop(1, 'rgba(255,90,40,0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
  }, 128, 128)
}

/** 吊灯光晕（暖白径向） */
export function haloTexture(): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, w, h) => {
    const grad = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2)
    grad.addColorStop(0, 'rgba(255,236,200,0.6)')
    grad.addColorStop(0.45, 'rgba(255,220,170,0.18)')
    grad.addColorStop(1, 'rgba(255,210,160,0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
  }, 128, 128)
}

/** 毛线球缠线纹理 */
export function yarnTexture(): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#f0a5c0'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 10; i++) {
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(w / 2, h / 2, 6 + i * 6, Math.random() * Math.PI, Math.random() * Math.PI + Math.PI)
      ctx.stroke()
    }
    for (let i = 0; i < 8; i++) {
      ctx.strokeStyle = 'rgba(0,0,0,0.12)'
      ctx.beginPath()
      ctx.arc(w / 2, h / 2, 9 + i * 7, Math.random() * Math.PI * 2, Math.random() * Math.PI * 2 + 1.5)
      ctx.stroke()
    }
  }, 128, 128)
}

/** 烟雾蓬松贴图（烟囱冒烟） */
export function smokeTexture(): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, w, h) => {
    const grad = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2)
    grad.addColorStop(0, 'rgba(210,215,235,0.5)')
    grad.addColorStop(0.6, 'rgba(200,205,230,0.22)')
    grad.addColorStop(1, 'rgba(200,205,230,0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
  }, 128, 128)
}

/** 流星拖尾贴图（头亮尾淡） */
export function meteorTexture(): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, 0)
    grad.addColorStop(0, 'rgba(255,255,255,0)')
    grad.addColorStop(0.75, 'rgba(215,228,255,0.65)')
    grad.addColorStop(1, 'rgba(255,255,255,0.95)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
  }, 128, 16)
}

/** 标准 Box 网格（默认投影+受影） */
export function box(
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
