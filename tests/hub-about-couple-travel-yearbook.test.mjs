import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8')

test('HubView displays live relationship milestone pill', () => {
  const src = read('src/views/HubView.vue')
  assert.match(src, /daysTogether/)
  assert.match(src, /class="hub-milestone"/)
})

test('AboutView retains technical architecture without a separate design-principles section', () => {
  const src = read('src/views/AboutView.vue')
  assert.match(src, /class="card-title">技术架构与约定<\/h2>/)
  assert.match(src, /v-for="item in stack"/)
  assert.match(src, /Cloudflare Pages/)
  assert.match(src, /Cloudflare Worker 配 D1 数据库/)
  assert.doesNotMatch(src, /设计原则|principles-grid|const principles\b/)
})

test('CoupleView supports author filtering alongside photo filter', () => {
  const src = read('src/views/CoupleView.vue')
  assert.match(src, /authorFilter/)
  assert.match(src, /moment\.author\.toLowerCase\(\) !== authorFilter\.value/)
})

test('TravelRouteAtlas supports zoom, step navigation, and keyboard arrows', () => {
  const src = read('src/components/TravelRouteAtlas.vue')
  assert.match(src, /class="atlas-zoom"/)
  assert.match(src, /function stepNode/)
  assert.match(src, /function onNodeKeydown/)
  assert.match(src, /ArrowRight/)
})

test('YearbookView includes month timeline navigation', () => {
  const src = read('src/views/YearbookView.vue')
  assert.match(src, /monthTimeline/)
  assert.match(src, /monthFilter/)
  assert.match(src, /aria-label="月份时间线"/)
})
