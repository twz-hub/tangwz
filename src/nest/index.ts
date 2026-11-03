export { NestScene } from './scene.ts'
export type {
  NestInteraction,
  NestMode,
  NestPhase,
  NestState,
  NestSpot,
} from './scene.ts'

export { EnhancedNestScene } from './enhanced-scene.ts'
export type { EnhancedOptions, EnhancedPerformanceStats } from './enhanced-scene.ts'

export {
  AdaptivePerformanceGovernor,
  PERFORMANCE_PRESETS,
  createPerformanceMonitor,
  detectDeviceCapabilities,
  selectPreset,
} from './device-detection.ts'
export type { PerformanceMonitor } from './device-detection.ts'

export { TrackedResources } from './resource-manager.ts'

export type {
  CatBehavior,
  CatMood,
  DeviceCapabilities,
  EnhancedObjectMetadata,
  EnhancedSceneConfig,
  InteractiveObject,
  PerformancePreset,
  ResourceManager,
} from './types.ts'
