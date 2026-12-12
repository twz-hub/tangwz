import { visitorMoods, type VisitorMood } from './visitor-reaction.ts'

const greetingLines: Record<VisitorMood, string> = {
  calm: '麦麦，我在窗边陪你坐一会儿。',
  affectionate: '你好呀，麦麦！给你留一声轻轻的招呼。',
  curious: '麦麦，窗外那片叶子也在和你打招呼吗？',
  playful: '麦麦，猜猜毛线球会滚到哪儿？',
}

export const VISITOR_GREETINGS = Object.freeze(visitorMoods.map(({ value, label }) =>
  Object.freeze({ mood: value, label, text: greetingLines[value] }),
))

export function isVisitorGreetingMood(value: unknown): value is VisitorMood {
  return VISITOR_GREETINGS.some(card => card.mood === value)
}
