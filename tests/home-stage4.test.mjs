import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parse } from '@vue/compiler-sfc'

const home = readFileSync(new URL('../src/views/HomeView.vue', import.meta.url), 'utf8')
const router = readFileSync(new URL('../src/router/index.ts', import.meta.url), 'utf8')
const { descriptor, errors } = parse(home)
assert.deepEqual(errors, [])
const template = descriptor.template.content
const css = descriptor.styles.map(style => style.content).join('\n')
const cards = [...template.matchAll(/<RouterLink class="journey-link spotlight" to="(\/trips|\/memories)">([\s\S]*?)<\/RouterLink>/g)]

test('homepage provides navigable travel and memories entry cards without fetching private content', () => {
  assert.deepEqual(cards.map(([, path]) => path), ['/trips', '/memories'])
  assert.deepEqual(cards.map(([, , body]) => body.match(/<strong>(.*?)<\/strong>/)?.[1]), ['一起出发', '年度回忆册'])
  assert.match(router, /path:\s*'\/trips'.*name:\s*'trips'/)
  assert.match(router, /path:\s*'\/memories'.*name:\s*'memories'/)
  assert.doesNotMatch(descriptor.scriptSetup.content, /fetch(?:Trips|Travel|Yearbook|Memories)|api\/couple\/(?:trips|places)/i)
  assert.match(descriptor.scriptSetup.content, /fetchPosts\(3, 0, controller\.signal\)/)
})

test('private entry cards stay hidden in minimal mode and links are keyboard focusable', () => {
  assert.match(template, /<section v-show="!minimal"[^>]*class="home-journeys\b/)
  assert.match(css, /\.journey-link:focus-visible\s*\{[^}]*outline:\s*2px solid/)
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/)
  assert.match(css, /\.journey-link\s*\{[^}]*min-height:\s*76px/)
})

test('travel and memories cards do not imply public previews or unlocked private records', () => {
  assert.equal(cards.length, 2)
  assert.deepEqual(cards.map(([, , body]) => body.match(/<small>(.*?)<\/small>/)?.[1]), [
    '旅行计划与沿途足迹', '挑选片段，留住这一年',
  ])
  assert.ok(cards.every(([, , body]) => !/<img\b/.test(body)))
  assert.ok(cards.every(([, , body]) => /进入后解锁/.test(body)))
})
