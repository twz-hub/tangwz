import type { VisitorMood } from './visitor-reaction.ts'

/** Ephemeral facts from genuine scene completions, never from restored badges or UI clicks. */
export const VISITOR_JOURNEY_CATEGORIES = ['pet', 'feed', 'play', 'objects'] as const
export type VisitorJourneyCategory = typeof VISITOR_JOURNEY_CATEGORIES[number]
export const VISITOR_JOURNEY_OBJECTS = ['tea', 'curtain', 'fire', 'art'] as const
export type VisitorJourneyObject = typeof VISITOR_JOURNEY_OBJECTS[number]
export type VisitorJourneyReward = 'arrival' | 'companion' | 'whole-visit'

export interface VisitorJourneyState {
  readonly sessionToken: number
  readonly sceneGeneration: number
  readonly lastRevision: number
  readonly categories: readonly VisitorJourneyCategory[]
  readonly objects: readonly VisitorJourneyObject[]
}

export type VisitorJourneyEvent =
  | { type: 'scene'; sceneGeneration: number; revision?: number }
  | { type: 'completion'; sessionToken: number; sceneGeneration: number; revision: number; kind: string; eligible: boolean }
  | { type: 'session'; sessionToken: number; sceneGeneration?: number; revision?: number }

const integer = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
const frozen = (state: VisitorJourneyState): VisitorJourneyState => Object.freeze({
  sessionToken: state.sessionToken,
  sceneGeneration: state.sceneGeneration,
  lastRevision: state.lastRevision,
  categories: Object.freeze([...state.categories]),
  objects: Object.freeze([...state.objects]),
})

/** Create once per page visit. Dispose/reset by replacing this value, not by restoring storage. */
export function createVisitorJourneyState(sceneGeneration = 0, revision = 0, sessionToken = 0): VisitorJourneyState {
  return frozen({ sessionToken: integer(sessionToken) ? sessionToken : 0, sceneGeneration: integer(sceneGeneration) ? sceneGeneration : 0,
    lastRevision: integer(revision) ? revision : 0, categories: [], objects: [] })
}

/** Parent-only reducer. Feed every real revision, even when ineligible: hidden completions
 * are consumed without awarding facts and cannot be replayed after visibility recovery.
 * The owner must still validate its captured scene reference/generation and page lifecycle.
 */
export function reduceVisitorJourney(state: VisitorJourneyState, event: unknown): VisitorJourneyState {
  if (!event || typeof event !== 'object' || Array.isArray(event)) return state
  const value = event as Record<string, unknown>
  if (value.type === 'session') {
    if (!integer(value.sessionToken) || value.sessionToken <= state.sessionToken
      || (value.sceneGeneration !== undefined && !integer(value.sceneGeneration))
      || (value.revision !== undefined && !integer(value.revision))) return state
    return frozen({ ...state, sessionToken: value.sessionToken,
      sceneGeneration: (value.sceneGeneration as number | undefined) ?? state.sceneGeneration,
      lastRevision: (value.revision as number | undefined) ?? 0, categories: [], objects: [] })
  }
  if (value.type === 'scene') {
    if (!integer(value.sceneGeneration) || value.sceneGeneration <= state.sceneGeneration
      || (value.revision !== undefined && !integer(value.revision))) return state
    return frozen({ ...state, sceneGeneration: value.sceneGeneration, lastRevision: (value.revision as number | undefined) ?? 0 })
  }
  if (value.type !== 'completion' || value.sessionToken !== state.sessionToken || value.sceneGeneration !== state.sceneGeneration
    || !integer(value.revision) || value.revision <= state.lastRevision) return state
  const next = { ...state, lastRevision: value.revision }
  // No event extras (text, identity, etc.) ever enter state. Unknown kinds still consume ordering.
  if (value.eligible !== true) return frozen(next)
  const kind = value.kind
  const object = VISITOR_JOURNEY_OBJECTS.find(item => item === kind)
  const category: VisitorJourneyCategory | undefined = kind === 'cat' ? 'pet' : kind === 'feed' ? 'feed'
    : kind === 'wand' || kind === 'yarn' ? 'play' : object ? 'objects' : undefined
  return frozen({ ...next,
    categories: VISITOR_JOURNEY_CATEGORIES.filter(item => item === category || state.categories.includes(item)),
    objects: VISITOR_JOURNEY_OBJECTS.filter(item => item === object || state.objects.includes(item)),
  })
}

export const VISITOR_JOURNEY_LABELS: Readonly<Record<VisitorJourneyCategory, string>> = Object.freeze({
  pet: '摸摸麦麦', feed: '喂一口饭', play: '一起玩耍', objects: '屋里风物',
})

const rewards = Object.freeze([
  Object.freeze({ id: 'arrival', title: '初逢纸花', description: '任意一种真实互动，折出第一片纸花。',
    reward: '一朵门廊纸花', mood: 'curious', moodLabel: '好奇看看', path: 'M32 10q18-14 17 5 20-1 6 17 14 18-6 17 1 19-17 5-18 14-17-5-20 1-6-17-14-18 6-17-1-19 17-5Z' }),
  Object.freeze({ id: 'companion', title: '温柔结带', description: '本次摸摸和喂饭都完成；顺序不限。',
    reward: '一枚相伴结带', mood: 'affectionate', moodLabel: '温柔招呼', path: 'M32 30Q7 9 9 30q2 17 23 4 21 13 23-4 2-21-23 0Zm-6 7-7 22 13-8 13 8-7-22' }),
  Object.freeze({ id: 'whole-visit', title: '满屋星笺', description: '完成摸摸、喂饭、任选一种玩耍，再与两种不同屋内风物互动。',
    reward: '一张满屋星笺', mood: 'calm', moodLabel: '安静陪伴', path: 'm32 5 8 18 20 2-15 14 5 20-18-10-18 10 5-20L4 25l20-2Z' }),
] as const)

/** Rewards are panel-only illustrations, not canonical badges, currency, unlocks or scene objects. */
export function visitorJourneyRewards(state: VisitorJourneyState) {
  return rewards.map(reward => ({ ...reward, earned: reward.id === 'arrival' ? state.categories.length > 0
    : reward.id === 'companion' ? state.categories.includes('pet') && state.categories.includes('feed')
      : VISITOR_JOURNEY_CATEGORIES.every(category => state.categories.includes(category)) && state.objects.length >= 2 }))
}

/** Fixed enum only. The caller cannot turn arbitrary text into a cat reaction. */
export function visitorJourneyMood(state: VisitorJourneyState, rewardId: unknown): VisitorMood | null {
  return visitorJourneyRewards(state).find(reward => reward.id === rewardId && reward.earned)?.mood ?? null
}
