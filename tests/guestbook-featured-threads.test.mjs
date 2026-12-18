import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const src = readFileSync('src/views/GuestbookView.vue', 'utf8')
const options = readFileSync('src/components/guestbook/GuestbookReaderOptions.vue', 'utf8')

test('GuestbookView prioritizes featured messages in pinned section with 精选置顶 badge', () => {
  assert.match(src, /isFeatured\(m\.id\) \|\| isPinned\(m\.id\)/)
  assert.match(src, /Number\(isFeatured\(b\.id\)\) - Number\(isFeatured\(a\.id\)\)/)
  assert.match(src, /class="pin-badge featured-pin-badge">精选置顶<\/span>/)
})

test('GuestbookView computes and renders reaction summary bar with top emoji', () => {
  assert.match(src, /const reactionSummary = computed/)
  assert.match(src, /:reaction-total="reactionSummary\.total"/)
  assert.match(src, /:top-reaction="reactionSummary\.top"/)
  assert.match(options, /class="reaction-summary-bar"/)
  assert.match(options, /\{\{ reactionTotal \}\} 次；不是全站热度/)
  assert.match(options, /本机最多 \{\{ topReaction\.emoji \}\} \(\{\{ topReaction\.count \}\}\)/)
})

test('GuestbookView supports one-click reply thread collapse/expand with persistence', () => {
  assert.match(src, /function toggleAllThreadsExpanded\(\): void/)
  assert.match(src, /saveExpandedThreadIds\(next\)/)
  assert.match(src, /@toggle-expand="toggleThreadExpanded\(message\.id, \$event\)"/)
  assert.match(options, /@click="emit\('toggle-expand'\)"/)
  assert.match(options, /一键折叠全部回复/)
  assert.match(options, /一键展开全部回复/)
})
