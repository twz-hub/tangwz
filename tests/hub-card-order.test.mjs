import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  HUB_DEFAULT_CARD_ORDER,
  moveHubCardInOrder,
  resetHubCardOrder,
} from '../src/lib/hubDataCards.ts'

const ORDER_STORAGE_KEY = 'tangwz:hub-card-order'

test('HubDataCards.vue wires up/down, drag-and-drop, and reset controls', () => {
  const src = readFileSync('src/components/HubDataCards.vue', 'utf8')
  assert.match(src, /tangwz:hub-card-order/)
  assert.match(src, /上移/)
  assert.match(src, /下移/)
  assert.match(src, /恢复默认顺序/)
  assert.match(src, /draggable="true"/)
  assert.match(src, /@dragstart="onCardDragStart/)
  assert.match(src, /@drop\.prevent="onCardDrop/)
})

test('card reordering, persistence, and reset to default order', () => {
  const store = new Map()
  const initial = [...HUB_DEFAULT_CARD_ORDER]
  const moved = moveHubCardInOrder(initial, initial[1], 'left')
  assert.equal(moved[0], initial[1])
  assert.equal(moved[1], initial[0])

  store.set(ORDER_STORAGE_KEY, JSON.stringify(moved))
  const loaded = JSON.parse(store.get(ORDER_STORAGE_KEY))
  assert.deepEqual(loaded, moved)

  const reset = resetHubCardOrder()
  store.set(ORDER_STORAGE_KEY, JSON.stringify(reset))
  assert.deepEqual(JSON.parse(store.get(ORDER_STORAGE_KEY)), initial)
})
