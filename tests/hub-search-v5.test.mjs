import test from 'node:test'
import assert from 'node:assert/strict'

import {
  HUB_KEYBOARD_HINTS,
  describeHubSearchQuery,
  formatHubSearchMatchReason,
} from '../src/lib/hubSearch.ts'

test('describeHubSearchQuery parses scoped prefixes, tags, category, and exclusions', () => {
  const res = describeHubSearchQuery('#旅行 cat:life -草稿 杭州')
  assert.equal(res.hasFilters, true)
  assert.equal(res.cleanQuery, '杭州')
  assert.deepEqual(
    res.chips.map((c) => c.key),
    ['tag', 'category', 'exclude'],
  )
  assert.equal(res.chips[0].token, '#旅行')
  assert.equal(res.chips[1].token, 'cat:life')
  assert.equal(res.chips[2].token, '-草稿')
})

test('describeHubSearchQuery returns empty chips for plain query', () => {
  const res = describeHubSearchQuery('情侣空间')
  assert.equal(res.hasFilters, false)
  assert.deepEqual(res.chips, [])
  assert.equal(res.cleanQuery, '情侣空间')
})

test('formatHubSearchMatchReason maps matchedField and high score fallback', () => {
  assert.equal(formatHubSearchMatchReason({ matchedField: 'title' }), '标题命中')
  assert.equal(formatHubSearchMatchReason({ matchedField: 'pinyin' }), '拼音首字母')
  assert.equal(formatHubSearchMatchReason({ matchedField: 'tag' }), '标签命中')
  assert.equal(formatHubSearchMatchReason({ score: 120 }), '精确匹配')
  assert.equal(formatHubSearchMatchReason({ score: 20 }), null)
})

test('HUB_KEYBOARD_HINTS exposes compact keyboard shortcut hints', () => {
  assert.ok(Array.isArray(HUB_KEYBOARD_HINTS))
  assert.ok(HUB_KEYBOARD_HINTS.length >= 3)
  assert.ok(HUB_KEYBOARD_HINTS.every((h) => h.keys && h.label))
})
