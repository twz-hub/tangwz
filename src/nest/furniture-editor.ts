import type { Object3D } from 'three'
import type { RoomGrowthDecorationId } from './room-growth.ts'

/** Session-only presets for existing upper-wall keepsakes, not movable floor furniture. */
export type FurnitureLayoutId = 'original' | 'airy' | 'compact'
export interface FurnitureEditorState {
  readonly version: 1
  readonly selected: FurnitureLayoutId
}
export interface FurniturePlacement {
  readonly id: RoomGrowthDecorationId
  readonly position: readonly [number, number, number]
  readonly rotationY: number
}

export const FURNITURE_LAYOUTS = Object.freeze([
  Object.freeze({ id: 'original', label: '原来位置', description: '三件墙饰保持原来的间距' }),
  Object.freeze({ id: 'airy', label: '舒展错落', description: '花枝与搁板分列两侧，织旗居中稍低，留出舒展的凹谷轮廓' }),
  Object.freeze({ id: 'compact', label: '紧凑相伴', description: '枝叶与织旗低位相望，小搁板在中央抬高，构成紧凑的三角层次' }),
] as const)

function placement(id: RoomGrowthDecorationId, y: number, z: number): FurniturePlacement {
  return Object.freeze({ id, position: Object.freeze([-3.945, y, z] as const), rotationY: Math.PI / 2 })
}

// All presets stay on the left wall above the walking area, between the fireplace
// and bookshelf. Keep orientation wall-facing; never rotate decor into the room.
const LAYOUT_PLACEMENTS: Readonly<Record<FurnitureLayoutId, readonly FurniturePlacement[]>> = Object.freeze({
  original: Object.freeze([
    placement('wall-sprig', 2.48, -1.72),
    placement('keepsake-shelf', 2.48, -0.87),
    placement('woven-banner', 2.48, 0.03),
  ]),
  // An open valley contrasts with compact's arch: center the lower banner,
  // with the branch and shelf at the two high shoulders. Keep the same wall plane.
  airy: Object.freeze([
    placement('wall-sprig', 2.54, -1.78),
    placement('keepsake-shelf', 2.52, 0.1),
    placement('woven-banner', 2.4, -0.87),
  ]),
  // A distinct composition, not a tighter copy: lower the side keepsakes around
  // a high center shelf for a compact triangle. Original remains the reset option.
  compact: Object.freeze([
    placement('wall-sprig', 2.4, -0.15),
    placement('keepsake-shelf', 2.59, -0.85),
    placement('woven-banner', 2.4, -1.55),
  ]),
})

export function isFurnitureLayoutId(value: unknown): value is FurnitureLayoutId {
  return FURNITURE_LAYOUTS.some(option => option.id === value)
}

export function createFurnitureEditorState(): FurnitureEditorState {
  return Object.freeze({ version: 1, selected: 'original' })
}

/** No input coordinates, user text, identity, storage or serialized content. */
export function selectFurnitureLayout(state: FurnitureEditorState, id: unknown): FurnitureEditorState {
  if (!isFurnitureLayoutId(id) || state.selected === id) return state
  return Object.freeze({ version: 1, selected: id })
}

export function resetFurnitureEditorState(): FurnitureEditorState {
  return createFurnitureEditorState()
}

/** Immutable samples; unknown IDs resolve to the original safe layout. */
export function sampleFurnitureLayout(id: unknown): readonly FurniturePlacement[] {
  return LAYOUT_PLACEMENTS[isFurnitureLayoutId(id) ? id : 'original']
}

type FurnitureItems = Readonly<Record<RoomGrowthDecorationId, Pick<Object3D, 'position' | 'rotation'>>>

/** Main scene owns render/shadow invalidation. Call on decor.growth.items only.
 * Preserve visibility/unlock state, resource ownership, picking and collision data.
 * The existing growth groups are dynamic and must remain outside static batches.
 */
export function applyFurnitureLayout(items: FurnitureItems, id: unknown): boolean {
  if (!isFurnitureLayoutId(id)) return false
  let changed = false
  for (const pose of sampleFurnitureLayout(id)) {
    const item = items[pose.id]
    const [x, y, z] = pose.position
    if (item.position.x === x && item.position.y === y && item.position.z === z
      && item.rotation.y === pose.rotationY) continue
    item.position.set(x, y, z)
    item.rotation.y = pose.rotationY
    changed = true
  }
  return changed
}
