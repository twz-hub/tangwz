import { decorationShopCatalog, decorationShopToggleId } from './decoration-shop.ts'
import { FURNITURE_LAYOUTS, isFurnitureLayoutId, sampleFurnitureLayout, type FurnitureLayoutId } from './furniture-editor.ts'
import type { RoomGrowthState } from './room-growth.ts'
import type { RoomFestival } from './room-festivals.ts'

/** A text-only draft of existing safe wall layouts, never a second selection owner. */
export function decorationLayoutPlan(state: RoomGrowthState, layout: unknown) {
  const catalog = decorationShopCatalog(state)
  const option = FURNITURE_LAYOUTS.find(item => item.id === layout) ?? FURNITURE_LAYOUTS[0]
  const placements = sampleFurnitureLayout(option.id)
  const items = catalog.items.map(item => {
    // Both catalogs use the existing room-growth ids; never accept caller coordinates.
    const placement = placements.find(pose => pose.id === item.id)!
    const [, y, z] = placement.position
    return { ...item, placement, placementLabel: item.selected
      ? `左墙 · Y ${y.toFixed(2)} / Z ${z.toFixed(2)}`
      : item.unlocked ? '已收起，不占位置' : '尚未解锁，不占位置' }
  })
  const placed = items.filter(item => item.selected)
  const guidance = !items.some(item => item.unlocked)
    ? '还没有已解锁的墙饰。完成真实物件互动后可解锁；预演不会解锁或摆放墙饰。'
    : !placed.length
      ? '已解锁的墙饰均已收起。可用下方“摆放”按钮放回；采用布局不会自动摆放墙饰。'
      : ''
  return { layout: option, items, placed, guidance }
}

/** Compact current-state inventory derived from the same catalog and safe layout plan. */
export function decorationCurrentSummary(state: RoomGrowthState, layout: unknown) {
  const catalog = decorationShopCatalog(state)
  const plan = decorationLayoutPlan(state, layout)
  const items = plan.items.map(item => ({
    id: item.id,
    title: item.title,
    unlocked: item.unlocked,
    selected: item.selected,
    placementLabel: item.placementLabel,
    required: item.required,
    interactionCount: catalog.count,
    conditionLabel: `真实物件互动 ${catalog.count}/${item.required} 种${item.unlocked ? '，已满足' : '，未满足'}`,
  }))
  return {
    total: items.length,
    placed: items.filter(item => item.selected).length,
    stored: items.filter(item => item.unlocked && !item.selected).length,
    locked: items.filter(item => !item.unlocked).length,
    items,
  }
}

/** Compare only visible, unlocked keepsakes using the scene's exact preset samples. */
export function decorationLayoutComparison(state: RoomGrowthState, current: unknown, draft: unknown) {
  const before = decorationLayoutPlan(state, current)
  const after = decorationLayoutPlan(state, draft)
  const items = before.items.filter(item => item.unlocked).map(item => {
    const next = after.items.find(candidate => candidate.id === item.id)!
    const changed = item.selected && (item.placement.rotationY !== next.placement.rotationY
      || item.placement.position.some((value, index) => value !== next.placement.position[index]))
    return { id: item.id, title: item.title, beforeLabel: item.placementLabel, afterLabel: next.placementLabel, changed }
  })
  return { before, after, items, changedCount: items.filter(item => item.changed).length }
}

/** Read-only preset impacts from the existing checklist, without selecting a draft. */
export function decorationLayoutCatalog(state: RoomGrowthState, current: unknown, disabled = false) {
  const currentId = decorationLayoutPlan(state, current).layout.id
  return FURNITURE_LAYOUTS.map(option => {
    const checklist = decorationLayoutChecklist(state, currentId, option.id, disabled)!
    // Count the checklist's existing exclusive effects, not a second placement/unlock model.
    const effectCounts = {
      moved: checklist.items.filter(item => item.effect === 'moved').length,
      unchanged: checklist.items.filter(item => item.effect === 'unchanged').length,
      stored: checklist.items.filter(item => item.effect === 'stored').length,
      locked: checklist.items.filter(item => item.effect === 'locked').length,
    }
    return { id: option.id, label: option.label, current: currentId === option.id,
      effectCounts,
      conditions: checklist.conditions,
      commitId: checklist.commitId,
      adoptionLabel: currentId === option.id ? '这是当前布局，无需重复采用。'
        : checklist.commitId ? '采用条件满足；仍需选择预演并确认，查看目录不会采用。'
          : '当前不满足采用条件；查看目录不会改变布局。',
      changedCount: checklist.changedCount,
      items: checklist.items.map(item => ({ ...item,
        effectLabel: item.effect === 'moved' ? '已摆放，采用此布局时才移动。' : item.effectLabel,
      })) }
  })
}

/** Read-only adoption checks and complete impacts, including keepsakes not on the wall. */
export function decorationLayoutChecklist(state: RoomGrowthState, current: FurnitureLayoutId, draft: unknown, disabled = false) {
  if (!isFurnitureLayoutId(draft)) return null
  const comparison = decorationLayoutComparison(state, current, draft)
  const commitId = decorationLayoutCommitId(current, draft, disabled)
  const items = comparison.before.items.map(item => {
    const change = comparison.items.find(candidate => candidate.id === item.id)
    const effect = !item.unlocked ? 'locked' : !item.selected ? 'stored' : change?.changed ? 'moved' : 'unchanged'
    return {
      id: item.id, title: item.title,
      conditionLabel: `${item.unlocked ? '已解锁' : '未解锁'}：需要完成 ${item.required} 种真实物件互动`,
      effect,
      effectLabel: effect === 'locked' ? '未解锁，不占位置；采用布局不会解锁或摆放。'
        : effect === 'stored' ? '已解锁但已收起，不占位置；采用布局不会自动摆放。'
          : effect === 'moved' ? '已摆放，将移动到预演位置。' : '已摆放，位置不变。',
      beforeLabel: item.placementLabel,
      afterLabel: change?.afterLabel ?? item.placementLabel,
    }
  })
  const conditions = [
    { id: 'layout', met: isFurnitureLayoutId(draft), label: '使用已有安全布局白名单' },
    { id: 'different', met: draft !== current, label: '候选布局与当前布局不同' },
    { id: 'available', met: !disabled, label: '当前允许操作装饰' },
  ]
  return { items, conditions, commitId, changedCount: comparison.changedCount }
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
