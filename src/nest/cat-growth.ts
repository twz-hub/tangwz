/** Visit-local companionship. No hydration, storage, dates, decay or backend writes.
 * Independent of phase-one room-growth and cat-notes: never migrate or overwrite them.
 */
export const CAT_GROWTH_CARE = Object.freeze(['cat', 'feed', 'wand', 'yarn'] as const)
export type CatGrowthCare = typeof CAT_GROWTH_CARE[number]
export interface CatGrowthState {
  readonly version: 1
  readonly care: readonly CatGrowthCare[]
  readonly memoryWon: boolean
}
/** Read-only presentation derived from a snapshot, never additional visit progress. */
export interface CatGrowthCondition {
  readonly id: 'pet' | 'play' | 'feed'
  readonly label: string
  readonly completed: boolean
  readonly guidance: string
}
export interface CatGrowthPlayAlternative {
  readonly id: 'wand' | 'yarn' | 'memory'
  readonly label: string
  readonly occurred: boolean
}
export interface CatGrowthVisitSummary {
  /** One entry per distinct visit condition, independent of repeated stage requirements. */
  readonly conditions: readonly CatGrowthCondition[]
  /** Observed play alternatives; any one satisfies the shared play condition. */
  readonly playAlternatives: readonly CatGrowthPlayAlternative[]
}
export interface CatGrowthMilestone {
  readonly id: 'hello' | 'playmate' | 'companion'
  readonly title: string
  readonly description: string
  readonly unlocked: boolean
  readonly conditions: readonly CatGrowthCondition[]
  /** Partition of the canonical conditions, not new progress or play requirements. */
  readonly satisfiedConditions: readonly CatGrowthCondition[]
  readonly missingConditions: readonly CatGrowthCondition[]
}
/** A derived visit level, not XP, a relationship measurement or a saved unlock. */
export interface CatGrowthIntimacy {
  readonly level: 0 | 1 | 2 | 3
  readonly title: string
  readonly cosmetic: 'paper-bow' | null
}
export interface CatGrowthNextStageGuide {
  /** Null only when every existing visit milestone is unlocked. */
  readonly stage: CatGrowthMilestone | null
  readonly missingConditions: readonly CatGrowthCondition[]
}
export interface CatGrowthVisit {
  getState(): CatGrowthState
  /** Bind once per scene construction, before its synchronous onState callback.
   * Rebinding invalidates the previous callback but preserves this visit's care.
   * Forward actual scene interaction snapshots, never menu clicks or routine samples.
   */
  beginScene(): (interaction: unknown) => boolean
  /** Only call from the existing game's once-per-real-win completed callback.
   * A boolean return means the snapshot changed, not that a game win was verified here.
   * One win flag per visit makes duplicate/replayed completion callbacks harmless.
   */
  recordMemoryWin(game: unknown): boolean
  /** End the visit on page unmount. Old callbacks cannot repopulate cleared progress. */
  dispose(): void
}

function emptyState(): CatGrowthState {
  return Object.freeze({ version: 1, care: Object.freeze([]), memoryWon: false })
}
function isCare(value: unknown): value is CatGrowthCare {
  return CAT_GROWTH_CARE.some(kind => kind === value)
}
function validState(value: unknown): value is CatGrowthState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const state = value as Record<string, unknown>
  return state.version === 1 && Array.isArray(state.care)
    && state.care.length <= CAT_GROWTH_CARE.length && [...state.care].every(isCare)
    && new Set(state.care).size === state.care.length && typeof state.memoryWon === 'boolean'
}

/** Fixed care variety, not repeat counts or time spent. Playing either toy OR
 * completing the memory game is sufficient; nobody has to win a game to progress.
 * Invalid view snapshots fail closed. They can never seed a live visit controller.
 */
export function catGrowthVisitSummary(state: CatGrowthState): CatGrowthVisitSummary {
  const progress = validState(state) ? state : emptyState()
  const alternative = (id: CatGrowthPlayAlternative['id'], label: string, occurred: boolean): CatGrowthPlayAlternative =>
    Object.freeze({ id, label, occurred })
  const playAlternatives = Object.freeze([
    alternative('wand', '逗猫棒', progress.care.includes('wand')),
    alternative('yarn', '毛线球', progress.care.includes('yarn')),
    alternative('memory', '完整翻牌胜局', progress.memoryWon),
  ])
  const condition = (id: CatGrowthCondition['id'], label: string, completed: boolean, guidance: string): CatGrowthCondition =>
    Object.freeze({ id, label, completed, guidance: completed ? '本次访问已体验。' : guidance })
  return Object.freeze({
    conditions: Object.freeze([
      condition('pet', '摸摸麦麦', progress.care.includes('cat'), '在场景里摸摸麦麦一次。'),
      condition('play', '一起玩', playAlternatives.some(item => item.occurred), '任选一次：体验毛线球、逗猫棒，或完整赢一局翻牌。'),
      condition('feed', '喂食', progress.care.includes('feed'), '在场景里喂食麦麦一次。'),
    ]),
    playAlternatives,
  })
}

export function catGrowthMilestones(state: CatGrowthState): readonly CatGrowthMilestone[] {
  const [pet, play, feed] = catGrowthVisitSummary(state).conditions
  const milestone = (id: CatGrowthMilestone['id'], title: string, description: string, conditions: CatGrowthCondition[]) => {
    const satisfiedConditions = Object.freeze(conditions.filter(condition => condition.completed))
    const missingConditions = Object.freeze(conditions.filter(condition => !condition.completed))
    return Object.freeze({ id, title, description, unlocked: missingConditions.length === 0,
      conditions: Object.freeze(conditions), satisfiedConditions, missingConditions })
  }
  return Object.freeze([
    milestone('hello', '初次靠近', '在场景里摸摸麦麦。', [pet]),
    milestone('playmate', '一起玩过', '摸摸麦麦，并任选毛线球、逗猫棒或完整翻牌胜局中的一种；体验顺序不限。', [pet, play]),
    milestone('companion', '安心相伴', '本次访问里体验摸摸、喂食和一次玩耍。每种体验只需一次。', [pet, play, feed]),
  ])
}

/** Reuse complete canonical milestones: feed/play before pet never skip a level.
 * The paper bow decorates only the panel illustration, never the scene cat.
 */
export function catGrowthIntimacy(state: CatGrowthState): CatGrowthIntimacy {
  const stages = catGrowthMilestones(state)
  const level = stages.filter(stage => stage.unlocked).length as CatGrowthIntimacy['level']
  return Object.freeze({ level, title: level ? stages[level - 1].title : '慢慢认识',
    cosmetic: stages[2].unlocked ? 'paper-bow' : null })
}

/** Read-only next step, using the existing stages and their unique summary conditions.
 * Optional play alternatives stay one condition, never a checklist of games/toys.
 */
export function catGrowthNextStageGuide(state: CatGrowthState): CatGrowthNextStageGuide {
  const stage = catGrowthMilestones(state).find(item => !item.unlocked) ?? null
  return Object.freeze({
    stage,
    missingConditions: stage?.missingConditions ?? Object.freeze([]),
  })
}

/** Optional local paper exports from canonical stages only. No identity, dates or new progress. */
export function catGrowthKeepsakes(state: CatGrowthState) {
  return catGrowthMilestones(state).filter(stage => stage.unlocked).map(stage => ({
    id: stage.id,
    title: stage.title,
    text: `麦麦相伴纸笺 · ${stage.title}\n${stage.description}\n本次已体验：${stage.conditions.map(condition => condition.label).join('、')}。\n仅为本次访问的本地纪念，不是永久等级或真实关系证明。\n`,
  }))
}

/** Create at page/visit scope, not on panel open or scene rebuild. No seed/restore
 * API by design: persisted phase-one progress cannot grant this visit's milestones.
 * All returned state is frozen and contains only finite allowlisted facts.
 */
export function createCatGrowthVisit(): CatGrowthVisit {
  let state = emptyState()
  let generation: object = {}
  let disposed = false
  return Object.freeze({
    getState: () => state,
    beginScene(): (interaction: unknown) => boolean {
      const current = generation = {}
      let lastRevision = 0
      return (interaction: unknown): boolean => {
        if (disposed || current !== generation || !interaction || typeof interaction !== 'object' || Array.isArray(interaction)) return false
        const value = interaction as Record<string, unknown>
        if (!Number.isSafeInteger(value.revision) || (value.revision as number) <= lastRevision) return false
        // Consume real scene ordering even for non-care kinds. A revision is global
        // to this scene, not per kind; the same revision cannot grant another action.
        lastRevision = value.revision as number
        if (!isCare(value.kind) || state.care.includes(value.kind)) return false
        const kind = value.kind
        state = Object.freeze({ version: 1, care: Object.freeze(CAT_GROWTH_CARE.filter(item => item === kind || state.care.includes(item))), memoryWon: state.memoryWon })
        return true
      }
    },
    recordMemoryWin(game: unknown): boolean {
      if (disposed || game !== 'memory' || state.memoryWon) return false
      state = Object.freeze({ version: 1, care: state.care, memoryWon: true })
      return true
    },
    dispose(): void {
      disposed = true
      generation = {}
      state = emptyState()
    },
  })
}
