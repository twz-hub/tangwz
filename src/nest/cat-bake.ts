import * as THREE from 'three'
import type { CatQuality } from './build-cat.ts'

// 改动预烘焙几何或骨骼绑定时递增模型版本，并重新运行 npm run bake:cat。
const MODEL_REVISION = 12

// 猫外壳的预烘焙几何体：scripts/bake-cat.mjs 生成到 public/nest/，进小窝前异步取回，省掉现场 Marching Cubes。
export function catBakeUrl(quality: CatQuality): string {
  return `/nest/cat-coat-${quality}.bin?v=${MODEL_REVISION}`
}

// CAT4 adds linear RGB vertex colors after the quantized skin attributes.
const MAGIC = 0x34544143 // 'CAT4'
const HEADER_BYTES = 20
const align4 = (value: number) => (value + 3) & ~3

export function encodeCatBake(geometry: THREE.BufferGeometry): ArrayBuffer {
  const position = geometry.getAttribute('position').array as Float32Array
  const index = geometry.index!.array
  const skinIndex = geometry.getAttribute('skinIndex').array
  const skinWeight = geometry.getAttribute('skinWeight').array
  const colorAttribute = geometry.getAttribute('color')
  const n = position.length / 3
  const m = index.length
  if (colorAttribute && colorAttribute.count !== n) throw new Error('cat bake: color count must match positions')
  const wide = n > 65535 ? 4 : 2
  for (let i = 0; i < skinIndex.length; i++) if (skinIndex[i]! > 255) throw new Error('cat bake: bone index > 255')
  const indexBytes = align4(m * wide)
  const buffer = new ArrayBuffer(HEADER_BYTES + n * 12 + indexBytes + n * 8 + n * 3)
  new Uint32Array(buffer, 0, 5).set([MAGIC, n, m, wide, MODEL_REVISION])
  let offset = HEADER_BYTES
  new Float32Array(buffer, offset, n * 3).set(position); offset += n * 12
  ;(wide === 2 ? new Uint16Array(buffer, offset, m) : new Uint32Array(buffer, offset, m)).set(index); offset += indexBytes
  new Uint8Array(buffer, offset, n * 4).set(skinIndex); offset += n * 4
  const weights = new Uint8Array(buffer, offset, n * 4)
  for (let i = 0; i < weights.length; i++) weights[i] = Math.round(skinWeight[i]! * 255)
  offset += n * 4
  const colors = new Uint8Array(buffer, offset, n * 3)
  for (let i = 0; i < n; i++) for (let channel = 0; channel < 3; channel++) {
    const value = colorAttribute ? colorAttribute.getComponent(i, channel) : 1
    colors[i * 3 + channel] = Math.round(THREE.MathUtils.clamp(value, 0, 1) * 255)
  }
  return buffer
}

export function decodeCatBake(buffer: ArrayBuffer): THREE.BufferGeometry | undefined {
  if (buffer.byteLength < HEADER_BYTES) return undefined
  const [magic, n, m, wide, revision] = new Uint32Array(buffer, 0, 5) as unknown as [number, number, number, number, number]
  if (magic !== MAGIC || revision !== MODEL_REVISION || (wide !== 2 && wide !== 4)) return undefined
  const indexBytes = align4(m * wide)
  if (buffer.byteLength !== HEADER_BYTES + n * 12 + indexBytes + n * 8 + n * 3) return undefined
  let offset = HEADER_BYTES
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buffer, offset, n * 3), 3)); offset += n * 12
  const index = wide === 2 ? new Uint16Array(buffer, offset, m) : new Uint32Array(buffer, offset, m)
  geometry.setIndex(new THREE.BufferAttribute(index, 1)); offset += indexBytes
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(new Uint8Array(buffer, offset, n * 4)), 4)); offset += n * 4
  // 8 位量化后重新归一化，保证每个顶点权重和为 1
  const quantized = new Uint8Array(buffer, offset, n * 4)
  const weights = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) {
    const base = i * 4
    const sum = quantized[base]! + quantized[base + 1]! + quantized[base + 2]! + quantized[base + 3]!
    for (let k = 0; k < 4; k++) weights[base + k] = sum ? quantized[base + k]! / sum : k === 0 ? 1 : 0
  }
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4))
  offset += n * 4
  geometry.setAttribute('color', new THREE.Uint8BufferAttribute(new Uint8Array(buffer, offset, n * 3), 3, true))
  geometry.computeVertexNormals()
  return geometry
}

const cache = new Map<CatQuality, THREE.BufferGeometry>()

/** 失败时静默回退到现场烘焙。 */
export async function preloadCatBake(quality: CatQuality): Promise<void> {
  if (cache.has(quality)) return
  try {
    const response = await fetch(catBakeUrl(quality), {
      // 弱网别让小窝启动挂在一个 107-266KB 的 fetch 上：3 秒取不到就现场烘焙
      signal: typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal
        ? AbortSignal.timeout(3000)
        : undefined,
    })
    if (!response.ok) return
    const geometry = decodeCatBake(await response.arrayBuffer())
    if (geometry) cache.set(quality, geometry)
  } catch {
    /* 回退到现场烘焙 */
  }
}

export function takeCatBake(quality: CatQuality): THREE.BufferGeometry | undefined {
  // 每次建猫给一份独立几何体，场景销毁时 dispose 不影响缓存
  return cache.get(quality)?.clone()
}
