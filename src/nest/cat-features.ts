import * as THREE from 'three'

// Feature anchors are in head-mesh local space; the parent mesh scale is applied later.
const HEAD_RADIUS_X = 0.185 * 0.98
const HEAD_RADIUS_Y = 0.185 * 0.95
const HEAD_RADIUS_Z = 0.185 * 0.94
const EYE_HALF_WIDTH = 0.029
export const CAT_IRIS_RADIUS_X = 0.024
export const CAT_IRIS_RADIUS_Y = 0.0178

/** Slightly fuller cheek line that returns to a narrow, rounded chin. */
export function catHeadCheekScale(y: number): number {
  return 1 + Math.exp(-(((y + 0.05) / 0.052) ** 2)) * 0.12
}

export function catTorsoTaperScale(normalizedY: number): number {
  return 1 - THREE.MathUtils.clamp(normalizedY, -1, 1) * 0.13
}

/** Twin muzzle cushions are displaced into the head field, never floating pads. */
export function catHeadMuzzleProjectionZ(x: number, y: number): number {
  let projection = 0
  for (const center of [-0.028, 0.028]) {
    const dx = (x - center) / 0.018
    const dy = (y + 0.061) / 0.018
    projection += 0.018 * Math.exp(-0.5 * (dx * dx + dy * dy))
  }
  return projection
}

/** Soft twin-lobe pigment mask for the muzzle, painted into the continuous coat. */
export function catMuzzleTintWeight(x: number, y: number): number {
  const lobe = (center: number) =>
    Math.exp(-(((x - center) / 0.022) ** 2 + ((y + 0.061) / 0.018) ** 2) * 0.5)
  return THREE.MathUtils.clamp((lobe(-0.028) + lobe(0.028)) * 0.76, 0, 1)
}

/** Front surface of the shaped head used by both feature placement and the shell field. */
export function catHeadFrontSurfaceZ(x: number, y: number): number {
  const nx = x / (HEAD_RADIUS_X * catHeadCheekScale(y))
  const ny = y / HEAD_RADIUS_Y
  return HEAD_RADIUS_Z * Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny))
    + catHeadMuzzleProjectionZ(x, y)
}

// Pinna: a single closed surface from the bowl, over its rolled rim and around the back.
export function catEarGeometry(coat: THREE.Color): THREE.BufferGeometry {
  const outline = new THREE.Shape()
  outline.moveTo(-0.066, -0.035)
  outline.bezierCurveTo(-0.031, -0.046, 0.035, -0.043, 0.062, -0.027)
  outline.bezierCurveTo(0.054, 0.022, 0.037, 0.073, 0.017, 0.105)
  outline.bezierCurveTo(0.009, 0.118, 0.001, 0.119, -0.011, 0.103)
  outline.bezierCurveTo(-0.035, 0.078, -0.063, 0.012, -0.066, -0.035)
  const steps = 40
  const edge = Array.from({ length: steps }, (_, i) => outline.getPointAt(i / steps))
  const blush = new THREE.Color(0xd0a6a1)
  const warmRim = new THREE.Color(0xe4c6bf)
  const rings = [
    { r: 0.26, z: 0.004, c: blush },
    { r: 0.55, z: 0.010, c: blush },
    { r: 0.76, z: 0.022, c: warmRim },
    { r: 0.90, z: 0.028, c: coat },
    { r: 0.99, z: 0.015, c: coat },
    { r: 1.00, z: 0.000, c: coat },
    { r: 0.87, z: -0.023, c: coat },
    { r: 0.55, z: -0.034, c: coat },
  ]
  const centerY = 0.023
  const positions = [0, centerY, 0.000]
  const colors = blush.toArray()
  const indices: number[] = []
  for (const [j, { r, z, c }] of rings.entries()) {
    for (const [i, p] of edge.entries()) {
      const y = THREE.MathUtils.lerp(centerY, p.y, r)
      const backset = Math.max(0, y - 0.042) * 0.20
      positions.push(p.x * r, y, z - backset)
      colors.push(c.r, c.g, c.b)
      const a = 1 + j * steps + i
      const b = 1 + j * steps + (i + 1) % steps
      if (j === 0) indices.push(0, a, b)
      else indices.push(a - steps, a, b, a - steps, b, b - steps)
    }
  }
  const back = positions.length / 3
  positions.push(0, centerY, -0.039)
  colors.push(coat.r, coat.g, coat.b)
  for (let i = 0; i < steps; i++) {
    const start = 1 + (rings.length - 1) * steps
    indices.push(start + i, back, start + (i + 1) % steps)
  }
  return surface(positions, indices, { color: colors })
}

function surface(positions: number[], indices: number[], attributes: { color?: number[]; uv?: number[] }): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  if (attributes.color) geometry.setAttribute('color', new THREE.Float32BufferAttribute(attributes.color, 3))
  if (attributes.uv) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(attributes.uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const EYE_RADIUS_UV = 0.025
const EYE_STEPS = 48

// Eye layers follow the head ellipsoid so the iris sits on the face, not on a raised eyeball.
export function catEyeGeometry(
  coat: THREE.Color,
  centerX: number,
  centerY: number,
): { lens: THREE.BufferGeometry; lids: THREE.BufferGeometry } {
  const xy = (i: number, r: number) => {
    const angle = i / EYE_STEPS * Math.PI * 2
    const x = Math.cos(angle), y = Math.sin(angle)
    return [
      x * EYE_HALF_WIDTH * r,
      y * (y < 0 ? 0.017 : 0.021) * (1 - 0.2 * Math.abs(x)) * r
        + Math.abs(x) * 0.0012 * r,
    ] as const
  }
  const surfaceDelta = (x: number, y: number) =>
    catHeadFrontSurfaceZ(centerX + x, centerY + y) - catHeadFrontSurfaceZ(centerX, centerY)
  const lensPositions = [0, 0, 0.00020]
  const lensUvs = [0.5, 0.5]
  const lensColors: number[] = new THREE.Color(0xf4eee8).toArray()
  const lensIndices: number[] = []
  const lensRings = [0.36, 0.68, 1]
  for (const [ring, radius] of lensRings.entries()) {
    for (let i = 0; i < EYE_STEPS; i++) {
      const [x, y] = xy(i, radius)
      lensPositions.push(x, y, surfaceDelta(x, y) + THREE.MathUtils.lerp(0.00018, 0.00008, radius))
      lensUvs.push(0.5 + x / (2 * EYE_RADIUS_UV), 0.5 + y / (2 * EYE_RADIUS_UV))
      const fill = 0.16 + (1 - radius) * 0.12
      const color = coat.clone().lerp(new THREE.Color(0xf9f3ed), fill)
      lensColors.push(color.r, color.g, color.b)
    const next = (i + 1) % EYE_STEPS
      if (ring === 0) lensIndices.push(0, 1 + i, 1 + next)
      else {
        const inner = 1 + (ring - 1) * EYE_STEPS
        const outer = 1 + ring * EYE_STEPS
        lensIndices.push(inner + i, outer + i, outer + next, inner + i, outer + next, inner + next)
      }
    }
  }
  const lens = surface(lensPositions, lensIndices, { color: lensColors, uv: lensUvs })

  const lidPositions: number[] = []
  const lidColors: number[] = []
  const lidIndices: number[] = []
  const lash = coat.clone().lerp(new THREE.Color(0xa99890), 0.10)
  const softLash = coat.clone().lerp(lash, 0.38)
  const lidRings = [
    { r: 0.985, z: 0.00014, c: lash },
    { r: 1.025, z: 0.00008, c: softLash },
    { r: 1.10, z: -0.00025, c: coat },
    { r: 1.18, z: -0.0014, c: coat },
  ]
  for (const [j, { r, z, c }] of lidRings.entries()) {
    for (let i = 0; i < EYE_STEPS; i++) {
      const [x, y] = xy(i, r)
      lidPositions.push(x, y, surfaceDelta(x, y) + z)
      lidColors.push(c.r, c.g, c.b)
      if (j > 0) {
        const inner = (j - 1) * EYE_STEPS
        const outer = j * EYE_STEPS
        const next = (i + 1) % EYE_STEPS
        lidIndices.push(inner + i, outer + i, outer + next, inner + i, outer + next, inner + next)
      }
    }
  }
  return { lens, lids: surface(lidPositions, lidIndices, { color: lidColors }) }
}

export function catIrisTexture(): THREE.DataTexture {
  const size = 256
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size * 2 - 1
    const v = (y + 0.5) / size * 2 - 1
    const radius = Math.hypot(u, v)
    const angle = Math.atan2(v, u)
    const fibers = Math.sin(angle * 57 + radius * 9) * 10
      + Math.sin(angle * 87 - radius * 12) * 7 + Math.sin(angle * 29 + radius * 8) * 8
    const limb = THREE.MathUtils.smoothstep(radius, 0.72, 1)
    const inner = 1 - THREE.MathUtils.smoothstep(radius, 0.08, 0.28)
    const ring = Math.sin(radius * 35) * 5
    const shade = 1 - limb * 0.34 - inner * 0.16
    const iris = (103 + ring + fibers) * shade
    const index = (y * size + x) * 4
    data[index] = THREE.MathUtils.clamp(iris * 0.78, 0, 255)
    data[index + 1] = THREE.MathUtils.clamp(iris * 1.13, 0, 255)
    data[index + 2] = THREE.MathUtils.clamp(iris * 1.24, 0, 255)
    data[index + 3] = 255
  }
  const texture = new THREE.DataTexture(data, size, size)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

export function catNoseGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  shape.moveTo(0, -0.011)
  shape.bezierCurveTo(-0.0025, -0.009, -0.0085, -0.001, -0.011, 0.005)
  shape.quadraticCurveTo(-0.012, 0.010, -0.006, 0.0105)
  shape.quadraticCurveTo(0, 0.0115, 0.006, 0.0105)
  shape.quadraticCurveTo(0.012, 0.010, 0.011, 0.005)
  shape.bezierCurveTo(0.0085, -0.001, 0.0025, -0.009, 0, -0.011)
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.002, curveSegments: 12, bevelEnabled: true, bevelSize: 0.001, bevelThickness: 0.0014, bevelSegments: 4,
  })
}

// Root is a touch thicker and darker; the free end tapers without a blunt cap.
export function catWhiskerGeometry(path: THREE.CatmullRomCurve3): THREE.BufferGeometry {
  const segments = 24, sides = 6
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const frames = path.computeFrenetFrames(segments, false)
  const root = new THREE.Color(0xb09b94), tip = new THREE.Color(0xded1c9)
  const color = new THREE.Color()
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    const center = path.getPointAt(t)
    center.z = catHeadFrontSurfaceZ(center.x, center.y)
      + THREE.MathUtils.lerp(0.00055, 0.0019, THREE.MathUtils.smoothstep(t, 0, 0.45))
    const radius = THREE.MathUtils.lerp(0.00135, 0.00024, t)
    color.copy(root).lerp(tip, THREE.MathUtils.smoothstep(t, 0, 0.55))
    for (let j = 0; j < sides; j++) {
      const angle = j / sides * Math.PI * 2
      const v = center.clone().addScaledVector(frames.normals[i]!, Math.cos(angle) * radius)
        .addScaledVector(frames.binormals[i]!, Math.sin(angle) * radius)
      positions.push(v.x, v.y, v.z)
      colors.push(color.r, color.g, color.b)
      if (i > 0) {
        const a = (i - 1) * sides + j, b = (i - 1) * sides + (j + 1) % sides
        indices.push(a, b, a + sides, b, b + sides, a + sides)
      }
    }
  }
  return surface(positions, indices, { color: colors })
}
