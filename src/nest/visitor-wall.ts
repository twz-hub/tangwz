import type { VisitorMood, VisitorReactionResult } from './visitor-reaction.ts'

// Only the stationery is shared. Each open dialog owns its six spaces.
export const VISITOR_WALL_CAPACITY = 6
const templates = [
  { id: 'sun', label: '晒太阳', mood: 'calm', text: '窗台最暖的那一块，留给麦麦。' },
  { id: 'paws', label: '碰个爪', mood: 'affectionate', text: '伸出小爪子，和今天的我击个掌吧。' },
  { id: 'leaf', label: '听风声', mood: 'curious', text: '麦麦，刚才敲窗的是哪片叶子呀？' },
  { id: 'yarn', label: '滚球球', mood: 'playful', text: '毛线球滚到脚边啦，换你传给我。' },
  { id: 'book', label: '陪你读', mood: 'affectionate', text: '你靠着我的手，我慢一点翻书。' },
  { id: 'moon', label: '道晚安', mood: 'calm', text: '月光铺好小被子了，麦麦晚安。' },
] as const
export const VISITOR_WALL_TEMPLATES = Object.freeze(templates.map(card => Object.freeze(card)))
export type VisitorWallTemplate = typeof VISITOR_WALL_TEMPLATES[number]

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
  const template = VISITOR_WALL_TEMPLATES.find(card => card.id === templateId)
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
