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
    // WebGL 1 only exposes instancing through ANGLE_instanced_arrays. The
    // previous unconditional `true` could select a scene path the context
    // could not actually draw.
    const supportsNativeInstancing = typeof (gl as WebGL2RenderingContext).drawArraysInstanced === 'function'
    const supportsExtensionInstancing = Boolean(gl.getExtension('ANGLE_instanced_arrays'))
    webglProbeCache = {
      maxTextureSize: Number.isFinite(maxTextureSize) && maxTextureSize > 0 ? maxTextureSize : 2048,
      maxAnisotropy: Number.isFinite(maxAnisotropy) && maxAnisotropy >= 1 ? maxAnisotropy : 1,
      instancing: supportsNativeInstancing || supportsExtensionInstancing,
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

/**
 * CPU/GPU-independent render budgets. These are allocation ceilings, not FPS
 * promises: the scene integration uses them to cap the drawing buffer before
 * WebGL allocates a large supersampled surface.
 */
export interface RenderBudget {
  readonly maxPixels: number
  readonly minDevicePixelRatio: number
  readonly maxDevicePixelRatio: number
}

const RENDER_BUDGETS: Record<PerformancePreset['name'], RenderBudget> = {
  low: { maxPixels: 2_000_000, minDevicePixelRatio: 1, maxDevicePixelRatio: 1.5 },
  medium: { maxPixels: 4_000_000, minDevicePixelRatio: 1.5, maxDevicePixelRatio: 2 },
  // Preserve the established 2x supersampling floor on capable devices.
  high: { maxPixels: 8_000_000, minDevicePixelRatio: 2, maxDevicePixelRatio: 2.5 },
}

export function getRenderBudget(caps: DeviceCapabilities): RenderBudget {
  const budget = RENDER_BUDGETS[selectPreset(caps).name]
  return { ...budget }
}

/** Resource ceilings for scene construction; callers still clamp them to renderer limits. */
export interface RenderResourceBudget {
  /** Maximum square shadow-map edge in texels. */
  readonly shadowMapSize: number
  /** Maximum texture anisotropy. */
  readonly maxAnisotropy: number
}

export interface RenderResourceLimits {
  readonly maxTextureSize?: number
  readonly maxAnisotropy?: number
}

const RENDER_RESOURCE_BUDGETS: Record<PerformancePreset['name'], RenderResourceBudget> = {
  low: { shadowMapSize: 1024, maxAnisotropy: 1 },
  medium: { shadowMapSize: 2048, maxAnisotropy: 4 },
  high: { shadowMapSize: 4096, maxAnisotropy: 16 },
}

/**
 * Return tier-aware resource ceilings, additionally bounded by renderer limits
 * when supplied. Passing the live renderer values avoids relying on probe data.
 */
export function getRenderResourceBudget(
  caps: DeviceCapabilities,
  rendererLimits: RenderResourceLimits = {},
): RenderResourceBudget {
  const policy = RENDER_RESOURCE_BUDGETS[selectPreset(caps).name]
  const maxTextureSize = rendererLimits.maxTextureSize ?? caps.maxTextureSize
  const maxAnisotropy = rendererLimits.maxAnisotropy ?? caps.maxAnisotropy
  const reportedTextureSize = Number.isFinite(maxTextureSize) && maxTextureSize > 0
    ? maxTextureSize
    : Number.isFinite(caps.maxTextureSize) && caps.maxTextureSize > 0 ? caps.maxTextureSize : 1
  const supportedAnisotropy = Number.isFinite(maxAnisotropy) && maxAnisotropy >= 1
    ? maxAnisotropy
    : 1
  return {
    shadowMapSize: Math.max(1, Math.min(policy.shadowMapSize, Math.floor(reportedTextureSize))),
    maxAnisotropy: Math.max(1, Math.min(policy.maxAnisotropy, supportedAnisotropy)),
  }
}

/** Calculate a bounded ratio for a CSS-size viewport without touching WebGL. */
export function getRenderPixelRatio(
  caps: DeviceCapabilities,
  width: number,
  height: number,
  maxTextureSize = Number.POSITIVE_INFINITY,
): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return 1
  const budget = getRenderBudget(caps)
  const reportedDpr = Number.isFinite(caps.devicePixelRatio) && caps.devicePixelRatio > 0
    ? caps.devicePixelRatio
    : 1
  const preferred = Math.min(budget.maxDevicePixelRatio, Math.max(budget.minDevicePixelRatio, reportedDpr))
  // Divide in log space so extreme-but-finite CSS dimensions do not overflow
  // width * height to Infinity and accidentally collapse the ratio to zero.
  const pixelCeiling = Math.exp((Math.log(budget.maxPixels) - Math.log(width) - Math.log(height)) / 2)
  const textureCeiling = Number.isFinite(maxTextureSize) && maxTextureSize > 0
    ? maxTextureSize / Math.max(width, height)
    : Number.POSITIVE_INFINITY
  // A sub-1 ratio is intentional when even a 1x viewport exceeds the texture
  // edge or pixel budget; forcing a floor of 1 would defeat those hard caps.
  return Math.max(0, Math.min(preferred, pixelCeiling, textureCeiling))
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

/** Keep raw-interval telemetry bounded: 120 samples is two seconds at 60 Hz. */
export const MAX_MONITOR_SAMPLES = 120

export function createPerformanceMonitor(options: { sampleSize?: number } = {}): PerformanceMonitor {
  const requestedSize = options.sampleSize ?? 60
  const sampleSize = Number.isFinite(requestedSize)
    ? Math.min(MAX_MONITOR_SAMPLES, Math.max(1, Math.floor(requestedSize)))
    : 60
  const samples: number[] = []
  let fps = 0
  let sum = 0
  let min = Number.POSITIVE_INFINITY

  return {
    get fps() { return fps },
    // Frames / elapsed time, not the arithmetic mean of reciprocal durations.
    get avgFps() { return samples.length ? samples.length / sum : 0 },
    get minFps() { return Number.isFinite(min) ? min : 0 },
    get sampleCount() { return samples.length },
    update(deltaTime: number): void {
      if (!Number.isFinite(deltaTime) || deltaTime <= 0) return
      fps = 1 / deltaTime
      samples.push(deltaTime)
      sum += deltaTime
      if (fps < min) min = fps
      while (samples.length > sampleSize) {
        const removed = samples.shift()!
        sum -= removed
        // The minimum belongs to the same rolling window as the average.
        if (1 / removed === min) min = samples.reduce((value, seconds) => Math.min(value, 1 / seconds), Infinity)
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

export interface LowFpsEvent {
  fps: number
  threshold: number
  preset: PerformancePreset['name']
  downgradeLevel: number
}

/**
 * 自适应性能调节器：连续多帧低于阈值时逐级降级。
 * Exhaustion emits an actionable signal, rather than secretly reducing resolution or shadows.
 */
export class AdaptivePerformanceGovernor {
  currentPreset: PerformancePreset
  /** 已执行的降级级数，0 表示未降级。 */
  downgradeLevel = 0
  private lowStreak = 0
  private readonly threshold: number
  private readonly requiredStreak: number
  private nextStep = 0
  limited = false

  constructor(
    initial: PerformancePreset = PERFORMANCE_PRESETS.high,
    options: {
      threshold?: number
      requiredStreak?: number
      onDowngrade?: (config: Partial<EnhancedSceneConfig>) => void
      onLowFps?: (event: LowFpsEvent) => void
    } = {},
  ) {
    this.currentPreset = initial
    this.threshold = options.threshold ?? 40
    this.requiredStreak = options.requiredStreak ?? 90
    this.onDowngrade = options.onDowngrade ?? (() => {})
    this.onLowFps = options.onLowFps ?? (() => {})
  }

  private readonly onDowngrade: (config: Partial<EnhancedSceneConfig>) => void
  private readonly onLowFps: (event: LowFpsEvent) => void

  /** 帧率连续偏低时触发降级；帧率回升后清空计数但不会自动升级。 */
  update(fps: number): void {
    if (!Number.isFinite(fps) || fps <= 0 || fps >= this.threshold) {
      this.reset()
      return
    }
    this.lowStreak += 1
    if (this.lowStreak < this.requiredStreak) return
    this.lowStreak = 0
    // Skip already-disabled/reduced features. In particular, the low preset must
    // never gain AO or dust when the governor is trying to save work.
    while (this.nextStep < DOWNGRADE_STEPS.length) {
      const step = DOWNGRADE_STEPS[this.nextStep++]!
      const config = this.currentPreset.config
      const effective = 'aoIntensity' in step
        ? config.enhancedFurniture !== false && (config.aoIntensity ?? 0) > step.aoIntensity
        : 'dustParticleCount' in step
          ? config.postEffects !== false && (config.dustParticleCount ?? 0) > step.dustParticleCount
          : 'postEffects' in step ? config.postEffects === true : config.interactionMarkers === true
      if (!effective) continue
      this.downgradeLevel += 1
      this.currentPreset = {
        name: this.currentPreset.name,
        config: { ...config, ...step },
      }
      this.onDowngrade(step)
      return
    }
    if (!this.limited) {
      this.limited = true
      this.onLowFps({ fps, threshold: this.threshold, preset: this.currentPreset.name, downgradeLevel: this.downgradeLevel })
    }
  }

  reset(): void {
    this.lowStreak = 0
    this.limited = false
  }
}
