import { onMounted, onUnmounted, ref, shallowRef } from 'vue'

const KEY = 'tangwz:blog-bookmarks'
const savedSlugs = shallowRef<ReadonlySet<string>>(new Set())
const sessionOnly = ref(false)
const readUnavailable = ref(false)
const pending = new Map<string, boolean>()

function decode(value: string | null): Set<string> {
  if (value === null) return new Set()
  const parsed: unknown = JSON.parse(value)
  // An unreadable or partly damaged snapshot is not a confirmed empty library.
  if (!Array.isArray(parsed) || parsed.some(slug => typeof slug !== 'string' || !slug.length)) {
    throw new Error('Invalid bookmark snapshot')
  }
  return new Set(parsed)
}

export function useBlogBookmarks() {
  function refresh(): void {
    let latest: Set<string>
    let readable = true
    try {
      latest = decode(localStorage.getItem(KEY))
    } catch {
      readable = false
      latest = new Set(savedSlugs.value)
    }
    // Reapply only this tab's unpersisted choices, preserving unrelated edits in other tabs.
    for (const [slug, saved] of pending) {
      if (saved) latest.add(slug)
      else latest.delete(slug)
    }
    savedSlugs.value = latest
    readUnavailable.value = !readable
    if (!readable) {
      sessionOnly.value = true
      return
    }
    if (pending.size) {
      try { localStorage.setItem(KEY, JSON.stringify([...latest])) }
      catch { sessionOnly.value = true; return }
      pending.clear()
    }
    sessionOnly.value = false
  }
  function storageChanged(event: StorageEvent): void {
    if (event.key === KEY || event.key === null) refresh()
  }

  refresh()
  onMounted(() => window.addEventListener('storage', storageChanged))
  onUnmounted(() => window.removeEventListener('storage', storageChanged))

  function toggleBookmark(slug: string): void {
    pending.set(slug, !savedSlugs.value.has(slug))
    refresh()
  }

  function removeBookmarks(slugs: readonly string[]): void {
    for (const slug of slugs) pending.set(slug, false)
    refresh()
  }

  return { savedSlugs, sessionOnly, readUnavailable, refresh, toggleBookmark, removeBookmarks }
}
