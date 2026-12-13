import * as THREE from 'three'

import type { ResourceManager } from './types.ts'

/** 材质上可能承载贴图的属性名，用于批量收集纹理资源。 */
const TEXTURE_SLOTS = [
  'map', 'alphaMap', 'aoMap', 'bumpMap', 'displacementMap', 'emissiveMap',
  'envMap', 'lightMap', 'metalnessMap', 'normalMap', 'roughnessMap',
  'specularMap', 'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap',
  'sheenColorMap', 'sheenRoughnessMap', 'transmissionMap', 'thicknessMap',
  'iridescenceMap', 'iridescenceThicknessMap', 'anisotropyMap',
  'specularIntensityMap', 'specularColorMap', 'matcap',
] as const

/**
 * 跟踪场景中创建的 GPU 资源，确保销毁时逐一释放。
 * 静态合批会共享 geometry / material，这里用 Set 去重避免重复释放。
 */
export class TrackedResources implements ResourceManager {
  private readonly geometries = new Set<THREE.BufferGeometry>()
  private readonly materials = new Set<THREE.Material>()
  private readonly textures = new Set<THREE.Texture>()
  private readonly instancedMeshes = new Set<THREE.InstancedMesh>()
  private readonly skeletons = new Set<THREE.Skeleton>()

  track(object: THREE.Object3D): void {
    object.traverse((child) => {
      if (child instanceof THREE.InstancedMesh) this.instancedMeshes.add(child)
      if (child instanceof THREE.SkinnedMesh && child.skeleton) this.skeletons.add(child.skeleton)
      // 不只是 Mesh：Sprite 有材质、Points 有几何+材质，
      // 只收 Mesh 会让标记与尘埃的资源在卸载时泄漏。
      // 但 Sprite 的 geometry 是 three 模块级共享单例，释放它会影响全局，跳过。
      const mesh = child as THREE.Mesh
      if (!(child as { isSprite?: boolean }).isSprite && mesh.geometry instanceof THREE.BufferGeometry) {
        this.geometries.add(mesh.geometry)
      }
      const material = (child as unknown as { material?: THREE.Material | THREE.Material[] }).material
      if (!material) return
      const materials = Array.isArray(material) ? material : [material]
      for (const item of materials) this.trackMaterial(item)
    })
  }

  trackTexture(texture: THREE.Texture): void {
    this.textures.add(texture)
  }

  trackMaterial(material: THREE.Material): void {
    this.materials.add(material)
    const record = material as unknown as Record<string, unknown>
    for (const slot of TEXTURE_SLOTS) {
      const texture = record[slot]
      if (texture instanceof THREE.Texture) this.textures.add(texture)
    }
  }

  getStats(): { geometries: number; materials: number; textures: number } {
    return {
      geometries: this.geometries.size,
      materials: this.materials.size,
      textures: this.textures.size,
    }
  }

  dispose(): void {
    for (const mesh of this.instancedMeshes) {
      if (mesh.morphTexture) this.textures.delete(mesh.morphTexture)
      mesh.dispose()
    }
    for (const skeleton of this.skeletons) {
      if (skeleton.boneTexture) this.textures.delete(skeleton.boneTexture)
      if (skeleton.previousBoneTexture) this.textures.delete(skeleton.previousBoneTexture)
      skeleton.dispose()
    }
    for (const texture of this.textures) texture.dispose()
    for (const material of this.materials) material.dispose()
    for (const geometry of this.geometries) geometry.dispose()
    this.instancedMeshes.clear()
    this.skeletons.clear()
    this.textures.clear()
    this.materials.clear()
    this.geometries.clear()
  }
}
