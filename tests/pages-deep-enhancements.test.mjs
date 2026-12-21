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
  assert.match(src, /activeReactionFilter/)
  assert.match(src, /toggleReactionFilter\(item\.emoji\)/)
  assert.match(src, /清除表情筛选/)
})

test('TodosCollabPanel renders smoothness ratio and reset filter button', () => {
  const src = readSrc('src/components/todos/TodosCollabPanel.vue')
  assert.match(src, /顺畅度/)
  assert.match(src, /handoffFilter !== 'all'/)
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
  assert.match(source, /searchScope/)
  assert.match(source, /搜：全部/)
  assert.match(source, /搜：仅昵称/)
  assert.match(source, /搜：仅回复/)
})

test('TodosView renders untagged todo filter pill', () => {
  const source = readSrc('src/views/TodosView.vue')
  assert.match(source, /untaggedTodoCount/)
  assert.match(source, /无标签/)
  assert.match(source, /__untagged__/)
})

