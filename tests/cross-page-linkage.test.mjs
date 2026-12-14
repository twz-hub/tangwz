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
  assert.match(src, /path:\s*'\/yearbook'/)
  assert.match(src, /path:\s*'\/guestbook'/)
  assert.match(src, /查看同地\/同日年鉴/)
  assert.match(src, /查看同地留言/)
})

test('YearbookView supports cross-page linkage query parsing, banner, highlight, and direct links', () => {
  const src = readView('YearbookView.vue')
  assert.match(src, /useRoute/)
  assert.match(src, /route\.query\.place/)
  assert.match(src, /route\.query\.date/)
  assert.match(src, /route\.query\.highlight/)
  assert.match(src, /跨页联动高亮/)
  assert.match(src, /aria-label="关闭跨页联动高亮提示"/)
  assert.match(src, /is-linkage-highlight/)
  assert.match(src, /isYearbookLinkageMatch/)
  assert.match(src, /path:\s*'\/travel'/)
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
  assert.match(src, /path:\s*'\/travel'/)
  assert.match(src, /path:\s*'\/yearbook'/)
  assert.match(src, /查看同日足迹/)
  assert.match(src, /查看同日年鉴/)
})
