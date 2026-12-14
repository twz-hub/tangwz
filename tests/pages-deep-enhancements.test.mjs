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

test('HubCommandBar renders quick command mode toggle button', () => {
  const src = readSrc('src/components/HubCommandBar.vue')
  assert.match(src, /切换快捷指令模式/)
  assert.match(src, /&gt; 指令/)
})
