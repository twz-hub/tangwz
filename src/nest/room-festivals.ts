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
  for (const [name, color, accentColor, centerColor] of [
    ['spring', 0xee887c, 0x578868, 0xffd477],
    ['winter', 0x609ec8, 0xa0dafa, 0xf5fbff],
  ] as const) {
    const theme = new THREE.Group()
    theme.name = `nest-room-festival-${name}`
    theme.position.set(1.42, 2.56, -2.89)
    theme.userData.dynamic = true
    theme.visible = false
    group.add(theme)
    themes.set(name, theme)

    const material = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
    const accent = new THREE.MeshBasicMaterial({ color: accentColor, side: THREE.DoubleSide })
    const center = new THREE.MeshBasicMaterial({ color: centerColor, side: THREE.DoubleSide })
    const bar = new THREE.BoxGeometry(1, 1, 1)
    const petal = new THREE.SphereGeometry(1, 6, 5)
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
      // Local +Y is the long axis. Fan the petals outwards behind the raised pollen dome.
      for (let index = 0; index < 6; index++) {
        const angle = index * Math.PI / 3
        mesh(petal, material, [-Math.sin(angle) * 0.092, 0.039 + Math.cos(angle) * 0.092, 0], [0.061, 0.108, 0.022], angle)
      }
      mesh(bead, center, [0, 0.039, 0.026], [0.052, 0.052, 0.025])
      mesh(bar, accent, [-0.012, -0.162, -0.012], [0.018, 0.258, 0.018], -0.08)
      mesh(petal, accent, [-0.073, -0.17, 0], [0.034, 0.078, 0.018], 1.02)
      mesh(petal, accent, [0.044, -0.233, 0], [0.034, 0.078, 0.018], -1.02)
    } else {
      // Three crossed arms form six rays; paired swept branches make each ray
      // read as a crisp snow crystal rather than a plain asterisk.
      for (let arm = 0; arm < 3; arm++) {
        const angle = (arm * Math.PI) / 3
        mesh(bar, material, [0, 0, 0], [0.022, 0.42, 0.02], angle)
        for (const end of [-1, 1]) {
          for (const side of [-1, 1]) {
            const branchAngle = angle + side * 0.72
            mesh(bar, accent, [-Math.sin(angle) * 0.13 * end, Math.cos(angle) * 0.13 * end, 0.004], [0.016, 0.112, 0.016], branchAngle)
          }
        }
      }
      mesh(bead, center, [0, 0, 0.018], [0.034, 0.034, 0.02])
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
