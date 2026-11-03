import type * as THREE from 'three'

/** 增强场景的功能开关与效果参数 */
export interface EnhancedSceneConfig {
  enhancedFurniture: boolean
  interactiveItems: boolean
  postEffects: boolean
  enhancedCatAnimation: boolean
  enhancedExterior: boolean
  aoIntensity: number
  dustParticleCount: number
  interactionMarkers: boolean
  debug: boolean
}

/** 设备能力检测结果 */
export interface DeviceCapabilities {
  isMobile: boolean
  isLowEnd: boolean
  maxTextureSize: number
  supportsInstancing: boolean
  maxAnisotropy: number
  devicePixelRatio: number
}

/** 性能预设 */
export interface PerformancePreset {
  name: 'low' | 'medium' | 'high'
  config: Partial<EnhancedSceneConfig>
}

/** 增强对象的元数据 */
export interface EnhancedObjectMetadata {
  id: string
  type: 'furniture' | 'interactive' | 'decoration' | 'effect' | 'exterior'
  category: string
  interactive: boolean
  created: number
}

/** 交互物品的行为描述 */
export interface InteractiveObject {
  id: string
  onActivate?: () => void
  showMarker: boolean
  markerOffset: [number, number, number]
}

/** 猫咪的情绪 */
export type CatMood = 'calm' | 'playful' | 'sleepy' | 'curious' | 'affectionate'

/** 猫咪的行为 */
export type CatBehavior = 'idle' | 'groom' | 'stretch' | 'lookAround' | 'sleep' | 'play'

/** 资源管理器契约 */
export interface ResourceManager {
  track(object: THREE.Object3D): void
  trackTexture(texture: THREE.Texture): void
  trackMaterial(material: THREE.Material): void
  getStats(): { geometries: number; materials: number; textures: number }
  dispose(): void
}
