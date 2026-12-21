import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

function readView(name) {
  return readFileSync(new URL(`../src/views/${name}`, import.meta.url), 'utf8')
}

test('NotFoundView exposes accessible navigation, focus-visible ring, 44px touch target, and mobile breakpoint', () => {
  const src = readView('NotFoundView.vue')
  assert.match(src, /aria-label="快捷导航"/)
  assert.match(src, /aria-label="返回上一页"/)
  assert.match(src, /min-height:\s*44px/)
  assert.match(src, /\.link:focus-visible/)
  assert.match(src, /@media\s*\(max-width:\s*480px\)/)
})

test('HubView is a minimal portal with accessible profile cards and couple-space heart', () => {
  const src = readView('HubView.vue')
  assert.match(src, /aria-label="情侣空间"/)
  assert.match(src, /\.profile-card:focus-visible/)
  assert.match(src, /\.heart:focus-visible/)
  assert.doesNotMatch(src, /HubCommandBar|HubDataCards|HubWidgetsBar|全站数据概览|自定义小组件|快捷直达/)
})

test('AboutView retains accessible profile navigation with 44px touch targets and focus-visible rings', () => {
  const src = readView('AboutView.vue')
  assert.match(src, /v-for="profile in profiles"/)
  assert.match(src, /:to="profile\.url"/)
  assert.match(src, /\.us-card\s*\{[^}]*min-height:\s*44px/)
  assert.match(src, /\.us-card:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--accent\)/)
  assert.doesNotMatch(src, /aria-label="站内漫游"|\.dir-item/)
})

test('GuestbookView announces loading, empty, and error states with status and alert roles', () => {
  const src = readView('GuestbookView.vue')
  assert.match(src, /role="status"[^>]*aria-label="留言加载中"/)
  assert.match(src, /role="alert"/)
})

test('CoupleView announces loading, empty, error, and filter group states accessibly', () => {
  const src = readView('CoupleView.vue')
  assert.match(src, /role="status"/)
  assert.match(src, /role="alert"/)
  assert.match(src, /role="group"[^>]*aria-label="动态筛选"/)
})
