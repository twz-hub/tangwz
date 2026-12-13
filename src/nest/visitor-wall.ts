import { VISITOR_NOTE_LIMIT, visitorMoods, type VisitorMood, type VisitorReactionResult } from './visitor-reaction.ts'

// Deliberately no persistence or scene contract: each dialog owns its own entries.
export const VISITOR_WALL_CAPACITY = 6
export const VISITOR_WALL_TEXT_LIMIT = VISITOR_NOTE_LIMIT

export interface VisitorWallEntry {
  text: string
  mood: VisitorMood
  reaction: VisitorReactionResult
}

export function isVisitorWallMood(value: unknown): value is VisitorMood {
  return visitorMoods.some(option => option.value === value)
}

export function visitorWallText(value: unknown): string {
  if (typeof value !== 'string') return ''
  let result = ''
  let count = 0
  // Stop at the limit rather than allocate an array for arbitrarily long pasted input.
  for (const character of value) {
    if (count++ === VISITOR_WALL_TEXT_LIMIT) break
    result += character
  }
  return result
}

export function visitorWallReactionText(result: VisitorReactionResult): string {
  if (result === 'accepted') return '已触发本机猫咪反应；文字未发送，也未共享。'
  if (result === 'cooldown') return '麦麦正在休息，没有触发新的反应。可在上次反应 5 秒后，用新的招呼再试；文字未发送。'
  return '现在无法触发猫咪反应（也可能是场景暂不可用）；文字仍只在本机墙上，未发送。'
}

export function createVisitorWallEntry(
  text: unknown,
  mood: unknown,
  react: (mood: VisitorMood) => VisitorReactionResult,
): VisitorWallEntry | null {
  const boundedText = visitorWallText(text).trim()
  if (!boundedText || !isVisitorWallMood(mood)) return null
  let reaction: VisitorReactionResult = 'unavailable'
  try {
    const result = react(mood)
    if (result === 'accepted' || result === 'cooldown') reaction = result
  } catch {
    // A scene failure must not lose the local text or pretend the cat reacted.
  }
  return { text: boundedText, mood, reaction }
}
