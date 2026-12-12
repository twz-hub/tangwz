// Visit-local UI data only. Never put visitor text into scene state or storage.
export type VisitorMood = 'calm' | 'curious' | 'affectionate' | 'playful'
export type VisitorReactionResult = 'accepted' | 'unavailable' | 'cooldown'
export type RoomTimeMode = 'auto' | 'day' | 'night'

export const visitorMoods: ReadonlyArray<{ value: VisitorMood; label: string }> = [
  { value: 'calm', label: '安静陪伴' },
  { value: 'affectionate', label: '温柔招呼' },
  { value: 'curious', label: '好奇看看' },
  { value: 'playful', label: '一起玩耍' },
]

export const VISITOR_NOTE_LIMIT = 120
export const VISITOR_REACTION_COOLDOWN_MS = 5_000

export function createVisitorReactionGate(cooldownMs = VISITOR_REACTION_COOLDOWN_MS): (now: number, react: () => boolean) => VisitorReactionResult {
  let lastAcceptedAt = Number.NEGATIVE_INFINITY
  return (now, react) => {
    if (now - lastAcceptedAt < cooldownMs) return 'cooldown'
    if (!react()) return 'unavailable'
    lastAcceptedAt = now
    return 'accepted'
  }
}

export function visitorNotePreview(value: string): string {
  // Bound pasted input as well as keyboard input; preserve complete Unicode characters.
  return Array.from(value).slice(0, VISITOR_NOTE_LIMIT).join('').trim()
}
