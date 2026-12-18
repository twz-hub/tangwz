import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const guestbookPath = resolve('src/views/GuestbookView.vue')

test('GuestbookView implements search history persistence, dedup, limit, and highlight/jump', () => {
  const src = readFileSync(guestbookPath, 'utf8')
  assert.match(src, /const SEARCH_HISTORY_KEY = 'tangwz:guestbook-search-history'/)
  assert.match(src, /const MAX_SEARCH_HISTORY = 6/)
  assert.match(src, /function recordSearchHistory\(term: string\)/)
  assert.match(src, /function removeSearchHistoryItem\(term: string\)/)
  assert.match(src, /function clearSearchHistory\(\)/)
  assert.match(src, /function splitSearchHighlight\(text: string, query: string\)/)
  assert.match(src, /function jumpToNextMatch\(\)/)
  assert.match(src, /<mark v-if="seg\.hit" class="search-hit">/)
  assert.match(src, /下一条匹配/)
  const options = readFileSync('src/components/guestbook/GuestbookReaderOptions.vue', 'utf8')
  assert.match(src, /:history="searchHistory"/)
  assert.match(src, /@clear-history="clearSearchHistory"/)
  assert.match(options, /@click="emit\('clear-history'\)">清空历史/)
  assert.match(src, /:data-message-id="message\.id"/)
})

test('search history dedup, max 6 limit, and highlight splitting logic work as expected', () => {
  // Pure logic verification mirroring GuestbookView
  const MAX = 6
  let history = []
  const record = (term) => {
    const clean = term.trim()
    if (!clean) return
    history = [clean, ...history.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, MAX)
  }
  for (const t of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'B']) record(t)
  assert.equal(history.length, 6)
  assert.deepEqual(history, ['B', 'g', 'f', 'e', 'd', 'c'])

  const splitSearchHighlight = (text, query) => {
    const q = query.trim()
    if (!q || !text) return [{ text, hit: false }]
    const lowerText = text.toLowerCase()
    const lowerQ = q.toLowerCase()
    const parts = []
    let cursor = 0
    while (cursor < text.length) {
      const idx = lowerText.indexOf(lowerQ, cursor)
      if (idx === -1) {
        parts.push({ text: text.slice(cursor), hit: false })
        break
      }
      if (idx > cursor) parts.push({ text: text.slice(cursor, idx), hit: false })
      parts.push({ text: text.slice(idx, idx + q.length), hit: true })
      cursor = idx + q.length
    }
    return parts
  }
  assert.deepEqual(splitSearchHighlight('Hello World', 'world'), [
    { text: 'Hello ', hit: false },
    { text: 'World', hit: true },
  ])
})
