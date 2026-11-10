import * as THREE from 'three'
import type { CatQuality } from './build-cat.ts'

// 猫外壳的预烘焙几何体：scripts/bake-cat.mjs 生成到 public/nest/，进小窝前异步取回，省掉现场 Marching Cubes。
export function catBakeUrl(quality: CatQuality): string {
  return `/nest/cat-coat-${quality}.bin`
}

// v2 紧凑格式：头 16 字节 [magic, 顶点数, 索引数, 索引位宽]，之后 position f32、index u16/u32、skinIndex u8、skinWeight u8
const MAGIC = 0x32544143 // 'CAT2'
const align4 = (value: number) => (value + 3) & ~3

export function encodeCatBake(geometry: THREE.BufferGeometry): ArrayBuffer {
  const position = geometry.getAttribute('position').array as Float32Array
  const index = geometry.index!.array
  const skinIndex = geometry.getAttribute('skinIndex').array
  const skinWeight = geometry.getAttribute('skinWeight').array
  const n = position.length / 3
  const m = index.length
  const wide = n > 65535 ? 4 : 2
  for (let i = 0; i < skinIndex.length; i++) if (skinIndex[i]! > 255) throw new Error('cat bake: bone index > 255')
  const indexBytes = align4(m * wide)
  const buffer = new ArrayBuffer(16 + n * 12 + indexBytes + n * 8)
  new Uint32Array(buffer, 0, 4).set([MAGIC, n, m, wide])
  let offset = 16
  new Float32Array(buffer, offset, n * 3).set(position); offset += n * 12
  ;(wide === 2 ? new Uint16Array(buffer, offset, m) : new Uint32Array(buffer, offset, m)).set(index); offset += indexBytes
  new Uint8Array(buffer, offset, n * 4).set(skinIndex); offset += n * 4
  const weights = new Uint8Array(buffer, offset, n * 4)
  for (let i = 0; i < weights.length; i++) weights[i] = Math.round(skinWeight[i]! * 255)
  return buffer
}

export function decodeCatBake(buffer: ArrayBuffer): THREE.BufferGeometry | undefined {
  if (buffer.byteLength < 16) return undefined
  const [magic, n, m, wide] = new Uint32Array(buffer, 0, 4) as unknown as [number, number, number, number]
  if (magic !== MAGIC || (wide !== 2 && wide !== 4)) return undefined
  const indexBytes = align4(m * wide)
  if (buffer.byteLength !== 16 + n * 12 + indexBytes + n * 8) return undefined
  let offset = 16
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
