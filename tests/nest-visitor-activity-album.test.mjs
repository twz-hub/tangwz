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
const script = compileScript(descriptor, { id: 'visitor-activity-album-test' })
const compiled = ts.transpileModule(script.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
class TrustedMouseEvent {
  constructor(type = 'click', isTrusted = true) { this.type = type; this.isTrusted = isTrusted; this.defaultPrevented = false }
}
const trusted = (type = 'click') => new TrustedMouseEvent(type, true)
const untrusted = (type = 'click') => new TrustedMouseEvent(type, false)

function createHost() {
  const mounted = [], cleanup = [], listeners = new Map(), emitted = []
  const document = {
    hidden: false,
    addEventListener(name, callback) { listeners.set(name, callback) },
    removeEventListener(name, callback) { if (listeners.get(name) === callback) listeners.delete(name) },
  }
  const imports = {
    vue: { ...vue, useId: () => 'album-test', onMounted: callback => mounted.push(callback), onBeforeUnmount: callback => cleanup.push(callback) },
    '@/nest/visitor-activity': activity,
    '@/nest/visitor-activity-album': album,
  }
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, document, MouseEvent: TrustedMouseEvent,
    require(name) { assert.ok(name in imports, `Unexpected visitor album dependency ${name}`); return imports[name] },
  })
  const component = module.exports.default
  return {
    setup(props) {
      const state = component.setup(props, { expose() {}, emit: (...args) => emitted.push(args) })
      mounted.forEach(callback => callback())
      const evaluate = value => value.value
      return { state, props, document, mounted, cleanup, listeners, emitted,
        get filter() { return state.filter.value }, get visibleItems() { return evaluate(state.visibleItems) },
        get summary() { return evaluate(state.summary) }, get selected() { return evaluate(state.selected) },
        get navigation() { return evaluate(state.navigation) }, get status() { return state.status.value },
        get open() { return state.open.value }, get selectedId() { return state.selectedId.value },
        get filterHandlers() { return evaluate(state.filterHandlers) }, get stickerHandlers() { return evaluate(state.stickerHandlers) },
        get movePrevious() { return evaluate(state.movePrevious) }, get moveNext() { return evaluate(state.moveNext) },
        get dismissHandler() { return evaluate(state.dismissHandler) },
      }
    },
  }
}
function entriesFor(log) {
  for (const kind of ['explore', 'care', 'play', 'keepsake', 'care', 'play']) assert.equal(log.record(kind), 'added')
  return log.entries
}

test('fixed sticker artwork covers exactly the existing four categories and is immutable', () => {
  assert.deepEqual(Object.keys(album.VISITOR_ACTIVITY_STICKER_ART), ['explore', 'care', 'play', 'keepsake'])
  assert.deepEqual(album.VISITOR_ACTIVITY_ALBUM_FILTERS.map(item => item.value), ['all', 'explore', 'care', 'play', 'keepsake'])
  for (const art of Object.values(album.VISITOR_ACTIVITY_STICKER_ART)) {
    assert.ok(art.title && art.caption)
    assert.match(art.path, /^[MmLlHhVvAaCcSsQqTtZz0-9 .,-]+$/)
    assert.match(art.mark, /^[MmLlHhVvAaCcSsQqTtZz0-9 .,-]+$/)
    assert.ok(Object.isFrozen(art))
  }
  assert.ok(Object.isFrozen(album.VISITOR_ACTIVITY_STICKER_ART))
  assert.ok(Object.isFrozen(album.VISITOR_ACTIVITY_ALBUM_FILTERS))
})

test('projection preserves canonical order and labels while binding fixed art by kind', () => {
  const log = activity.createVisitorActivityLog(), entries = entriesFor(log), items = album.visitorActivityAlbumItems(entries)
  assert.deepEqual(items.map(item => item.id), [1, 2, 3, 4, 5, 6])
  assert.deepEqual(items.map(item => item.kind), ['explore', 'care', 'play', 'keepsake', 'care', 'play'])
  assert.deepEqual(items.map(item => item.position), [1, 2, 3, 4, 5, 6])
  assert.deepEqual(items.map(item => item.label), ['逛逛小窝', '陪麦麦', '玩一会儿', '留住一刻', '陪麦麦', '玩一会儿'])
  assert.equal(items[1].title, album.VISITOR_ACTIVITY_STICKER_ART.care.title)
  assert.equal(items[1].caption, album.VISITOR_ACTIVITY_STICKER_ART.care.caption)
  assert.ok(Object.isFrozen(items) && items.every(Object.isFrozen))
  assert.equal(log.entries, entries)
})

test('filters derive counts, preserve empty views, and reject unknown filter values', () => {
  const log = activity.createVisitorActivityLog(); entriesFor(log)
  const summary = album.visitorActivityAlbumSummary(log.entries, 'care')
  assert.deepEqual({ total: summary.total, visible: summary.visible, filter: summary.filter }, { total: 6, visible: 2, filter: 'care' })
  assert.deepEqual({ ...summary.counts }, { explore: 1, care: 2, play: 2, keepsake: 1 })
  assert.deepEqual({ ...summary.filteredCounts }, { explore: 0, care: 2, play: 0, keepsake: 0 })
  assert.deepEqual(album.visitorActivityAlbumItems(log.entries, 'keepsake').map(item => item.id), [4])
  assert.equal(album.visitorActivityAlbumItems([], 'all').length, 0)
  assert.equal(album.visitorActivityAlbumSummary([], 'explore').visible, 0)
  assert.deepEqual({ ...album.visitorActivityAlbumCounts([]) }, { explore: 0, care: 0, play: 0, keepsake: 0 })
  assert.equal(album.isVisitorActivityAlbumFilter('invalid'), false)
  assert.equal(album.visitorActivityAlbumSummary(log.entries, 'invalid').filter, 'all')
})

test('projection rejects malformed, duplicate and unknown entries and respects capacity', () => {
  const malformed = [{ id: 1, kind: 'care', label: 'forged' }, { id: 1, kind: 'play', label: 'duplicate' },
    { id: 2, kind: 'unknown', label: 'unknown' }, { id: 0, kind: 'care', label: 'invalid' }, { id: 3.2, kind: 'play' }, null]
  const projected = album.visitorActivityAlbumItems(malformed)
  assert.equal(projected.length, 1); assert.equal(projected[0].label, '陪麦麦')
  const log = activity.createVisitorActivityLog()
  for (let i = 0; i < activity.VISITOR_ACTIVITY_CAPACITY; i++) log.record(activity.VISITOR_ACTIVITY_KINDS[i % 4])
  assert.equal(album.visitorActivityAlbumItems([...log.entries, { id: 13, kind: 'care' }]).length, 12)
})

test('navigation is bounded to the visible filtered sticker sequence', () => {
  const log = activity.createVisitorActivityLog(); entriesFor(log)
  const all = album.visitorActivityAlbumItems(log.entries)
  assert.equal(album.visitorActivityAlbumSelection(all, 3).id, 3)
  assert.equal(album.visitorActivityAlbumSelection(all, 999), null)
  assert.deepEqual({ ...album.visitorActivityAlbumNavigation(all, 1) }, { index: 0, count: 6, canPrevious: false, canNext: true, previousId: null, nextId: 2 })
  assert.equal(album.visitorActivityAlbumMove(all, 1, -1), null)
  assert.equal(album.visitorActivityAlbumMove(all, 1, 1), 2)
  assert.equal(album.visitorActivityAlbumMove(all, 6, 1), null)
  assert.equal(album.visitorActivityAlbumMove(all, 3, 0), 3)
  const care = album.visitorActivityAlbumItems(log.entries, 'care')
  assert.deepEqual(care.map(item => item.id), [2, 5])
  assert.equal(album.visitorActivityAlbumSelection(care, 3), null)
  assert.equal(album.visitorActivityAlbumMove(care, 2, 1), 5)
})

test('live status reports only fixed category counts and browsing is not progress', () => {
  const log = activity.createVisitorActivityLog(); entriesFor(log)
  const text = album.visitorActivityAlbumStatus(album.visitorActivityAlbumSummary(log.entries, 'play'))
  assert.match(text, /本次访问已记录 6 \/ 12 张/)
  assert.match(text, /玩一会儿显示 2 张/)
  assert.match(text, /浏览贴纸不会新增记录/)
})

test('compiled template has labeled controls, 44px touch targets and no text or persistence path', () => {
  const template = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'visitor-album-test', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(template.errors, [])
  assert.match(descriptor.template.content, /aria-label="按贴纸类别筛选"/)
  assert.match(descriptor.template.content, /:aria-pressed="filter === option\.value"/)
  assert.match(descriptor.template.content, /role="region"/)
  assert.match(descriptor.template.content, /role="status" aria-live="polite"/)
  assert.match(descriptor.template.content, /viewBox="0 0 24 24" aria-hidden="true"/)
  assert.match(descriptor.styles[0].content, /min-height: 44px/)
  assert.match(descriptor.styles[0].content, /forced-colors: active/)
  assert.match(source, /浏览贴纸册不会记账/)
  assert.doesNotMatch(source, /textarea|contenteditable|v-html|localStorage|sessionStorage|indexedDB|fetch\(|sendBeacon|react\(|VisitorMood|mood/)
})

test('category filter requires trusted current clicks and stale handlers expire', () => {
  const log = activity.createVisitorActivityLog(); entriesFor(log)
  const host = createHost().setup({ log, visible: true }), stale = host.filterHandlers.care
  stale(untrusted()); assert.equal(host.filter, 'all')
  stale(trusted('keydown')); assert.equal(host.filter, 'all')
  stale(trusted()); assert.equal(host.filter, 'care')
  assert.equal(host.selectedId, null); assert.equal(host.visibleItems.length, 2)
  const old = host.filterHandlers.play
  host.filterHandlers.all(trusted()); old(trusted())
  assert.equal(host.filter, 'all')
})

test('selection and navigation reject untrusted input, stay in projection and do not mutate log', () => {
  const log = activity.createVisitorActivityLog(), entries = entriesFor(log), host = createHost().setup({ log, visible: true })
  host.stickerHandlers[2](untrusted()); assert.equal(host.selectedId, null)
  host.stickerHandlers[2](trusted()); assert.equal(host.selectedId, 2)
  host.movePrevious(trusted()); assert.equal(host.selectedId, 1)
  host.movePrevious(trusted()); assert.equal(host.selectedId, 1)
  host.moveNext(untrusted()); assert.equal(host.selectedId, 1)
  host.moveNext(trusted()); assert.equal(host.selectedId, 2)
  host.moveNext(trusted()); assert.equal(host.selectedId, 3)
  assert.equal(log.entries, entries); assert.equal(host.emitted.length, 0)
  host.filterHandlers.care(trusted())
  assert.equal(host.selectedId, null); assert.equal(host.filter, 'care'); assert.equal(host.visibleItems.length, 2)
  assert.equal(log.entries, entries)
})

test('detail dismissal is read-only; explicit clear and close clear records', () => {
  const log = activity.createVisitorActivityLog(), host = createHost().setup({ log, visible: true })
  entriesFor(log); host.stickerHandlers[1](trusted()); host.dismissHandler(trusted())
  assert.equal(host.selectedId, null); assert.equal(log.entries.length, 6); assert.equal(host.emitted.length, 0)
  host.state.clear(trusted()); assert.equal(log.entries.length, 0); assert.equal(host.status, '本次访问的贴纸已清空。')
  entriesFor(log); host.state.clearAndClose(trusted())
  assert.equal(log.entries.length, 0); assert.equal(host.open, false); assert.deepEqual(host.emitted, [['close']])
})

test('log replacement resets projection and detached controls cannot mutate it', () => {
  const first = activity.createVisitorActivityLog(); entriesFor(first)
  const props = vue.reactive({ log: first, visible: true }), host = createHost().setup(props)
  const stale = host.filterHandlers.care; stale(trusted()); assert.equal(host.filter, 'care')
  const second = activity.createVisitorActivityLog(); second.record('care'); props.log = second
  assert.equal(host.filter, 'all'); assert.equal(host.selectedId, null)
  stale(trusted()); assert.equal(host.filter, 'all')
  first.record('explore'); assert.equal(host.visibleItems.length, 1)
})

test('parent collapse and component disposal clear local records and remove listeners', async () => {
  const log = activity.createVisitorActivityLog(); entriesFor(log)
  const props = vue.reactive({ log, visible: true }), host = createHost().setup(props)
  const stale = host.filterHandlers.care
  props.visible = false
  assert.equal(log.entries.length, 0); assert.equal(host.open, false); assert.equal(host.selectedId, null)
  stale(trusted()); assert.equal(host.filter, 'all')
  props.visible = true; await vue.nextTick(); assert.equal(host.open, true)
  log.record('play'); assert.equal(log.entries.length, 1)
  host.cleanup.forEach(callback => callback())
  assert.equal(host.listeners.has('visibilitychange'), false)
  assert.equal(log.record('care'), 'disposed'); assert.equal(host.selectedId, null)
})

test('Escape closes and detached controls cannot act after close', () => {
  const log = activity.createVisitorActivityLog(); entriesFor(log)
  const host = createHost().setup({ log, visible: true }), stale = host.filterHandlers.care
  const event = { key: 'Escape', isComposing: false, keyCode: 0, stopPropagation() {}, preventDefault() { this.prevented = true } }
  host.state.keydown(event)
  assert.equal(event.prevented, true); assert.equal(host.open, false); assert.equal(log.entries.length, 0)
  stale(trusted()); assert.equal(host.filter, 'all'); assert.deepEqual(host.emitted, [['close']])
})
