import type { Object3D } from 'three'
import type { RoomGrowthDecorationId } from './room-growth.ts'

/** Safe presets for existing upper-wall keepsakes, not movable floor furniture. */
export type FurnitureLayoutId = 'original' | 'airy' | 'compact' | 'arch' | 'balanced'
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
  Object.freeze({ id: 'compact', label: '紧凑相伴', description: '织旗低起、搁板居中、花枝高收，沿左墙排成紧凑上行的阶梯' }),
  Object.freeze({ id: 'arch', label: '拱桥留白', description: '搁板居高，花枝与织旗分守两侧，留出低处的安静空白' }),
  Object.freeze({ id: 'balanced', label: '平衡相望', description: '花枝与织旗在两侧呼应，小搁板居中略低' }),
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
  // Ascending steps contrast with airy's valley. All three silhouettes fit the
  // same safe upper-wall strip; original remains the exact reset option.
  compact: Object.freeze([
    placement('wall-sprig', 2.5, -0.15),
    placement('keepsake-shelf', 2.45, -0.85),
    placement('woven-banner', 2.4, -1.55),
  ]),
  arch: Object.freeze([
    placement('wall-sprig', 2.4, -1.78),
    placement('keepsake-shelf', 2.56, -0.87),
    placement('woven-banner', 2.4, 0.1),
  ]),
  balanced: Object.freeze([
    placement('wall-sprig', 2.5, -1.45),
    placement('keepsake-shelf', 2.43, -0.87),
    placement('woven-banner', 2.5, -0.29),
  ]),
})

export function isFurnitureLayoutId(value: unknown): value is FurnitureLayoutId {
  return FURNITURE_LAYOUTS.some(option => option.id === value)
}

export function createFurnitureEditorState(): FurnitureEditorState {
  return Object.freeze({ version: 1, selected: 'original' })
}

/** Only a preset ID crosses the share boundary. Never encode positions or unlocks. */
export const FURNITURE_SHARE_MAX_LENGTH = 64
export type FurnitureSharePreview =
  | { readonly status: 'malformed' | 'version-mismatch' | 'unknown-layout' }
  | { readonly status: 'current' | 'conflict'; readonly layoutId: FurnitureLayoutId; readonly currentId: FurnitureLayoutId }

export function createFurnitureShareCode(id: unknown): string | null {
  return isFurnitureLayoutId(id) ? `nest-layout:1:${id}` : null
}

/** Strict, bounded ASCII format. Extra fields (including coordinates) are errors. */
export function previewFurnitureShare(code: unknown, current: FurnitureLayoutId): FurnitureSharePreview {
  if (typeof code !== 'string' || code.length > FURNITURE_SHARE_MAX_LENGTH) return Object.freeze({ status: 'malformed' })
  const match = /^nest-layout:([0-9]{1,8}):([a-z][a-z0-9-]{0,31})$/.exec(code.trim())
  if (!match) return Object.freeze({ status: 'malformed' })
  if (match[1] !== '1') return Object.freeze({ status: 'version-mismatch' })
  const layoutId = match[2]
  if (!isFurnitureLayoutId(layoutId)) return Object.freeze({ status: 'unknown-layout' })
  return Object.freeze({ status: layoutId === current ? 'current' : 'conflict', layoutId, currentId: current })
}

/** Compare against the preview baseline again at confirmation; never overwrite stale state. */
export function furnitureShareCommitId(preview: FurnitureSharePreview | null, current: FurnitureLayoutId): FurnitureLayoutId | null {
  if (!preview || preview.status !== 'conflict' || preview.currentId !== current
    || !isFurnitureLayoutId(preview.layoutId) || preview.layoutId === current) return null
  return preview.layoutId
}

/** Opt-in bookmark: one bounded preset code, never unlocks, coordinates or visitor data. */
export const FURNITURE_SAVE_KEY = 'tangwz:nest-furniture-layout'
export type FurnitureStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
export type FurnitureLocalAction = 'save' | 'restore' | 'defaults' | 'forget'
export type FurnitureLocalPreview =
  | { readonly status: 'unavailable' | 'empty' | 'invalid' | 'current' }
  | { readonly status: 'ready'; readonly action: FurnitureLocalAction; readonly currentId: FurnitureLayoutId;
      readonly stored: string | null; readonly layoutId: FurnitureLayoutId }

/** Read only on explicit request. Defaults remain usable even when storage is blocked. */
export function previewFurnitureLocal(storage: FurnitureStorage | null, current: FurnitureLayoutId,
  action: FurnitureLocalAction): FurnitureLocalPreview {
  if (!isFurnitureLayoutId(current) || !['save', 'restore', 'defaults', 'forget'].includes(action)) return Object.freeze({ status: 'invalid' })
  try {
    const stored = action === 'defaults' ? null : storage?.getItem(FURNITURE_SAVE_KEY) ?? null
    if (action !== 'defaults' && !storage) return Object.freeze({ status: 'unavailable' })
    let layoutId = current
    if (action === 'restore') {
      if (stored === null) return Object.freeze({ status: 'empty' })
      const parsed = previewFurnitureShare(stored, current)
      if (!('layoutId' in parsed)) return Object.freeze({ status: 'invalid' })
      layoutId = parsed.layoutId
    } else if (action === 'defaults') layoutId = 'original'
    else if (action === 'forget' && stored === null) return Object.freeze({ status: 'empty' })
    if ((action === 'restore' || action === 'defaults') && layoutId === current
      || action === 'save' && stored === createFurnitureShareCode(current)) return Object.freeze({ status: 'current' })
    return Object.freeze({ status: 'ready', action, currentId: current, stored, layoutId })
  } catch { return Object.freeze({ status: 'unavailable' }) }
}

/** Re-read the bookmark and selection before any effect; never merge or auto-save imports.
 * The synchronous check/write protects sequential tab conflicts, not an atomic cross-tab lock.
 */
export function commitFurnitureLocal(storage: FurnitureStorage | null, preview: FurnitureLocalPreview | null,
  current: FurnitureLayoutId): { status: 'applied' | 'stale' | 'unavailable'; layoutId?: FurnitureLayoutId } {
  if (!preview || preview.status !== 'ready' || preview.currentId !== current) return { status: 'stale' }
  try {
    if (preview.action !== 'defaults') {
      if (!storage) return { status: 'unavailable' }
      if (storage.getItem(FURNITURE_SAVE_KEY) !== preview.stored) return { status: 'stale' }
    }
    // Re-derive rather than trusting a supplied preview's target or action.
    let nextId: FurnitureLayoutId | undefined
    if (preview.action === 'restore') {
      const fresh = storage ? previewFurnitureLocal(storage, current, 'restore') : { status: 'unavailable' as const }
      if (fresh.status !== 'ready' || fresh.layoutId !== preview.layoutId) return { status: 'stale' }
      nextId = fresh.layoutId
    } else if (preview.action === 'defaults') {
      if (preview.layoutId !== 'original') return { status: 'stale' }
      nextId = 'original'
    }
    if (preview.action === 'save') storage!.setItem(FURNITURE_SAVE_KEY, createFurnitureShareCode(current)!)
    else if (preview.action === 'forget') storage!.removeItem(FURNITURE_SAVE_KEY)
    return nextId ? { status: 'applied', layoutId: nextId } : { status: 'applied' }
  } catch { return { status: 'unavailable' } }
}

/** Bounded collection: at most four allowlisted IDs; explicit read/write only. */
export const FURNITURE_FAVORITES_KEY = 'tangwz:nest-furniture-favorites'
export function readFurnitureFavorites(storage: FurnitureStorage | null): readonly FurnitureLayoutId[] | null {
  try {
    if (!storage) return null
    const raw = storage.getItem(FURNITURE_FAVORITES_KEY)
    if (raw === null) return Object.freeze([])
    if (raw.length > 200) return null
    const value = JSON.parse(raw)
    if (!value || value.version !== 1 || Object.keys(value).sort().join(',') !== 'ids,version'
      || !Array.isArray(value.ids) || value.ids.length > 4 || !value.ids.every(isFurnitureLayoutId)
      || new Set(value.ids).size !== value.ids.length) return null
    return Object.freeze([...value.ids])
  } catch { return null }
}
export function updateFurnitureFavorite(storage: FurnitureStorage | null, baseline: readonly FurnitureLayoutId[], id: unknown, remove = false): boolean {
  if (!storage || !isFurnitureLayoutId(id)) return false
  const fresh = readFurnitureFavorites(storage)
  if (!fresh || fresh.join(',') !== baseline.join(',')) return false
  const ids = remove ? fresh.filter(value => value !== id) : [...new Set([...fresh, id])]
  try { storage.setItem(FURNITURE_FAVORITES_KEY, JSON.stringify({ version: 1, ids })); return true } catch { return false }
}

/** Session selection still accepts only an allowlisted ID, never a share code. */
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
