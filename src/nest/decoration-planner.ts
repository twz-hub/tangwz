import { decorationShopCatalog, decorationShopToggleId } from './decoration-shop.ts'
import { FURNITURE_LAYOUTS, isFurnitureLayoutId, type FurnitureLayoutId } from './furniture-editor.ts'
import type { RoomGrowthState } from './room-growth.ts'
import type { RoomFestival } from './room-festivals.ts'

/** A text-only draft of existing safe wall layouts, never a second selection owner. */
export function decorationLayoutPlan(state: RoomGrowthState, layout: unknown) {
  const catalog = decorationShopCatalog(state)
  const option = FURNITURE_LAYOUTS.find(item => item.id === layout) ?? FURNITURE_LAYOUTS[0]
  return { layout: option, items: catalog.items, placed: catalog.items.filter(item => item.selected) }
}

/** Check the current parent selection at activation; a draft cannot unlock or place anything. */
export function decorationLayoutCommitId(current: FurnitureLayoutId, draft: unknown, disabled = false): FurnitureLayoutId | null {
  return !disabled && isFurnitureLayoutId(draft) && draft !== current ? draft : null
}

export function decorationPlanToggleId(state: RoomGrowthState, id: unknown, disabled = false) {
  return decorationShopToggleId(state, id, disabled)
}

/** Manual theme context only, not a seasonal recommendation or a theme-changing command. */
export function decorationThemeLabel(theme: RoomFestival): string {
  return theme === 'spring' ? '春日' : theme === 'winter' ? '冬日' : '无装饰'
}
