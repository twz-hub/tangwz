import {
  ROOM_GROWTH_DECORATIONS,
  ROOM_GROWTH_INTERACTIONS,
  unlockedRoomGrowthIds,
  type RoomGrowthDecorationId,
  type RoomGrowthState,
} from './room-growth.ts'

/** A derived catalog only: room-growth remains the sole progress/selection owner. */
export function decorationShopCatalog(state: RoomGrowthState) {
  const count = ROOM_GROWTH_INTERACTIONS.filter(kind => state.interactions.includes(kind)).length
  const unlocked = unlockedRoomGrowthIds(state)
  return {
    count,
    items: ROOM_GROWTH_DECORATIONS.map(item => ({
      ...item,
      unlocked: unlocked.includes(item.id),
      selected: unlocked.includes(item.id) && state.selected.includes(item.id),
    })),
  }
}

/** Recheck live parent state at activation, never trust a preview or selected id. */
export function decorationShopToggleId(
  state: RoomGrowthState, id: unknown, disabled = false,
): RoomGrowthDecorationId | null {
  if (disabled) return null
  return unlockedRoomGrowthIds(state).find(candidate => candidate === id) ?? null
}
