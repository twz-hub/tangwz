import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildTravelShareText } from '../src/lib/couple-travel.ts'

test('buildTravelShareText formats trip summary for sharing', () => {
  const trip = {
    id: 1,
    title: '海边的一个周末',
    destination: '青岛',
    start_date: '2026-10-01',
    end_date: '2026-10-03',
    status: 'completed',
    itinerary: [
      { id: '1', date: '2026-10-01', content: '栈桥' },
      { id: '2', date: '2026-10-02', content: '八大关' },
    ],
    checklist: [
      { id: 'c1', content: '相机', done: true },
      { id: 'c2', content: '防晒霜', done: false },
    ],
    author: 'tangwz',
    journal_id: null,
    version: 1,
    created_at: 1,
    updated_at: 1,
  }
  const text = buildTravelShareText(trip, ['Tangwz', 'Lixq'])
  assert.match(text, /海边的一个周末 · 青岛/)
  assert.match(text, /Tangwz & Lixq/)
  assert.match(text, /2026-10-01 ~ 2026-10-03（已完成）/)
  assert.match(text, /行程 2 项 · 准备清单 1\/2/)
})

test('TravelView exposes travel share card modal and copy flow', () => {
  const travelVue = readFileSync(new URL('../src/views/TravelView.vue', import.meta.url), 'utf8')
  const travelCss = readFileSync(new URL('../src/views/TravelView.css', import.meta.url), 'utf8')
  assert.match(travelVue, /buildTravelShareText/)
  assert.match(travelVue, /shareCardOpen\s*=\s*ref\(false\)/)
  assert.match(travelVue, /function\s+copyShareCard\s*\(\)/)
  assert.match(travelVue, /class="travel-poster-modal travel-share-modal"/)
  assert.match(travelCss, /\.travel-share-modal\b/)
  assert.match(travelCss, /\.travel-share-card\b/)
  assert.match(travelVue, /<style scoped src="\.\/TravelView\.css"><\/style>/)
  assert.match(travelCss, /\.travel-page\s*\{/)
  assert.match(travelCss, /\.travel-index-item\s*\{[^}]*border-radius:\s*12px/s)
  assert.match(travelCss, /\.travel-photo-gallery button\s*\{[^}]*border-radius:\s*12px/s)
  assert.match(travelCss, /\.travel-photo-gallery img\s*\{[^}]*border-radius:\s*12px/s)
  assert.match(travelVue, /\.travel-linkage-banner\s*\{[^}]*border-radius:\s*12px/s)
  assert.match(travelVue, /\.travel-linkage-close\s*\{[^}]*background:\s*transparent;[^}]*color:\s*#431407;/s)
  assert.match(travelVue, /\.travel-linkage-banner button\s*\{[^}]*color:\s*#431407;/s)
  assert.match(travelVue, /\.travel-linkage-banner\s*\{[^}]*background:\s*#fffbeb;/s)
})

test('YearbookView and YearbookStyles support print edition action and @media print rules', () => {
  const yearbookVue = readFileSync(new URL('../src/views/YearbookView.vue', import.meta.url), 'utf8')
  const yearbookCss = readFileSync(new URL('../src/views/YearbookStyles.css', import.meta.url), 'utf8')
  assert.match(yearbookVue, /<style scoped src="\.\/YearbookStyles\.css"><\/style>/)
  assert.match(yearbookVue, /<style scoped src="\.\/YearbookPreview\.css"><\/style>/)
  assert.doesNotMatch(yearbookVue, /<YearbookPreviewStyles\b/)
  assert.match(yearbookVue, /function\s+printYearbook\s*\(\)/)
  assert.match(yearbookVue, /window\.print\(\)/)
  assert.match(yearbookVue, /@click="printYearbook"/)
  assert.match(yearbookVue, /打印年鉴/)
  assert.match(yearbookCss, /@media\s+print\b/)
  assert.match(yearbookCss, /\.yearbook-page\s*\{\s*background:\s*#fff\s*!important;/)
  assert.match(yearbookCss, /\.yearbook-page\s+\.page-nav,[\s\S]*?display:\s*none\s*!important;/)
})

test('GuestbookView shows search bar when messages exist and matches replies via repliesFor', () => {
  const guestbookVue = readFileSync(new URL('../src/views/GuestbookView.vue', import.meta.url), 'utf8')
  assert.match(guestbookVue, /v-if="!loading && messages\.length > 0"\s+class="wall-search"/)
  assert.doesNotMatch(guestbookVue, /GuestbookModerationPanel|wallTab[^\n]*'moderation'/)
  assert.match(guestbookVue, /placeholder="搜索留言、昵称或回复…"/)
  assert.match(guestbookVue, /filterGuestbookThreads\(visibleThreads\.value\.topLevel,[\s\S]*?repliesFor,/)
})

