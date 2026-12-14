import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export type RoomFestival = 'none' | 'spring' | 'winter'

/** Authored local-calendar windows, not a lunar calendar or live holiday service. */
export function seasonalRoomFestival(date: Date): RoomFestival {
  if (!Number.isFinite(date.getTime())) return 'none'
  const month = date.getMonth() + 1
  return month === 12 || month === 1 ? 'winter' : month >= 2 && month <= 4 ? 'spring' : 'none'
}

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
    // Press the existing low-poly petals/leaves into folded paper. Pin the tips
    // and side edges so the sprig keeps its wall footprint, but raise the spine
    // on both hemispheres instead of inflating its thickness or adding a layer.
    const foldHeight = (x: number, y: number) => 0.32 * Math.max(0, 1 - y * y) * Math.max(0, 1 - Math.abs(x))
    const petalPositions = petal.getAttribute('position')
    for (let vertex = 0; vertex < petalPositions.count; vertex++) {
      const x = petalPositions.getX(vertex), y = petalPositions.getY(vertex)
      petalPositions.setZ(vertex, petalPositions.getZ(vertex) + foldHeight(x, y))
    }
    petal.computeVertexNormals()
    const veinShape = new THREE.Shape()
    veinShape.moveTo(-0.18, 0.16)
    veinShape.lineTo(0, 0.82)
    veinShape.lineTo(0.18, 0.16)
    veinShape.lineTo(0, 0.3)
    veinShape.closePath()
    const vein = new THREE.ShapeGeometry(veinShape)
    const veinPositions = vein.getAttribute('position')
    for (let vertex = 0; vertex < veinPositions.count; vertex++) {
      const x = veinPositions.getX(vertex), y = veinPositions.getY(vertex)
      veinPositions.setZ(vertex, Math.sqrt(1 - x * x - y * y) + foldHeight(x, y) + 0.02)
    }
    veinPositions.needsUpdate = true
    const bead = name === 'spring'
      ? new THREE.SphereGeometry(1, 6, 4)
      : new THREE.SphereGeometry(1, 6, 2).rotateX(Math.PI / 2).rotateZ(Math.PI / 6)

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

    const stem = (from: [number, number], to: [number, number], width: number, depth: number, color: THREE.Material) => {
      const dx = to[0] - from[0], dy = to[1] - from[1]
      mesh(bar, color, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, depth], [width, Math.hypot(dx, dy), 0.012], -Math.atan2(dx, dy))
    }

    if (name === 'spring') {
      const blossom = (x: number, y: number, size: number) => {
        // Local +Y is the long axis. Each flower has its own raised pollen dome.
        for (let index = 0; index < 6; index++) {
          const angle = index * Math.PI / 3
          const petalPosition: [number, number, number] = [x - Math.sin(angle) * 0.092 * size, y + Math.cos(angle) * 0.092 * size, 0]
          const petalScale: [number, number, number] = [0.061 * size, 0.108 * size, 0.022 * size]
          mesh(petal, material, petalPosition, petalScale, angle)
          if (size === 1) {
            // Raised gold chevrons follow the convex petal surface, adding a
            // visible cut-paper vein without changing the blossom silhouette.
            mesh(vein, center, petalPosition, [0.061 * size, 0.108 * size, 0.022 * size], angle)
          }
        }
        mesh(bead, center, [x, y, 0.026 * size], [0.052 * size, 0.052 * size, 0.025 * size])
      }
      blossom(0, 0.039, 1)
      mesh(bar, accent, [-0.012, -0.162, -0.012], [0.018, 0.258, 0.018], -0.08)
      mesh(petal, accent, [-0.073, -0.17, 0], [0.034, 0.078, 0.018], 1.02)
      mesh(petal, accent, [0.044, -0.233, 0], [0.034, 0.078, 0.018], -1.02)
      // Smaller, staggered blooms turn the single flower into an asymmetric sprig.
      // Their stems stay behind the petals, inside the original wall footprint.
      stem([-0.018, -0.218], [-0.108, -0.075], 0.011, -0.018, accent)
      stem([-0.014, -0.259], [0.098, -0.137], 0.01, -0.018, accent)
      blossom(-0.108, -0.075, 0.34)
      blossom(0.098, -0.137, 0.3)
      // Inlaid midribs sit on the two convex leaves, not on a backing plate.
      stem([-0.121, -0.14], [-0.025, -0.2], 0.004, 0.019, center)
      stem([0, -0.26], [0.088, -0.206], 0.004, 0.019, center)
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
      // A raised hexagonal collar and pointed end facets give the flat rays a
      // cut-paper/crystal structure without adding a light, texture or new draw.
      for (let ray = 0; ray < 6; ray++) {
        const angle = ray * Math.PI / 3
        const nextAngle = (ray + 1) * Math.PI / 3
        stem(
          [-Math.sin(angle) * 0.071, Math.cos(angle) * 0.071],
          [-Math.sin(nextAngle) * 0.071, Math.cos(nextAngle) * 0.071],
          0.009, 0.018, center,
        )
        mesh(bead, center, [-Math.sin(angle) * 0.185, Math.cos(angle) * 0.185, 0.008], [0.018, 0.025, 0.01], angle)
        // A second tier of inset crystals bridges collar and fork, preserving
        // the open gaps and the sixfold silhouette of the existing wall motif.
        mesh(vein, accent, [-Math.sin(angle) * 0.103, Math.cos(angle) * 0.103, 0.024], [0.035, 0.018, 0.006], angle)
      }
      mesh(bead, center, [0, 0, 0.018], [0.034, 0.034, 0.02])
    }

    // Bake paper relief into the existing color buffer. The front-facing fold
    // stays bright, its edges/reverse darken; sampling LOCAL normals keeps the
    // six crystal rays and rotated petals equally shaded. No room light, shader
    // clock, per-frame upload or extra material is needed, even in static mode.
    const transformed = sourceMeshes.map(item => {
      item.updateMatrix()
      const geometry = item.geometry.clone().applyMatrix4(item.matrix)
      const color = (item.material as THREE.MeshBasicMaterial).color
      const normals = item.geometry.getAttribute('normal')
      const colors = new Float32Array(geometry.getAttribute('position').count * 3)
      for (let offset = 0; offset < colors.length; offset += 3) {
        // Gold pollen/veins and white crystal inlays retain their authored color.
        const relief = item.material === center ? 1 : 0.72 + 0.28 * Math.max(0, normals.getZ(offset / 3))
        colors[offset] = color.r * relief
        colors[offset + 1] = color.g * relief
        colors[offset + 2] = color.b * relief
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
    vein.dispose()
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
