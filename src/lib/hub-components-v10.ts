import type {
  HubDataMetricCard,
  HubDataSummaryReport,
} from './hubDataCards.ts'
import type { HubFreshnessResult } from './hub-components-v6.ts'
import {
  allocateHubGridSlots,
  resolveHubLayoutPreset,
  synthesizeHubStatusBadges,
  type HubGridSlot,
  type HubLayoutPresetInput,
  type HubLayoutPresetSpec,
  type HubSynthesizedBadge,
} from './hub-components-v9.ts'

export type HubHealthTier = 'optimal' | 'attention' | 'degraded'

export interface HubHealthScore {
  score: number
  tier: HubHealthTier
  warnCount: number
  staleCount: number
}

export function computeHubHealthScore(
  _report: HubDataSummaryReport,
  freshness?: HubFreshnessResult,
): HubHealthScore {
  const warnCount = 0
  const mutedCount = 0
  const staleCount = freshness ? Math.max(0, freshness.staleCount) : 0

  const penalty = warnCount * 18 + mutedCount * 6 + staleCount * 10
  const score = Math.max(0, Math.min(100, 100 - penalty))

  let tier: HubHealthTier = 'optimal'
  if (score < 60) {
    tier = 'degraded'
  } else if (score < 85) {
    tier = 'attention'
  }

  return {
    score,
    tier,
    warnCount,
    staleCount,
  }
}

export function pinHubCards(
  cards: readonly HubDataMetricCard[],
  pinnedIds: readonly HubDataMetricCard['id'][],
): HubDataMetricCard[] {
  if (pinnedIds.length === 0) return [...cards]
  const seen = new Set<HubDataMetricCard['id']>()
  const orderedPinned: HubDataMetricCard['id'][] = []
  for (const id of pinnedIds) {
    if (!seen.has(id)) {
      seen.add(id)
      orderedPinned.push(id)
    }
  }

  const byId = new Map(cards.map((c) => [c.id, c]))
  const pinned: HubDataMetricCard[] = []
  for (const id of orderedPinned) {
    const card = byId.get(id)
    if (card) pinned.push(card)
  }

  const rest = cards.filter((c) => !seen.has(c.id))
  return [...pinned, ...rest]
}

export interface HubComponentManifestOptions {
  viewportWidth?: number
  layoutPreference?: HubLayoutPresetInput
  pinnedIds?: readonly HubDataMetricCard['id'][]
  freshness?: HubFreshnessResult
}

export interface HubComponentManifest {
  layout: HubLayoutPresetSpec
  cards: HubDataMetricCard[]
  slots: HubGridSlot[]
  badges: HubSynthesizedBadge[]
  health: HubHealthScore
}

export function buildHubComponentManifest(
  report: HubDataSummaryReport,
  options: HubComponentManifestOptions = {},
): HubComponentManifest {
  const cards = pinHubCards(report.cards, options.pinnedIds ?? [])
  const layout = resolveHubLayoutPreset(
    options.viewportWidth ?? 1280,
    cards.length,
    options.layoutPreference ?? 'auto',
  )
  const slots = allocateHubGridSlots(cards, layout.columns)
  const badges = synthesizeHubStatusBadges(report, options.freshness)
  const health = computeHubHealthScore(report, options.freshness)

  return {
    layout,
    cards,
    slots,
    badges,
    health,
  }
}

export function formatHubManifestSummary(manifest: HubComponentManifest): string {
  const lines = [
    `Hub Layout: ${manifest.layout.preset} (${manifest.layout.columns} cols)`,
    `Health: ${manifest.health.score}/100 (${manifest.health.tier})`,
    `Cards (${manifest.cards.length}): ${manifest.cards.map((c) => `${c.label}=${c.value}`).join(', ')}`,
  ]
  if (manifest.badges.length > 0) {
    lines.push(`Badges: ${manifest.badges.map((b) => b.label).join(' | ')}`)
  }
  return lines.join('\n')
}
