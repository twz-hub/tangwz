import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parse } from '@vue/compiler-sfc'

const home = readFileSync(new URL('../src/views/HomeView.vue', import.meta.url), 'utf8')
const hub = readFileSync(new URL('../src/components/HubCommandBar.vue', import.meta.url), 'utf8')
const router = readFileSync(new URL('../src/router/index.ts', import.meta.url), 'utf8')
const { descriptor, errors } = parse(home)
assert.deepEqual(errors, [])

test('visitor home omits travel and yearbook cards while Hub and their routes remain available', () => {
  assert.doesNotMatch(descriptor.template.content, /journey-link|home-journeys|一起出发|年度回忆册/)
  assert.match(hub, /to: '\/trips'/)
  assert.match(hub, /to: '\/memories'/)
  assert.match(router, /path:\s*'\/trips'.*name:\s*'trips'/)
  assert.match(router, /path:\s*'\/memories'.*name:\s*'memories'/)
  assert.doesNotMatch(descriptor.scriptSetup.content, /fetch(?:Posts|Trips|Travel|Yearbook|Memories)|api\/couple\/(?:moments|trips|places)/i)
})

test('travel and memories remain outside the visitor page and owner panel', () => {
  const panel = readFileSync(new URL('../src/components/HomeManagementPanel.vue', import.meta.url), 'utf8')
  assert.doesNotMatch(panel, /journey-link|home-journeys|\/trips|\/memories/)
  assert.match(descriptor.template.content, /<PageFooter/)
})
