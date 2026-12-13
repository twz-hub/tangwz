import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export type RoomFestival = 'none' | 'spring' | 'winter'

export interface RoomFestivals {
  group: THREE.Group
  setSelected(selected: RoomFestival): boolean
}

const THEMES = ['spring', 'winter'] as const satisfies readonly RoomFestival[]
type DecorationTheme = typeof THEMES[number]

/** Small, unlit wall motifs only; attach before scene resource tracking. */
export function createRoomFestivals(): RoomFestivals {
  const group = new THREE.Group()
  group.name = 'nest-room-festivals'
  group.userData.dynamic = true

  const themes = new Map<DecorationTheme, THREE.Group>()
  for (const [name, color] of [
    ['spring', 0xd9a77e],
    ['winter', 0xb8d9e5],
  ] as const) {
    const theme = new THREE.Group()
    theme.name = `nest-room-festival-${name}`
    theme.position.set(1.42, 2.56, -2.89)
    theme.userData.dynamic = true
    theme.visible = false
    group.add(theme)
    themes.set(name, theme)

    const material = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
    const accent = new THREE.MeshBasicMaterial({ color: name === 'spring' ? 0x829b78 : 0xe7edf0, side: THREE.DoubleSide })
    const center = new THREE.MeshBasicMaterial({ color: name === 'spring' ? 0xe8d18b : 0xf5f7f7, side: THREE.DoubleSide })
    const bar = new THREE.BoxGeometry(1, 1, 1)
    const petal = new THREE.SphereGeometry(1, 7, 5)
    const bead = new THREE.SphereGeometry(1, 6, 4)

    const sourceMeshes: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] = []
    const mesh = (
      geometry: THREE.BufferGeometry,
      meshMaterial: THREE.Material,
      position: [number, number, number],
      scale: [number, number, number],
      rotation = 0,
    ) => {
      const item = new THREE.Mesh(geometry, meshMaterial)
      item.position.set(...position)
      item.scale.set(...scale)
      item.rotation.z = rotation
      item.userData.dynamic = true
      item.raycast = () => {}
      sourceMeshes.push(item)
    }

    if (name === 'spring') {
      for (let index = 0; index < 5; index++) {
        const angle = (index / 5) * Math.PI * 2
        mesh(petal, material, [Math.cos(angle) * 0.075, Math.sin(angle) * 0.075, 0], [0.046, 0.07, 0.018], angle)
      }
      mesh(bead, center, [0, 0, 0.012], [0.038, 0.038, 0.02])
      mesh(bar, accent, [0, -0.17, -0.005], [0.018, 0.19, 0.018], -0.08)
      mesh(petal, accent, [-0.045, -0.18, 0], [0.026, 0.055, 0.014], -0.8)
      mesh(petal, accent, [0.045, -0.22, 0], [0.025, 0.05, 0.014], 0.8)
    } else {
      // Each crossed arm has two ends; local +Y rotates toward -X around Z.
      for (let arm = 0; arm < 3; arm++) {
        const angle = (arm * Math.PI) / 3
        mesh(bar, material, [0, 0, 0], [0.018, 0.34, 0.018], angle)
        for (const end of [-1, 1]) {
          for (const side of [-1, 1]) {
            const branchAngle = angle + side * 0.68
            mesh(bar, accent, [-Math.sin(angle) * 0.105 * end, Math.cos(angle) * 0.105 * end, 0.004], [0.013, 0.09, 0.014], branchAngle)
          }
        }
      }
      mesh(bead, center, [0, 0, 0.012], [0.026, 0.026, 0.018])
    }

    // Bake the three flat colors into vertices so each theme needs one draw.
    const transformed = sourceMeshes.map(item => {
      item.updateMatrix()
      const geometry = item.geometry.clone().applyMatrix4(item.matrix)
      const color = (item.material as THREE.MeshBasicMaterial).color
      const colors = new Float32Array(geometry.getAttribute('position').count * 3)
      for (let offset = 0; offset < colors.length; offset += 3) {
        colors[offset] = color.r
        colors[offset + 1] = color.g
        colors[offset + 2] = color.b
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      return geometry
    })
    const geometry = mergeGeometries(transformed, false)
    for (const temporary of transformed) temporary.dispose()
    material.dispose()
    accent.dispose()
    center.dispose()
    if (!geometry) throw new Error('Festival motif geometries must remain compatible')
    const merged = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }))
    merged.userData.dynamic = true
    merged.raycast = () => {}
    theme.add(merged)
    // Construction-only shapes are not part of the tracked scene resources.
    bar.dispose()
    petal.dispose()
    bead.dispose()
  }

  let selected: RoomFestival = 'none'
  return {
    group,
    setSelected(value: RoomFestival): boolean {
      const next: RoomFestival = value === 'spring' || value === 'winter' ? value : 'none'
      if (selected === next) return false
      selected = next
      for (const theme of THEMES) themes.get(theme)!.visible = theme === next
      return true
    },
  }
}
