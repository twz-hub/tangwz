import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import ts from 'typescript'
import { collectClosure, measureClosure } from '../scripts/check-performance-budget.mjs'
import { privateManifestPath } from '../scripts/private-build-manifest.mjs'

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')
const readSync = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const home = readSync('src/views/HomeView.vue')
const manager = readSync('src/components/HomeManagementPanel.vue')
const timeline = readSync('src/components/HomeTimeline.vue')
const mediaTools = readSync('src/lib/home-media-tools.ts')

function staticImports(source) {
  return [...source.matchAll(/^\s*import\s+(?!\()(.+?)\s+from\s+['"]([^'"]+)['"]/gm)]
    .map(([, , specifier]) => specifier)
}

test('Home keeps the timeline and optional media family outside the cold static closure', () => {
  const descriptor = parse(home).descriptor
  const compiled = compileScript(descriptor, { id: 'home-stage10-budget' })
  const managerDescriptor = parse(manager).descriptor
  const managerCompiled = compileScript(managerDescriptor, { id: 'home-stage10-manager-budget' })
  assert.deepEqual(compileTemplate({ source: descriptor.template.content, filename: 'HomeView.vue', id: 'home-stage10-budget' }).errors, [])
  assert.equal(staticImports(compiled.content).includes('@/components/HomeTimeline.vue'), false)
  assert.equal(staticImports(compiled.content).includes('@/components/HomeManagementPanel.vue'), false)
  assert.doesNotMatch(compiled.content, /HomeTimeline|HomeOptionalTools|fetchPosts/)
  assert.match(managerCompiled.content, /import\('@\/components\/HomeTimeline\.vue'\)/)
  assert.match(manager, /v-if="timelineComponent"/)
  assert.match(manager, /@click="loadTimeline"/)
  assert.match(manager, /timelineStage === 'code-error'/)
  assert.match(manager, /@settled="settleTimeline"/)
  assert.match(timeline, /watch\(\(\) => props\.attempt/)
  assert.match(timeline, /credentials: 'omit'/)
  assert.match(timeline, /emit\('settled', true\)/)
  assert.match(timeline, /emit\('settled', false\)/)
  const optional = readSync('src/components/HomeOptionalTools.vue')
  const optionalCompiled = compileScript(parse(optional).descriptor, { id: 'home-stage10-optional' }).content
  assert.match(managerCompiled.content, /import\('@\/components\/HomeOptionalTools\.vue'\)/)
  assert.match(optionalCompiled, /import\('@\/lib\/home-media-tools'\)/)
  for (const tool of ['music', 'podcast', 'countdown']) assert.match(mediaTools, new RegExp(`export \\{ default as ${tool} \\}`))
  const entryImports = staticImports(compiled.content)
  assert.ok(entryImports.includes('@/components/DevicePanel.vue'))
  const managerEntry = staticImports(readSync('src/components/HomeManagementEntry.vue'))
  assert.ok(managerEntry.includes('@/components/ProfileScope.vue'))
  assert.ok(!managerEntry.includes('@/components/HomeManagementPanel.vue'), 'owner controls remain explicit-click dynamic loaded')
  assert.ok(entryImports.includes('@/components/HeroCard.vue'))
  assert.ok(entryImports.includes('@/components/TimePanel.vue'))
})

test('focused public timeline tests cover explicit loading, focus-safe completion, and retry', () => {
  const tests = readSync('tests/home-stage7-timeline.test.mjs')
  assert.match(tests, /explicit loading requests one bounded public page/)
  assert.match(tests, /settled', true/)
  assert.match(tests, /settled', false/)
  assert.match(tests, /profile changes and disposal abort active work/)
  assert.match(manager, /timelineTitle\.value\?\.focus\(\{ preventScroll: true \}\)/)
  assert.match(manager, /timelineButton\.value\?\.matches\(':focus'\)/)
})

test('fresh Home cold closure remains at or below 76,500 gzip JS bytes', {
  skip: process.env.HOME_STAGE10_BUILD !== '1' && 'Run explicitly against the coordinator integration build',
}, async () => {
  const manifest = JSON.parse(await readFile(privateManifestPath, 'utf8'))
  assert.equal(manifest['src/views/HomeView.vue']?.isDynamicEntry, true)
  const entry = Object.keys(manifest).find(key => manifest[key].isEntry)
  assert.ok(entry)
  const files = new Set([...collectClosure(manifest, entry), ...collectClosure(manifest, 'src/views/HomeView.vue')])
  assert.ok(![...files].some(file => /HomeManagementPanel-|HomeTimeline-|home-media-tools|Home(?:MusicStatus|PodcastPlayer|Countdown)-/.test(file)),
    'automatically loaded or eagerly downloaded Home code is not excluded from accounting')
  const managerKey = 'src/components/HomeManagementPanel.vue'
  assert.equal(manifest[managerKey]?.isDynamicEntry, true)
  assert.ok(manifest['src/views/AdminView.vue']?.dynamicImports?.includes(managerKey),
    'the existing authenticated admin route owns the explicit manager import')
  const measured = await measureClosure(manifest, 'src/views/HomeView.vue', file => readFile(resolve('site-dist', file)))
  // Include app/runtime assets as the browser needs them on first Home visit.
  const bytes = await Promise.all([...files].filter(file => file.endsWith('.js')).map(async file => {
    const { gzipSync } = await import('node:zlib')
    return gzipSync(await readFile(resolve('site-dist', file))).byteLength
  }))
  const coldJs = bytes.reduce((sum, value) => sum + value, 0)
  assert.ok(measured.js > 0)
  assert.ok(coldJs <= 76_500, `Home cold JS: ${coldJs} gzip bytes exceeds 76,500`)
})
