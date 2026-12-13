import type { NestInteraction, NestState } from './scene.ts'

interface CatCollectible {
  readonly id: string
  readonly kind: NestInteraction
  readonly title: string
  readonly hint: string
  readonly note: string
}

/** Fixed fictional observations, in display order. Each maps to a real scene completion. */
export const CAT_COLLECTION_CATALOG = Object.freeze(([
  { id: 'soft-cheeks', kind: 'cat', title: '软乎乎的脸颊', hint: '摸摸麦麦。', note: '在小窝故事里，麦麦把脸颊贴到手心，把这里当成了一小块晒暖的坐垫。' },
  { id: 'slow-supper', kind: 'feed', title: '慢慢吃饭派', hint: '在场景里喂一次麦麦。', note: '麦麦吃饭不赶时间，连尾巴都跟着一口一口地慢了下来。' },
  { id: 'yarn-watcher', kind: 'yarn', title: '毛线球观察员', hint: '和麦麦玩一次毛线球。', note: '毛线球只挪了一点点，麦麦就在心里给它画好了整条路线。' },
  { id: 'feather-ears', kind: 'wand', title: '竖起的耳尖', hint: '和麦麦玩一次逗猫棒。', note: '逗猫棒刚晃一下，麦麦的两只耳朵就先一步跑去看热闹了。' },
  { id: 'window-seat', kind: 'curtain', title: '窗边光线收藏家', hint: '在房间里操作一次窗帘。', note: '在麦麦的想象里，窗帘边的每一缕光，都能叠成一张小小的坐垫。' },
  { id: 'pinwheel-friend', kind: 'plant', title: '纸风车的邻居', hint: '给房间里的绿萝浇一次水。', note: '麦麦猜纸风车正在数风，一圈算一个，数累了就一起发呆。' },
] as const satisfies readonly CatCollectible[]).map(entry => Object.freeze(entry)))

// One bit per catalog entry: no identifiers, counts, ordering, revisions or user content.
// This number lives in the visit owner only; there is deliberately no restore/export API.
export type CatCollectionState = number
const FULL_COLLECTION = (1 << CAT_COLLECTION_CATALOG.length) - 1

export function createCatCollectionState(): CatCollectionState { return 0 }

function canonicalState(state: unknown): CatCollectionState {
  return typeof state === 'number' && Number.isInteger(state) && state >= 0 && state <= FULL_COLLECTION
    ? state || 0 : createCatCollectionState()
}

type CatCollectionCompletion = NonNullable<NestState['interaction']>

function completedKind(interaction: unknown): CatCollectionCompletion['kind'] | undefined {
  // Read only plain data fields. Never coerce, invoke accessors, or retain the event object.
  try {
    if (!interaction || typeof interaction !== 'object' || Array.isArray(interaction)
      || Object.getPrototypeOf(interaction) !== Object.prototype) return
    const keys = Reflect.ownKeys(interaction)
    if (keys.length !== 2 || !keys.includes('kind') || !keys.includes('revision')) return
    const kindDescriptor = Object.getOwnPropertyDescriptor(interaction, 'kind')
    const revisionDescriptor = Object.getOwnPropertyDescriptor(interaction, 'revision')
    if (!kindDescriptor || !('value' in kindDescriptor) || !revisionDescriptor || !('value' in revisionDescriptor)) return
    const kind: unknown = kindDescriptor.value
    const revision: unknown = revisionDescriptor.value
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision <= 0) return
    return CAT_COLLECTION_CATALOG.find(entry => entry.kind === kind)?.kind
  } catch { return undefined }
}

/** Call only with fresh scene completions from the owner's revision guard, never menu clicks or snapshots. */
export function recordCatCollectionInteraction(state: CatCollectionState, interaction: unknown): CatCollectionState {
  const current = canonicalState(state)
  const kind = completedKind(interaction)
  const index = CAT_COLLECTION_CATALOG.findIndex(entry => entry.kind === kind)
  return index < 0 ? current : current | (1 << index)
}

export function catCollectionEntries(state: unknown) {
  const current = canonicalState(state)
  return CAT_COLLECTION_CATALOG.map((entry, index) => ({ ...entry, discovered: (current & (1 << index)) !== 0 }))
}
