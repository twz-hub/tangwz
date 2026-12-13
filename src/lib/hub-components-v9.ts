import type {
  HubDataMetricCard,
  HubDataSummaryReport,
} from './hubDataCards.ts'
import type { HubFreshnessResult } from './hub-components-v6.ts'
import {
  buildInteractiveQuickActionBadges,
  type HubInteractiveActionBadge,
} from './hub-components-v7.ts'

export type HubLayoutPreset = 'single-column' | 'balanced-two-column' | 'wide-showcase'
export type HubLayoutPresetInput = HubLayoutPreset | 'auto'

export interface HubLayoutPresetSpec {
  preset: HubLayoutPreset
  columns: number
  maxCardWidthPx: number
  gapPx: number
}

const LAYOUT_PRESET_SPECS: Record<HubLayoutPreset, HubLayoutPresetSpec> = {
  'single-column': {
    preset: 'single-column',
    columns: 1,
    maxCardWidthPx: 520,
    gapPx: 16,
  },
  'balanced-two-column': {
    preset: 'balanced-two-column',
    columns: 2,
    maxCardWidthPx: 460,
    gapPx: 24,
  },
  'wide-showcase': {
    preset: 'wide-showcase',
    columns: 3,
    maxCardWidthPx: 420,
    gapPx: 28,
  },
}

export function resolveHubLayoutPreset(
  viewportWidth: number,
  cardCount: number,
  userPreference: HubLayoutPresetInput = 'auto',
): HubLayoutPresetSpec {
  if (userPreference !== 'auto') {
    return LAYOUT_PRESET_SPECS[userPreference]
  }
  const width = Number.isFinite(viewportWidth) ? Math.max(0, viewportWidth) : 1280
  const count = Number.isFinite(cardCount) ? Math.max(0, cardCount) : 0

  if (width < 640 || count <= 1) {
    return LAYOUT_PRESET_SPECS['single-column']
  }
  if (width >= 1200 && count >= 4) {
    return LAYOUT_PRESET_SPECS['wide-showcase']
  }
  return LAYOUT_PRESET_SPECS['balanced-two-column']
}

export interface HubGridSlot {
  cardId: HubDataMetricCard['id']
  columnIndex: number
  rowIndex: number
  colSpan: number
  order: number
}

export function allocateHubGridSlots(
  cards: readonly HubDataMetricCard[],
  columns: number,
): HubGridSlot[] {
  const safeColumns = Number.isFinite(columns)
    ? Math.min(4, Math.max(1, Math.floor(columns)))
    : 1

  const columnHeights = Array.from({ length: safeColumns }, () => 0)
  const slots: HubGridSlot[] = []

  for (let i = 0; i < cards.length; i += 1) {
    const card = cards[i]
    let targetCol = 0
    for (let c = 1; c < safeColumns; c += 1) {
      if (columnHeights[c] < columnHeights[targetCol]) {
        targetCol = c
      }
    }

    const rowIndex = columnHeights[targetCol]
    columnHeights[targetCol] += 1

    slots.push({
      cardId: card.id,
      columnIndex: targetCol,
      rowIndex,
      colSpan: 1,
      order: i,
    })
  }

  return slots
}

export type HubSynthesizedBadgeKind = 'action' | 'freshness' | 'healthy'

export interface HubSynthesizedBadge {
  id: string
  kind: HubSynthesizedBadgeKind
  label: string
  count: number
  to: string
  tone: HubDataMetricCard['tone']
  ariaLabel: string
}

export function synthesizeHubStatusBadges(
  report: HubDataSummaryReport,
  freshness?: HubFreshnessResult,
): HubSynthesizedBadge[] {
  const actionBadges: HubInteractiveActionBadge[] = buildInteractiveQuickActionBadges(report)
  const synthesized: HubSynthesizedBadge[] = actionBadges.map((badge) => ({
    id: `action:${badge.cardId}`,
    kind: 'action',
    label: badge.label,
    count: badge.count,
    to: badge.to,
    tone: badge.tone,
    ariaLabel: badge.ariaLabel,
  }))

  if (freshness && freshness.staleCount > 0) {
    synthesized.push({
      id: 'freshness:stale',
      kind: 'freshness',
      label: `${freshness.staleCount} 项数据待刷新`,
      count: freshness.staleCount,
      to: '/blog',
      tone: 'amber',
      ariaLabel: `数据新鲜度提示：${freshness.staleCount} 项数据待刷新`,
    })
  }

  if (synthesized.length === 0) {
    synthesized.push({
      id: 'status:healthy',
      kind: 'healthy',
      label: '全站状态良好',
      count: 0,
      to: '/blog',
      tone: 'emerald',
      ariaLabel: '全站状态良好，暂无待处理事项',
    })
  }

  return synthesized
}

export type HubThemeMode = 'day' | 'night'

export interface HubThemeCardGroup {
  groupId: 'live-pulse' | 'story-archive'
  title: string
  accentTone: HubDataMetricCard['tone']
  cards: HubDataMetricCard[]
}

export function groupHubCardsByTheme(
  cards: readonly HubDataMetricCard[],
  theme: HubThemeMode = 'night',
): HubThemeCardGroup[] {
  const livePulseIds = new Set<HubDataMetricCard['id']>(['devices', 'guestbook'])
  const livePulseCards: HubDataMetricCard[] = []
  const storyArchiveCards: HubDataMetricCard[] = []

  for (const card of cards) {
    if (livePulseIds.has(card.id)) {
      livePulseCards.push(card)
    } else {
      storyArchiveCards.push(card)
    }
  }

  const groups: HubThemeCardGroup[] = []
  if (livePulseCards.length > 0) {
    groups.push({
      groupId: 'live-pulse',
      title: theme === 'day' ? '实时动态' : '夜间脉搏',
      accentTone: 'emerald',
      cards: livePulseCards,
    })
  }
  if (storyArchiveCards.length > 0) {
    groups.push({
      groupId: 'story-archive',
      title: theme === 'day' ? '记录与心愿' : '星夜归档',
      accentTone: 'indigo',
      cards: storyArchiveCards,
    })
  }

  return theme === 'day' ? groups : groups.reverse()
}
