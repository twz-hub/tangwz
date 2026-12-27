import type { safeStorage } from '../utils'

const TOKEN_KEY = 'tangwz:couple-token'
const AUTHOR_KEY = 'tangwz:couple-author'

type Snapshot = { token: string | null; author: string | null }

export function createCoupleAuthStorage(storage: typeof safeStorage) {
  let owned: Snapshot | null = null
  const savedToken = () => storage.get(TOKEN_KEY)
  const matches = (record: Snapshot) => savedToken() === record.token && storage.get(AUTHOR_KEY) === record.author

  function remove(record: Snapshot): void {
    if (!matches(record)) return
    storage.remove(TOKEN_KEY)
    storage.remove(AUTHOR_KEY)
  }

  function begin(candidate: string, restoring: boolean) {
    const before = { token: savedToken(), author: storage.get(AUTHOR_KEY) }
    return {
      stale: () => restoring && !matches(before),
      reject() {
        if (restoring && before.token === candidate) remove(before)
      },
      remember(author: string) {
        owned = null
        if (!matches(before)) return
        if (before.token !== candidate && !storage.set(TOKEN_KEY, candidate)) return
        const storedAuthor = before.author === author || storage.set(AUTHOR_KEY, author)
        owned = { token: candidate, author: storedAuthor ? author : before.author }
      },
    }
  }

  function clear(): void {
    if (owned) remove(owned)
    owned = null
  }

  return { savedToken, begin, clear }
}
