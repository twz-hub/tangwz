import type { DeviceCapabilities, EnhancedSceneConfig, PerformancePreset } from './types.ts'

/** 三档性能预设，配置项覆盖 EnhancedSceneConfig 的部分字段。 */
export const PERFORMANCE_PRESETS: Record<'low' | 'medium' | 'high', PerformancePreset> = {
  low: {
    name: 'low',
    config: {
      enhancedFurniture: false,
      interactiveItems: true,
      postEffects: false,
      enhancedCatAnimation: true,
      enhancedExterior: false,
      aoIntensity: 0,
      dustParticleCount: 0,
      interactionMarkers: false,
    },
  },
  medium: {
    name: 'medium',
    config: {
      enhancedFurniture: true,
      interactiveItems: true,
      postEffects: true,
      enhancedCatAnimation: true,
      enhancedExterior: true,
      aoIntensity: 0.5,
      dustParticleCount: 90,
      interactionMarkers: true,
    },
  },
  high: {
    name: 'high',
    config: {
      enhancedFurniture: true,
      interactiveItems: true,
      postEffects: true,
      enhancedCatAnimation: true,
      enhancedExterior: true,
      aoIntensity: 1,
      dustParticleCount: 220,
      interactionMarkers: true,
    },
  },
}

/** 读取 navigator 上的非标准字段（deviceMemory 仅 Chromium 提供）。 */
function deviceMemory(): number {
  const nav = navigator as Navigator & { deviceMemory?: number }
  return typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 8
}

/** 通过离屏 canvas 拿 WebGL 上下文的能力上限。探测结果会话内不变，memoize 掉反复建上下文的开销。 */
let webglProbeCache: { maxTextureSize: number; maxAnisotropy: number; instancing: boolean } | null = null

function probeWebGL(): { maxTextureSize: number; maxAnisotropy: number; instancing: boolean } {
  if (webglProbeCache) return webglProbeCache
  const fallback = { maxTextureSize: 2048, maxAnisotropy: 1, instancing: false }
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
    if (!gl) {
      webglProbeCache = fallback
      return fallback
    }
    const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
    const anisotropy = gl.getExtension('EXT_texture_filter_anisotropic')
    const maxAnisotropy = anisotropy
      ? (gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number)
      : 1
    webglProbeCache = {
      maxTextureSize: Number.isFinite(maxTextureSize) ? maxTextureSize : 2048,
      maxAnisotropy: Number.isFinite(maxAnisotropy) ? maxAnisotropy : 1,
      instancing: true,
    }
    return webglProbeCache
  } catch {
    webglProbeCache = fallback
    return fallback
  }
}

/** 检测当前设备的渲染能力，用于选择默认性能档位。 */
export function detectDeviceCapabilities(): DeviceCapabilities {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  const narrow = typeof matchMedia === 'function' && matchMedia('(max-width: 820px)').matches
  const mobileUA = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  const isMobile = coarse || narrow || mobileUA
  const cores = navigator.hardwareConcurrency ?? 4
  const memory = deviceMemory()
  const gl = probeWebGL()
  const isLowEnd = cores <= 4 || memory <= 4 || gl.maxTextureSize < 4096
  return {
    isMobile,
    isLowEnd,
    maxTextureSize: gl.maxTextureSize,
    supportsInstancing: gl.instancing,
    maxAnisotropy: gl.maxAnisotropy,
    devicePixelRatio: typeof devicePixelRatio === 'number' ? devicePixelRatio : 1,
  }
}

/** 依据设备能力挑选性能档位：低端设备降到 low，移动端取 medium，其余 high。 */
export function selectPreset(caps: DeviceCapabilities): PerformancePreset {
  if (caps.isLowEnd) return PERFORMANCE_PRESETS.low
  if (caps.isMobile) return PERFORMANCE_PRESETS.medium
  return PERFORMANCE_PRESETS.high
}

/** 帧率统计器：滑动窗口内计算瞬时/平均/最低帧率。 */
export interface PerformanceMonitor {
  readonly fps: number
  readonly avgFps: number
  readonly minFps: number
  readonly sampleCount: number
  update(deltaTime: number): void
  reset(): void
}

export function createPerformanceMonitor(options: { sampleSize?: number } = {}): PerformanceMonitor {
  const sampleSize = Math.max(1, options.sampleSize ?? 60)
  const samples: number[] = []
  let fps = 0
  let sum = 0
  let min = Number.POSITIVE_INFINITY

  return {
    get fps() { return fps },
    get avgFps() { return samples.length ? sum / samples.length : 0 },
    get minFps() { return Number.isFinite(min) ? min : 0 },
    get sampleCount() { return samples.length },
    update(deltaTime: number): void {
      if (!Number.isFinite(deltaTime) || deltaTime <= 0) return
      fps = 1 / deltaTime
      samples.push(fps)
      sum += fps
      if (fps < min) min = fps
      while (samples.length > sampleSize) {
        sum -= samples.shift()!
      }
    },
    reset(): void {
      samples.length = 0
      sum = 0
      min = Number.POSITIVE_INFINITY
      fps = 0
    },
  }
}

/** 降级步骤：从高到低逐级削减增强效果。尘埃步骤必须在 postEffects 之前——
 * 关掉 postEffects 后尘埃会被门控清零，再降尘埃就是空转的一级。 */
const DOWNGRADE_STEPS = [
  { aoIntensity: 0.5 },
  { dustParticleCount: 40 },
  { postEffects: false },
  { interactionMarkers: false },
] as const

/**
 * 自适应性能调节器：连续多帧低于阈值时逐级降级。
 */
export class AdaptivePerformanceGovernor {
  currentPreset: PerformancePreset
  /** 已执行的降级级数，0 表示未降级。 */
  downgradeLevel = 0
  private lowStreak = 0
  private readonly threshold: number
  private readonly requiredStreak: number

  constructor(
    initial: PerformancePreset = PERFORMANCE_PRESETS.high,
    options: { threshold?: number; requiredStreak?: number; onDowngrade?: (config: Partial<EnhancedSceneConfig>) => void } = {},
  ) {
    this.currentPreset = initial
    this.threshold = options.threshold ?? 40
    this.requiredStreak = options.requiredStreak ?? 90
    this.onDowngrade = options.onDowngrade ?? (() => {})
  }

  private readonly onDowngrade: (config: Partial<EnhancedSceneConfig>) => void

  /** 帧率连续偏低时触发降级；帧率回升后清空计数但不会自动升级。 */
  update(fps: number): void {
    if (!Number.isFinite(fps) || fps <= 0) return
    if (fps >= this.threshold) {
      this.lowStreak = 0
      return
    }
    this.lowStreak += 1
    if (this.lowStreak < this.requiredStreak) return
    this.lowStreak = 0
    if (this.downgradeLevel >= DOWNGRADE_STEPS.length) return
    const step = DOWNGRADE_STEPS[this.downgradeLevel]!
    this.downgradeLevel += 1
    this.currentPreset = {
      name: this.currentPreset.name,
      config: { ...this.currentPreset.config, ...step },
    }
    this.onDowngrade(step)
  }

  reset(): void {
    this.lowStreak = 0
  }
}
