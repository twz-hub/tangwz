import type { VisitorMood } from './visitor-reaction.ts'

export const VOICE_BUBBLE_CAPACITY = 3
export const VOICE_BUBBLE_TEXT_LIMIT = 80

export type VoiceBubbleId = VisitorMood | 'cat' | 'feed' | 'toy'
export interface VoiceBubble {
  readonly id: VoiceBubbleId
  readonly mood: VisitorMood
  readonly text: string
}
export type VoiceBubbleQueue = readonly VoiceBubble[]

/** Authored cat subtitles, never transcriptions or replies to visitor text. */
export const VOICE_BUBBLES: readonly VoiceBubble[] = Object.freeze([
  { id: 'calm', mood: 'calm', text: '呼噜……把这一小会儿留给发呆吧。' },
  { id: 'curious', mood: 'curious', text: '喵？窗边好像藏着一小束光。' },
  { id: 'affectionate', mood: 'affectionate', text: '咪呜，今天也适合软软地窝一会儿。' },
  { id: 'playful', mood: 'playful', text: '喵呜，爪爪已经准备好玩耍啦。' },
  { id: 'cat', mood: 'affectionate', text: '呼噜噜，摸摸时间也是休息时间。' },
  { id: 'feed', mood: 'calm', text: '吧唧吧唧，慢慢吃才有滋味。' },
  { id: 'toy', mood: 'playful', text: '喵！小爪子要追上玩具啦。' },
].map(bubble => Object.freeze(bubble as VoiceBubble)))

/** Exact primitive whitelist: neither coercion nor arbitrary text is accepted. */
export function getVoiceBubble(input: unknown): VoiceBubble | null {
  return typeof input === 'string' ? VOICE_BUBBLES.find(bubble => bubble.id === input) ?? null : null
}

export function createVoiceBubbleQueue(): VoiceBubbleQueue {
  return Object.freeze([])
}

// Canonicalize bounded snapshots too, so a forged text property can never enter
// the visible queue. Do not scan arbitrarily large external arrays.
function canonicalQueue(queue: VoiceBubbleQueue): VoiceBubbleQueue {
  const result: VoiceBubble[] = []
  for (const entry of queue.slice(0, VOICE_BUBBLE_CAPACITY)) {
    const bubble = getVoiceBubble(entry?.id)
    if (bubble && !result.some(existing => existing.id === bubble.id)) result.push(bubble)
  }
  return Object.freeze(result)
}

/** Full queues retain their current entries; no silent eviction or timer. */
export function pushVoiceBubble(queue: VoiceBubbleQueue, moodOrId: VoiceBubbleId): VoiceBubbleQueue {
  const next = canonicalQueue(queue)
  const bubble = getVoiceBubble(moodOrId)
  if (!bubble || next.length >= VOICE_BUBBLE_CAPACITY || next.some(entry => entry.id === bubble.id)) return next
  return Object.freeze([...next, bubble])
}

export function dismissVoiceBubble(queue: VoiceBubbleQueue, id: VoiceBubbleId): VoiceBubbleQueue {
  return Object.freeze(canonicalQueue(queue).filter(bubble => bubble.id !== id))
}

/** Parent-driven FIFO advancement, including under reduced motion or no audio. */
export function advanceVoiceBubble(queue: VoiceBubbleQueue): VoiceBubbleQueue {
  return Object.freeze(canonicalQueue(queue).slice(1))
}
