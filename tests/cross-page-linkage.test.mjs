import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const readView = (name) => readFileSync(resolve(root, 'src/views', name), 'utf8')

test('TravelView supports cross-page linkage query parsing, banner, highlight, and direct links', () => {
  const src = readView('TravelView.vue')
  assert.match(src, /route\.query\.place/)
  assert.match(src, /route\.query\.date/)
  assert.match(src, /route\.query\.highlight/)
  assert.match(src, /跨页联动高亮/)
  assert.match(src, /aria-label="关闭跨页联动高亮提示"/)
  assert.match(src, /is-linkage-highlight/)
  assert.match(src, /isPlaceLinkageMatch/)
  assert.match(src, /path:\s*'\/memories'/)
  assert.match(src, /path:\s*'\/guestbook'/)
  assert.match(src, /查看同地\/同日年鉴/)
  assert.match(src, /查看同地留言/)
})

test('YearbookView supports cross-page linkage query parsing, one status banner, highlight, and direct links', () => {
  const src = readView('YearbookView.vue')
  assert.match(src, /useRoute/)
  assert.match(src, /route\.query\.place/)
  assert.match(src, /route\.query\.date/)
  assert.match(src, /route\.query\.highlight/)
  assert.equal(src.match(/class="yb-linkage-banner"/g)?.length, 1)
  assert.equal(src.match(/跨页联动高亮：\{\{ linkageSummary \}\}/g)?.length, 1)
  assert.match(src, /class="yb-linkage-banner" role="status" aria-live="polite"/)
  assert.match(src, /v-if="hasLinkageQuery && !linkageDismissed" class="yb-linkage-banner"/)
  assert.match(src, /aria-label="关闭跨页联动高亮提示"/)
  assert.match(src, /is-linkage-highlight/)
  assert.match(src, /isYearbookLinkageMatch/)
  assert.match(src, /path:\s*'\/trips'/)
  assert.match(src, /path:\s*'\/guestbook'/)
  assert.match(src, /查看同地足迹/)
  assert.match(src, /查看同日留言/)
})

test('GuestbookView supports cross-page linkage query parsing, banner, highlight, and direct links', () => {
  const src = readView('GuestbookView.vue')
  assert.match(src, /useRoute/)
  assert.match(src, /route\.query\.place/)
  assert.match(src, /route\.query\.date/)
  assert.match(src, /route\.query\.highlight/)
  assert.match(src, /跨页联动高亮/)
  assert.match(src, /aria-label="关闭跨页联动高亮提示"/)
  assert.match(src, /is-linkage-highlight/)
  assert.match(src, /isGuestbookLinkageMatch/)
  assert.match(src, /path:\s*'\/trips'/)
  assert.match(src, /path:\s*'\/memories'/)
  assert.match(src, /查看同日足迹/)
  assert.match(src, /查看同日年鉴/)
  assert.match(src, /return hasLinkageQuery\.value && matchesGuestbookLinkage\(message/)
  assert.equal(src.match(/date:\s*formatGuestbookDateKey\(message\.created_at\)/g)?.length, 4)
  assert.doesNotMatch(src, /String\(message\.created_at\s*\|\|\s*''\)\.slice\(0,\s*10\)/)
})

test('all travel and yearbook handoffs use registered public route paths', () => {
  const routeSource = readFileSync(resolve(root, 'src/router/index.ts'), 'utf8')
  assert.match(routeSource, /path:\s*'\/trips'/)
  assert.match(routeSource, /path:\s*'\/memories'/)
  const travel = readView('TravelView.vue')
  const yearbook = readView('YearbookView.vue')
  const guestbook = readView('GuestbookView.vue')
  assert.match(travel, /path:\s*'\/memories'/)
  assert.match(yearbook, /path:\s*'\/trips'/)
  assert.match(guestbook, /path:\s*'\/trips'/)
  assert.match(guestbook, /path:\s*'\/memories'/)
  for (const source of [travel, yearbook, guestbook]) {
    assert.doesNotMatch(source, /path:\s*'\/(?:travel|yearbook)'/)
  }
})
