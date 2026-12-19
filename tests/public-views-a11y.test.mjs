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

test('HubView keeps the paired portal cards and accessible profile navigation', () => {
  const src = readView('HubView.vue')
  assert.match(src, /:aria-label="`\$\{profile\.name\} 的主页`"/)
  assert.match(src, /\.profile-card:focus-visible/)
  assert.match(src, /\.heart:focus-visible/)
  assert.doesNotMatch(src, /公开入口|\.quick-link\s*\{/)
  assert.doesNotMatch(src, /HubWidgetsBar|HubDataCards|HubCommandBar|在一起第|公开入口|快捷入口/)
})

test('AboutView exposes an explicit lazy disclosure with keyboard focus and 44px controls', () => {
  const src = readView('AboutView.vue')
  assert.match(src, /<details[^>]*class="site-guide-disclosure"/)
  assert.match(src, /@keydown="aboutGuidePanel\.onKeydown"/)
  assert.match(src, /aria-label="站内漫游"/)
  assert.match(src, /\.site-guide-summary\s*\{[^}]*min-height:44px/)
  assert.match(src, /\.site-guide-summary\s*,\.site-guide-panel\s*,\.site-guide-retry\):focus-visible/)
  assert.match(src, /\.site-guide-retry\{min-height:44px/)
  assert.match(src, /forced-colors:active[^]*outline-color:Highlight/)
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
