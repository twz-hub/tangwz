import { shallowRef } from 'vue'

export const VISITOR_BOARD_CAPACITY = 8
export const VISITOR_BOARD_TEXT_LIMIT = 200

export interface VisitorBoardEntry {
  readonly id: number
  readonly text: string
}

export type VisitorBoardClearRequest = symbol
export type VisitorBoardAddResult = 'added' | 'empty' | 'full' | 'disposed'

const emptyEntries: readonly VisitorBoardEntry[] = Object.freeze([])

export function visitorBoardCharacterCount(value: string): number {
  return Array.from(value).length
}

export function visitorBoardText(value: unknown): string {
  if (typeof value !== 'string') return ''
  let text = ''
  let count = 0
  // Bound pasted text without building an array for the whole paste.
  for (const character of value) {
    if (count++ === VISITOR_BOARD_TEXT_LIMIT) break
    text += character
  }
  return text
}

/** Create once per Nest page visit; never store the board at module scope. */
export function createVisitorBoard() {
  const entries = shallowRef(emptyEntries)
  let nextId = 1
  let pending: VisitorBoardClearRequest | null = null
  let disposed = false

  function update(value: readonly VisitorBoardEntry[]): void {
    pending = null
    entries.value = value
  }

  return {
    get entries(): readonly VisitorBoardEntry[] { return entries.value },
    add(value: unknown): VisitorBoardAddResult {
      if (disposed) return 'disposed'
      if (entries.value.length >= VISITOR_BOARD_CAPACITY) return 'full'
      const text = visitorBoardText(value).trim()
      if (!text) return 'empty'
      const entry = Object.freeze({ id: nextId++, text })
      update(Object.freeze([...entries.value, entry]))
      return 'added'
    },
    remove(id: number): boolean {
      if (disposed || !entries.value.some(entry => entry.id === id)) return false
      update(Object.freeze(entries.value.filter(entry => entry.id !== id)))
      return true
    },
    requestClear(includeDraft: boolean): VisitorBoardClearRequest | null {
      if (disposed || (!entries.value.length && !includeDraft)) return null
      pending = Symbol('visitor-board-clear')
      return pending
    },
    cancelClear(request: VisitorBoardClearRequest): void {
      if (request === pending) pending = null
    },
    confirmClear(request: VisitorBoardClearRequest): boolean {
      if (disposed || pending === null || request !== pending) return false
      update(emptyEntries)
      return true
    },
    reset(): void {
      if (!disposed) update(emptyEntries)
    },
    dispose(): void {
      disposed = true
      update(emptyEntries)
    },
  }
}

export type VisitorBoard = ReturnType<typeof createVisitorBoard>
