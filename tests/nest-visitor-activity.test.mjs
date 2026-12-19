import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as activity from '../src/nest/visitor-activity.ts'
import * as album from '../src/nest/visitor-activity-album.ts'

const filename = new URL('../src/components/NestVisitorActivity.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor, errors } = parse(source, { filename: filename.pathname })
assert.deepEqual(errors, [])
const script = compileScript(descriptor, { id: 'visitor-activity-test' })
const compiled = ts.transpileModule(script.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

function setup(props, { hidden = false } = {}) {
  const module = { exports: {} }
  const mounted = []
  const cleanup = []
  const listeners = new Map()
  const document = {
    hidden,
    addEventListener(name, callback) { listeners.set(name, callback) },
    removeEventListener(name, callback) { if (listeners.get(name) === callback) listeners.delete(name) },
  }
  const imports = {
    vue: { ...vue, useId: () => 'activity-test', onMounted: callback => mounted.push(callback), onBeforeUnmount: callback => cleanup.push(callback) },
    '@/nest/visitor-activity': activity,
    '@/nest/visitor-activity-album': album,
  }
  const events = []
  vm.runInNewContext(compiled, {
    module, exports: module.exports, document,
    require(name) { assert.ok(name in imports, `Unexpected activity dependency: ${name}`); return imports[name] },
  })
  const state = module.exports.default.setup(props, { expose() {}, emit: (...args) => events.push(args) })
  mounted.forEach(callback => callback())
  return { state, events, cleanup, listeners, document }
}

function keyEvent(key) {
  return { key, prevented: false, stopped: false, preventDefault() { this.prevented = true }, stopPropagation() { this.stopped = true } }
}

test('activity model accepts only fixed categories, keeps immutable snapshots, and clears/disposes in memory', () => {
  const log = activity.createVisitorActivityLog()
  assert.equal(activity.VISITOR_ACTIVITY_CAPACITY, 12)
  assert.deepEqual(activity.VISITOR_ACTIVITY_DEFINITIONS.map(item => item.kind), ['explore', 'care', 'play', 'keepsake'])
  assert.equal(log.record('literal visitor text'), 'invalid')
  assert.equal(log.record({ kind: 'care' }), 'invalid')
  assert.equal(log.record('care'), 'added')
  assert.equal(log.entries[0].label, '陪麦麦')
  const snapshot = log.entries
  assert.ok(Object.isFrozen(snapshot))
  assert.ok(Object.isFrozen(snapshot[0]))
  assert.equal(log.record('care'), 'added', 'markers are events, not deduplicated text')
  assert.equal(snapshot.length, 1)
  log.clear()
  assert.equal(log.entries.length, 0)
  assert.equal(log.record('play'), 'added')
  log.reset()
  assert.equal(log.entries.length, 0)
  log.dispose()
  assert.equal(log.entries.length, 0)
  assert.equal(log.record('explore'), 'disposed')
  assert.equal(log.record('not-a-kind'), 'disposed')
})

test('replay keepsakes are fixed, board-isolated and idempotent inside the existing keepsake category', () => {
  const log = activity.createVisitorActivityLog()
  assert.equal(log.recordReplayKeepsake('unknown'), 'invalid')
  assert.equal(log.recordReplayKeepsake('porch'), 'added')
  assert.equal(log.recordReplayKeepsake('porch'), 'duplicate')
  assert.equal(log.recordReplayKeepsake('window'), 'added')
  assert.deepEqual(log.entries.map(entry => [entry.kind, entry.source, entry.replayBoardId]), [
    ['keepsake', 'yarn-push-replay', 'porch'], ['keepsake', 'yarn-push-replay', 'window'],
  ])
  const items = album.visitorActivityAlbumItems(log.entries)
  assert.deepEqual(items.map(item => [item.title, item.replayBoardId]), [['推箱回放章', 'porch'], ['推箱回放章', 'window']])
  assert.match(items[0].caption, /门廊归位/)
  assert.match(items[1].caption, /窗边转弯/)
  assert.equal(items[0].kind, 'keepsake')
})

test('activity model caps entries without moving or inventing values', () => {
  const log = activity.createVisitorActivityLog()
  for (let index = 0; index < activity.VISITOR_ACTIVITY_CAPACITY; index++) assert.equal(log.record(activity.VISITOR_ACTIVITY_KINDS[index % activity.VISITOR_ACTIVITY_KINDS.length]), 'added')
  assert.equal(log.entries.length, activity.VISITOR_ACTIVITY_CAPACITY)
  assert.equal(log.record('explore'), 'full')
  assert.deepEqual(log.entries.map(entry => entry.kind), Array.from({ length: 12 }, (_, index) => activity.VISITOR_ACTIVITY_KINDS[index % 4]))
})

test('component records fixed markers, never forwards text, and clears on explicit close', () => {
  const log = activity.createVisitorActivityLog()
  const props = vue.reactive({ log, visible: true })
  const mounted = setup(props)
  assert.equal(mounted.listeners.has('visibilitychange'), true)
  // The component has no text/menu record path; only the parent can forward a fixed completion.
  log.record('care')
  assert.deepEqual(log.entries.map(entry => entry.kind), ['care'])
  assert.equal(mounted.events.length, 0)
  mounted.state.clearAndClose()
  assert.equal(log.entries.length, 0)
  assert.equal(mounted.state.open.value, false)
  assert.deepEqual(mounted.events, [['close']])
})

test('component visibility callback clears and closes, and hidden/closed actions do nothing', () => {
  const log = activity.createVisitorActivityLog()
  const props = vue.reactive({ log, visible: true })
  const mounted = setup(props)
  log.record('explore')
  mounted.document.hidden = true
  mounted.listeners.get('visibilitychange')()
  assert.equal(log.entries.length, 0)
  assert.equal(mounted.state.open.value, false)
  assert.deepEqual(mounted.events, [['close']])
  mounted.state.clear()
  assert.equal(log.entries.length, 0)
  // The parent owns event forwarding; after visibility close it must not forward another event.
})

test('component visible watcher clears when parent hides it and reopens only when visible', async () => {
  const log = activity.createVisitorActivityLog()
  const props = vue.reactive({ log, visible: true })
  const mounted = setup(props)
  log.record('keepsake')
  props.visible = false
  await vue.nextTick()
  assert.equal(log.entries.length, 0)
  assert.equal(mounted.state.open.value, false)
  props.visible = true
  await vue.nextTick()
  assert.equal(mounted.state.open.value, true)
  log.record('explore')
  assert.equal(log.entries.length, 1)
})

test('Escape stops room controls, closes, and unmount disposes the visit log and listener', () => {
  const log = activity.createVisitorActivityLog()
  const props = vue.reactive({ log, visible: true })
  const mounted = setup(props)
  log.record('play')
  const event = keyEvent('Escape')
  mounted.state.keydown(event)
  assert.equal(event.stopped, true)
  assert.equal(event.prevented, true)
  assert.equal(mounted.state.open.value, false)
  assert.equal(log.entries.length, 0)
  mounted.cleanup.forEach(callback => callback())
  assert.equal(mounted.listeners.has('visibilitychange'), false)
  assert.equal(log.record('care'), 'disposed')
})

test('template is accessible and has no text-derived reaction, persistence, or network path', () => {
  const template = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'visitor-activity-test', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(template.errors, [])
  assert.match(descriptor.template.content, /场景或你明确确认的毛线推箱回放纪念固定类别/)
  assert.match(descriptor.template.content, /不收集文字，不触发猫咪反应/)
  assert.match(descriptor.template.content, /@keydown="keydown"/)
  assert.match(descriptor.styles[0].content, /min-height: 44px/)
  assert.doesNotMatch(source, /textarea|contenteditable|v-html|localStorage|sessionStorage|indexedDB|fetch\(|sendBeacon|react\(|VisitorMood|mood/)
})
