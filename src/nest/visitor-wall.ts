import type { VisitorMood, VisitorReactionResult } from './visitor-reaction.ts'

// Only the stationery is shared. Each open dialog owns its six spaces.
export const VISITOR_WALL_CAPACITY = 6

function stationery<const T extends { id: string; label: string; mood: VisitorMood; text: string }>(cards: T[]) {
  return Object.freeze(cards.map(card => Object.freeze(card)))
}

export const VISITOR_WALL_TEMPLATES = stationery([
  { id: 'sun', label: '晒太阳', mood: 'calm', text: '窗台最暖的那一块，留给麦麦。' },
  { id: 'paws', label: '碰个爪', mood: 'affectionate', text: '伸出小爪子，和今天的我击个掌吧。' },
  { id: 'leaf', label: '听风声', mood: 'curious', text: '麦麦，刚才敲窗的是哪片叶子呀？' },
  { id: 'yarn', label: '滚球球', mood: 'playful', text: '毛线球滚到脚边啦，换你传给我。' },
  { id: 'book', label: '陪你读', mood: 'affectionate', text: '你靠着我的手，我慢一点翻书。' },
  { id: 'moon', label: '道晚安', mood: 'calm', text: '月光铺好小被子了，麦麦晚安。' },
])
const daily = stationery([
  { id: 'rain', label: '数雨滴', mood: 'curious', text: '玻璃上两颗小雨滴，猜猜哪颗先到窗台？' },
  { id: 'nap', label: '打个盹', mood: 'calm', text: '小毯子给你盖好，醒来再伸个大懒腰。' },
  { id: 'box', label: '躲猫猫', mood: 'playful', text: '纸箱后面露出一截尾巴，是谁藏在里面呀？' },
  { id: 'scarf', label: '织围巾', mood: 'affectionate', text: '给你织一条小围巾，留个线头让你玩。' },
])
// Fixed Gregorian month/day pairs only. Every holiday stays available all year.
const holidays = stationery([
  { id: 'new-year', day: 101, label: '元旦', mood: 'playful', text: '新年第一枚小爪印，盖在日历的第一页。' },
  { id: 'valentine', day: 214, label: '情人节', mood: 'affectionate', text: '把两枚小爪印拼成一颗心，送给你。' },
  { id: 'children', day: 601, label: '儿童节', mood: 'playful', text: '今天一起当小朋友，把纸箱搭成一座城堡。' },
  { id: 'christmas', day: 1225, label: '圣诞节', mood: 'curious', text: '挂在床头的小袜子里，藏着哪颗铃铛？' },
])
const featured = Object.freeze([...daily, ...holidays])
const catalog = [...VISITOR_WALL_TEMPLATES, ...featured]
export type VisitorWallTemplate = typeof catalog[number]
export type VisitorWallFeaturedCard = typeof featured[number]

export interface VisitorWallFeature {
  readonly holiday: boolean
  readonly card: VisitorWallFeaturedCard
  readonly other: VisitorWallFeaturedCard
}

export function isVisitorWallFeaturedCard(card: unknown): card is VisitorWallFeaturedCard {
  return featured.some(item => item === card)
}

/** Only the eight original cards may be bookmarked in this dialog. No caller text or IDs. */
function copyFavorites(favorites: readonly VisitorWallFeaturedCard[]) {
  if (!Array.isArray(favorites) || favorites.length > featured.length) return null
  const next: VisitorWallFeaturedCard[] = []
  for (let i = 0; i < favorites.length; i++) {
    const card = favorites[i]
    if (!isVisitorWallFeaturedCard(card) || next.includes(card)) return null
    next.push(card)
  }
  return next
}

export function toggleVisitorWallFavorite(favorites: readonly VisitorWallFeaturedCard[], card: unknown): readonly VisitorWallFeaturedCard[] | null {
  const next = copyFavorites(favorites)
  if (!next || !isVisitorWallFeaturedCard(card)) return null
  const index = next.indexOf(card)
  if (index < 0) next.push(card)
  else next.splice(index, 1)
  return Object.freeze(next)
}

// These are manual assignments, independent of the daily and holiday decks.
export const VISITOR_WALL_FAVORITE_GROUPS = Object.freeze([
  Object.freeze({ id: 'none', label: '未分组' }),
  Object.freeze({ id: 'company', label: '陪伴' }),
  Object.freeze({ id: 'play', label: '玩耍' }),
  Object.freeze({ id: 'wishes', label: '祝福' }),
] as const)
export type VisitorWallFavoriteGroup = typeof VISITOR_WALL_FAVORITE_GROUPS[number]
export type VisitorWallFavoriteGroupId = VisitorWallFavoriteGroup['id']
export type VisitorWallFavoriteGroupNames = Readonly<Record<VisitorWallFavoriteGroupId, string>>
export const VISITOR_WALL_FAVORITE_GROUP_NAME_LIMIT = 20

export function createVisitorWallFavoriteGroupNames(): VisitorWallFavoriteGroupNames {
  return Object.freeze(Object.fromEntries(VISITOR_WALL_FAVORITE_GROUPS.map(group => [group.id, group.label]))) as VisitorWallFavoriteGroupNames
}

export function normalizeVisitorWallFavoriteGroupName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim().replace(/\s+/gu, ' ')
  if (!normalized || [...normalized].length > VISITOR_WALL_FAVORITE_GROUP_NAME_LIMIT || /[\u0000-\u001f\u007f]/u.test(normalized)) return null
  return normalized
}

export function isVisitorWallFavoriteGroup(group: unknown): group is VisitorWallFavoriteGroup {
  return VISITOR_WALL_FAVORITE_GROUPS.some(option => option === group)
}

export type VisitorWallFavoriteAction = 'up' | 'down' | 'remove'

/** List actions never add a missing card or wrap around at either end. */
export function manageVisitorWallFavorite(
  favorites: readonly VisitorWallFeaturedCard[], card: unknown, action: VisitorWallFavoriteAction,
): readonly VisitorWallFeaturedCard[] | null {
  const next = copyFavorites(favorites)
  if (!next || !isVisitorWallFeaturedCard(card)) return null
  const index = next.indexOf(card)
  if (index < 0) return null
  if (action === 'remove') next.splice(index, 1)
  else {
    const target = action === 'up' ? index - 1 : action === 'down' ? index + 1 : -1
    if (target < 0 || target >= next.length) return null
    next[index] = next[target]!
    next[target] = card
  }
  return Object.freeze(next)
}

export function visitorWallFeature(date: Date): VisitorWallFeature {
  const month = date.getMonth(), day = date.getDate()
  const festive = holidays.find(card => card.day === (month + 1) * 100 + day)
  // Count local calendar days, independent of the time of day and DST offsets.
  const serial = Date.UTC(date.getFullYear(), month, day) / 86_400_000 || 0
  const regular = daily[((serial % daily.length) + daily.length) % daily.length]!
  return Object.freeze(festive ? { holiday: true, card: festive, other: regular } : { holiday: false, card: regular, other: holidays[0]! })
}

export function nextVisitorWallFeature(pick: VisitorWallFeature, switchGroup = false): VisitorWallFeature | null {
  if (typeof pick?.holiday !== 'boolean' || typeof switchGroup !== 'boolean') return null
  const deck: readonly VisitorWallFeaturedCard[] = pick.holiday ? holidays : daily
  const index = deck.indexOf(pick.card)
  if (index < 0 || !(pick.holiday ? daily : holidays).some(card => card === pick.other)) return null
  // Remember both positions for this dialog. Returning to the same card still creates a fresh pick.
  return Object.freeze(switchGroup
    ? { holiday: !pick.holiday, card: pick.other, other: pick.card }
    : { holiday: pick.holiday, card: deck[(index + 1) % deck.length]!, other: pick.other })
}

export interface VisitorWallEntry {
  readonly template: VisitorWallTemplate
  readonly reaction: VisitorReactionResult | null
}

export function visitorWallReactionText(result: VisitorReactionResult): string {
  if (result === 'accepted') return '已触发本机猫咪反应。'
  if (result === 'cooldown') return '麦麦正在休息，没有触发新的反应。'
  return '暂时无法触发猫咪反应。'
}

export function createVisitorWallEntry(
  templateId: unknown,
  react?: (mood: VisitorMood) => VisitorReactionResult,
): VisitorWallEntry | null {
  const template = catalog.find(card => card.id === templateId)
  if (!template) return null
  if (!react) return { template, reaction: null }
  let reaction: VisitorReactionResult = 'unavailable'
  try {
    const result = react(template.mood)
    if (result === 'accepted' || result === 'cooldown') reaction = result
  } catch {
    // A scene failure must not lose the local sticker or pretend the cat reacted.
  }
  return { template, reaction }
}
