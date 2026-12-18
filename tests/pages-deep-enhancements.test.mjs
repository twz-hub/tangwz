import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

function readSrc(rel) {
  return readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8')
}

test('TravelFootprintStats renders placesPerTrip and couple percentage', () => {
  const src = readSrc('src/components/travel/TravelFootprintStats.vue')
  assert.match(src, /placesPerTrip/)
  assert.match(src, /地点\/程/)
})

test('YearbookSearchBar renders quick has:photo filter toggle', () => {
  const src = readSrc('src/components/yearbook/YearbookSearchBar.vue')
  assert.match(src, /仅看含图/)
  assert.match(src, /toggleSyntaxToken\('has:photo'\)/)
})

test('GuestbookView supports clicking reaction summary chips to filter messages', () => {
  const src = readSrc('src/views/GuestbookView.vue')
  const options = readSrc('src/components/guestbook/GuestbookReaderOptions.vue')
  assert.match(src, /activeReactionFilter/)
  assert.match(src, /@select-reaction="toggleReactionFilter"/)
  assert.match(options, /@click="emit\('select-reaction', item\.emoji\)"/)
})

test('TodosCollabPanel renders smoothness ratio and reset filter button', () => {
  const src = readSrc('src/components/todos/TodosCollabPanel.vue')
  assert.match(src, /顺畅度/)
  assert.match(src, /handoffFilter !== 'all'/)
})

test('HubCommandBar renders quick command mode toggle button', () => {
  const src = readSrc('src/components/HubCommandBar.vue')
  assert.match(src, /切换快捷指令模式/)
  assert.match(src, /&gt; 指令/)
})

test('TravelMapAggregation renders clickable top destination pill', () => {
  const source = readSrc('src/components/travel/TravelMapAggregation.vue')
  assert.match(source, /最常去：/)
  assert.match(source, /toggleCity\(filteredAggregation\.clusters\[0\]\.destination\)/)
})

test('YearbookView renders timeline sort order toggle', () => {
  const source = readSrc('src/views/YearbookView.vue')
  assert.match(source, /timelineOrder/)
  assert.match(source, /最新优先/)
  assert.match(source, /最早优先/)
})

test('GuestbookView renders search scope toggle', () => {
  const source = readSrc('src/views/GuestbookView.vue')
  const options = readSrc('src/components/guestbook/GuestbookReaderOptions.vue')
  assert.match(source, /v-model:search-scope="searchScope"/)
  assert.match(options, /主留言、昵称与可见回复/)
  assert.match(options, /仅主留言昵称/)
  assert.match(options, /仅可见回复/)
})

test('TodosView renders untagged todo filter pill', () => {
  const source = readSrc('src/views/TodosView.vue')
  assert.match(source, /untaggedTodoCount/)
  assert.match(source, /无标签/)
  assert.match(source, /__untagged__/)
})

test('HubDataCards separates card navigation from order and pin controls', () => {
  const source = readSrc('src/components/HubDataCards.vue')
  const card = source.match(/<article\b[\s\S]*?<\/article>/)?.[0]
  assert.ok(card, 'each data card has a non-interactive article wrapper')
  const navigation = card.match(/<RouterLink\b[\s\S]*?<\/RouterLink>/)?.[0]
  assert.ok(navigation, 'the title is a real route link')
  assert.doesNotMatch(navigation, /<button\b|role="button"/)
  assert.equal([...card.matchAll(/<button\b/g)].length, 3, 'both order controls and the pin control remain separate')
  assert.match(card, /<\/RouterLink>\s*<div class="metric-top-right" role="group"/)
  assert.doesNotMatch(card, /@keydown\.(enter|space)|@click="router\.push/)
})

test('HubDataCards renders clickable attention notification pill', () => {
  const source = readSrc('src/components/HubDataCards.vue')
  assert.match(source, /<article[\s\S]*?class="glass hub-metric-card spotlight"/)
  assert.match(source, /<RouterLink[\s\S]*?class="metric-card-link"[\s\S]*?:to="card\.to"[\s\S]*?\/?>/)
  assert.match(source, /\.metric-card-link::after\s*\{[^}]*position:\s*absolute;[^}]*z-index:\s*1;/s)
  assert.match(source, /\.metric-top-right button\s*\{[^}]*z-index:\s*2;/s)
  assert.doesNotMatch(source, /class="glass hub-metric-card spotlight"[\s\S]*?role="button"/)
  assert.match(source, /通知：需关注/)
  assert.match(source, /quickFilterMode === 'attention' \? 'all' : 'attention'/)
  assert.doesNotMatch(source, /<button[\s\S]*?role="status"[\s\S]*?\n\s*通知：需关注/)
})
