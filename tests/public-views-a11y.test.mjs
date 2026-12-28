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

test('shared empty states announce the loaded empty result', () => {
  const src = readFileSync(new URL('../src/components/EmptyState.vue', import.meta.url), 'utf8')
  const root = src.match(/<div\b[^>]*class="empty-state"[^>]*>/)?.[0] ?? ''
  assert.match(root, /role="status"/)
  assert.match(root, /aria-live="polite"/)
})

test('GuestbookView announces loading, empty results and failed refreshes with a retry action', () => {
  const src = readView('GuestbookView.vue')
  assert.match(src, /v-if="loading"[^>]*role="status"[^>]*aria-label="留言加载中"/)
  assert.match(src, /<EmptyState\s+v-if="!loading && !loadFailed && [^"]+"[^>]*text="[^"]+"/)
  const failure = src.match(/<div v-if="!loading && loadFailed"[^>]*role="alert"[^>]*>([\s\S]*?)<\/div>/)
  assert.ok(failure, 'missing guestbook refresh alert')
  assert.match(failure[1], /<button\b[^>]*@click="loadMessages"[^>]*>重试<\/button>/)
})

test('CoupleView announces empty, loading and retry states alongside named filter controls', () => {
  const src = readView('CoupleView.vue')
  const failure = src.match(/<p v-if="loadFailed"[^>]*role="alert"[^>]*>([\s\S]*?)<\/p>/)
  assert.ok(failure, 'missing moments load alert')
  assert.match(failure[1], /<button\b[^>]*@click="loadMoments"[^>]*>重试<\/button>/)
  assert.match(src, /v-else-if="momentsLoading"[^>]*role="status"/)
  assert.match(src, /<EmptyState\s+v-else-if="moments\.length === 0"[^>]*text="[^"]+"/)
  assert.match(src, /role="group"[^>]*aria-label="动态筛选"/)
})
