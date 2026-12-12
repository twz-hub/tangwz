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
export interface CatGrowthMilestone {
  readonly id: 'hello' | 'playmate' | 'companion'
  readonly title: string
  readonly description: string
  readonly unlocked: boolean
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
export function catGrowthMilestones(state: CatGrowthState): readonly CatGrowthMilestone[] {
  const progress = validState(state) ? state : emptyState()
  const pet = progress.care.includes('cat')
  const play = progress.memoryWon || progress.care.includes('wand') || progress.care.includes('yarn')
  return Object.freeze([
    Object.freeze({ id: 'hello' as const, title: '初次靠近', description: '在场景里摸摸麦麦。', unlocked: pet }),
    Object.freeze({ id: 'playmate' as const, title: '一起玩过', description: '摸摸麦麦后，体验毛线球、逗猫棒或完整赢一局翻牌；顺序不限。', unlocked: pet && play }),
    Object.freeze({ id: 'companion' as const, title: '安心相伴', description: '本次访问里体验摸摸、喂食和一次玩耍。每种体验只需一次。', unlocked: pet && play && progress.care.includes('feed') }),
  ])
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
