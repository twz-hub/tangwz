import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as exporter from '../src/lib/todo-export.ts'

const {
  buildTodoExport, projectTodoExportRows, todoExportBytes, todoExportLocalDueAt,
  todoExportFilename, TODO_EXPORT_MAX_RECORDS, TODO_EXPORT_MAX_SOURCE, TODO_EXPORT_MAX_BYTES,
} = exporter
const options = { includeCreatedDate: false, includeLocalSchedule: false }
const todos = [
  { id: 1, content: '一起去看海 🌊', author: 'tangwz', done: false, created_at: new Date(2026, 11, 17, 12).getTime() },
  { id: 2, content: 'Their finished plan', author: 'lixq', done: true, created_at: 1 },
  { id: 3, content: 'Do not export this', author: 'tangwz', done: false, created_at: 1 },
]
const same = (value) => JSON.parse(JSON.stringify(value))

test('export selects exactly current readable records in display order, never batch-write ownership', () => {
  const rows = projectTodoExportRows(todos, [2, 1], options)
  assert.deepEqual(rows, todos.slice(0, 2).map(({ content, author, done }) => ({ content, author, done })))
  const result = JSON.parse(buildTodoExport(todos, [2], 'json', options).text)
  assert.deepEqual(result, { format: 'tangwz-todos-selection', version: 1, records: [{ content: todos[1].content, author: 'lixq', done: true }] })
})

test('projection omits IDs, credentials, local metadata, comments, recurrence and arbitrary properties', () => {
  const input = [{ ...todos[0], token: 'secret', note: 'hidden', tags: ['private'], comments: ['private'], assignee: 'shared' }]
  const result = buildTodoExport(input, [1], 'json', options, { 1: { dueAt: '2026-12-17', note: 'private', repeat: 'daily', priority: 'high' } })
  assert.deepEqual(Object.keys(JSON.parse(result.text).records[0]), ['content', 'author', 'done'])
  assert.doesNotMatch(result.text, /secret|private|hidden|repeat|assignee|dueAt|created_at|"id"/)
})

test('empty, duplicate, stale and invalid selection fail closed rather than widening to all', () => {
  for (const ids of [[], [99], [1, 1], [1, 99], [0], [-1], [1.5], ['1'], [NaN]]) {
    assert.throws(() => buildTodoExport(todos, ids, 'json', options))
  }
  for (const source of [[...todos, todos[0]], [{ ...todos[0], id: 0 }], [null]]) {
    assert.throws(() => projectTodoExportRows(source, [1], options))
  }
})

test('source and selected-record hard limits reject rather than silently truncate', () => {
  const many = Array.from({ length: TODO_EXPORT_MAX_SOURCE }, (_, i) => ({ ...todos[0], id: i + 1 }))
  const ids = many.slice(0, TODO_EXPORT_MAX_RECORDS).map(item => item.id)
  assert.equal(projectTodoExportRows(many, ids, options).length, TODO_EXPORT_MAX_RECORDS)
  assert.throws(() => projectTodoExportRows([...many, { ...todos[0], id: 9999 }], [1], options))
  assert.throws(() => projectTodoExportRows(many, [...ids, 501], options))
})

test('invalid selected fields and unsupported settings never produce a partial export', () => {
  for (const patch of [{ content: 3 }, { content: 'a'.repeat(1001) }, { done: 1 }, { author: 'admin' }]) {
    assert.throws(() => buildTodoExport([{ ...todos[0], ...patch }], [1], 'json', options))
  }
  assert.equal(projectTodoExportRows([{ ...todos[0], content: '🌊'.repeat(1000) }], [1], options)[0].content.length, 2000)
  assert.throws(() => buildTodoExport(todos, [1], 'html', options))
  assert.throws(() => buildTodoExport(todos, [1], 'json', { ...options, includeCreatedDate: 1 }))
  for (const limit of [0, -1, 1.5, NaN, Infinity, TODO_EXPORT_MAX_BYTES + 1]) {
    assert.throws(() => buildTodoExport(todos, [1], 'json', options, {}, limit))
  }
})

test('optional dates are explicit local-only fields, absent by default and null when unavailable', () => {
  const result = buildTodoExport(todos, [1, 2], 'json', { includeCreatedDate: true, includeLocalSchedule: true }, {
    1: { dueAt: '2026-12-18T18:30', priority: 'high', note: 'omitted' },
    2: { dueAt: '2026-02-30', priority: 'unknown' },
  })
  const [first, second] = JSON.parse(result.text).records
  assert.equal(first.createdDate, '2026-12-17')
  assert.equal(first.localDueAt, '2026-12-18T18:30')
  assert.equal(first.localPriority, 'high')
  assert.equal(second.localDueAt, null)
  assert.equal(second.localPriority, 'normal')
  assert.equal(result.summary.unavailableDates, 1)
  const invalidDate = projectTodoExportRows([{ ...todos[0], created_at: NaN }], [1], { includeCreatedDate: true, includeLocalSchedule: false })
  assert.equal(invalidDate[0].createdDate, null)
})

test('local reminder validation rejects rollover, injection and timezone ambiguity', () => {
  for (const value of ['2024-02-29', '2026-12-17', '2026-12-17T00:00', '2026-12-17T23:59:59']) assert.equal(todoExportLocalDueAt(value), value)
  for (const value of ['2026-02-29', '2026-04-31', '2026-00-01', '2026-12-00', '0099-01-01',
    '2026-12-17T24:00', '2026-12-17T23:60', '2026-12-17T23:59:60', '2026-12-17T12:00Z',
    '2026-12-17T12:00+08:00', '2026-12-17\nBEGIN:VEVENT', ' 2026-12-17', null, 1]) {
    assert.equal(todoExportLocalDueAt(value), null, String(value))
  }
})

function csvRows(text) {
  const rows = [], row = []
  let value = '', quoted = false
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { value += '"'; i++ }
      else quoted = !quoted
    } else if (!quoted && c === ',') { row.push(value); value = '' }
    else if (!quoted && c === '\r' && text[i + 1] === '\n') {
      row.push(value); rows.push([...row]); row.length = 0; value = ''; i++
    } else value += c
  }
  return rows
}

test('CSV preserves commas, quotes and multiline text with BOM and CRLF', () => {
  const content = '中文,"quoted"\r\nnext\nline 🌊'
  const result = buildTodoExport([{ ...todos[0], content }], [1], 'csv', options)
  assert.equal(result.text.charCodeAt(0), 0xfeff)
  assert.ok(result.text.endsWith('\r\n'))
  assert.deepEqual(csvRows(result.text), [['正文', '创建者', '完成状态'], [content, 'tangwz', '待完成']])
})

test('CSV neutralizes spreadsheet prefixes after whitespace and invisible formatting', () => {
  for (const content of ['=1+1', '+cmd', '-2', '@SUM(1)', '\t=1', '؜=1', '⁠+1', '\u0000-1', '﻿@A1']) {
    assert.equal(csvRows(buildTodoExport([{ ...todos[0], content }], [1], 'csv', options).text)[1][0], `'${content}`)
  }
  assert.equal(csvRows(buildTodoExport(todos, [1], 'csv', options).text)[1][0], todos[0].content)
})

test('JSON and CSV enforce exact UTF-8 byte bounds, including Unicode and lone surrogates', async () => {
  for (const format of ['json', 'csv']) {
    const result = buildTodoExport([{ ...todos[0], content: '中🌊\ud800"\n' }], [1], format, options)
    const bytes = Buffer.byteLength(result.text)
    assert.equal(result.summary.fileBytes, bytes)
    assert.equal(todoExportBytes(result.text), bytes)
    assert.equal(new Blob([result.text]).size, bytes)
    assert.equal(buildTodoExport([{ ...todos[0], content: '中🌊\ud800"\n' }], [1], format, options, {}, bytes).summary.fileBytes, bytes)
    assert.throws(() => buildTodoExport([{ ...todos[0], content: '中🌊\ud800"\n' }], [1], format, options, {}, bytes - 1))
  }
})

test('fixed filenames cannot contain content, author, date, path or query', () => {
  assert.equal(todoExportFilename('json'), 'todos-selection.json')
  assert.equal(todoExportFilename('csv'), 'todos-selection.csv')
  assert.throws(() => todoExportFilename('../secret'))
})

const source = readFileSync(new URL('../src/components/todos/TodosSelectionExport.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
const compiledScript = compileScript(descriptor, { id: 'todo-selection-export' })
const compiledTemplate = compileTemplate({ source: descriptor.template.content, id: 'todo-selection-export', filename: 'TodosSelectionExport.vue', compilerOptions: { bindingMetadata: compiledScript.bindings } })
assert.deepEqual(compiledTemplate.errors, [])
const code = ts.transpileModule(compiledScript.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const trusted = { isTrusted: true }

function setupPanel(t, config = {}) {
  const scope = vue.effectScope()
  const props = vue.reactive({ todos: todos.map(item => ({ ...item })), reminders: {}, scopeKey: 'filters-1', active: true })
  const timers = new Map(), blobs = [], downloads = [], revoked = [], listeners = new Map(), anchors = [], emitted = []
  let serial = 0, unmount, mount, stopped = false
  class TestBlob extends Blob {
    get size() { return super.size + (config.blobSizeDelta ?? 0) }
  }
  const document = {
    hidden: false,
    body: { append(anchor) { anchor.appended = true } },
    addEventListener(name, callback) { listeners.set(name, callback) },
    removeEventListener(name, callback) { if (listeners.get(name) === callback) listeners.delete(name) },
    createElement(tag) {
      assert.equal(tag, 'a')
      const anchor = { removed: false, click() {
        assert.equal(this.appended, true)
        if (config.clickFails) throw new Error('native click failed')
        downloads.push({ href: this.href, filename: this.download })
      }, remove() { this.removed = true } }
      anchors.push(anchor)
      return anchor
    },
  }
  const module = { exports: {} }
  // The bundled panel and imported exporter share Error in the browser; match that realm here.
  vm.runInNewContext(code, {
    module, exports: module.exports, document, Blob: TestBlob, Error,
    URL: {
      createObjectURL(blob) { if (config.urlFails) throw new Error('URL unavailable'); blobs.push(blob); return `blob:todo-${blobs.length}` },
      revokeObjectURL(url) { revoked.push(url) },
    },
    setTimeout(callback) { timers.set(++serial, callback); return serial },
    clearTimeout(id) { timers.delete(id) },
    require(id) {
      if (id === 'vue') return { ...vue, useId: () => 'test-export-id', onMounted(callback) { mount = callback }, onBeforeUnmount(callback) { unmount = callback } }
      if (id === '@/lib/todo-export') return exporter
      throw new Error(`Unexpected export dependency: ${id}`)
    },
  })
  const panel = scope.run(() => module.exports.default.setup(props, { expose() {}, emit(name) { emitted.push(name) } }))
  mount()
  function stop() { if (!stopped) { stopped = true; unmount(); scope.stop() } }
  t.after(stop)
  return { panel, props, timers, blobs, downloads, revoked, anchors, document, listeners, emitted, stop,
    expire() { for (const [id, callback] of [...timers]) { timers.delete(id); callback() } },
  }
}
function prepareOne(h) {
  h.panel.toggleSelection(1, trusted)
  h.panel.prepare(trusted)
  assert.equal(h.panel.prepared.value.summary.recordCount, 1)
}

// Executed compiled SFC script and template compilation, not a real browser or trusted event dispatch.
test('panel has no eager selection, preview, Blob or download and needs two trusted actions', async (t) => {
  const h = setupPanel(t)
  assert.equal(h.panel.canPrepare.value, false)
  assert.equal(h.panel.canDownload.value, false)
  h.panel.toggleSelection(1, { isTrusted: false })
  assert.equal(h.panel.selectedIds.value.length, 0)
  h.panel.toggleSelection(2, trusted)
  h.panel.download(trusted)
  assert.equal(h.downloads.length, 0)
  h.panel.prepare({ isTrusted: false })
  assert.equal(h.panel.prepared.value, null)
  h.panel.prepare(trusted)
  assert.equal(h.blobs.length, 0)
  h.panel.download({ isTrusted: false })
  assert.equal(h.blobs.length, 0)
  h.panel.download(trusted)
  assert.equal(h.downloads.length, 1)
  assert.equal(h.downloads[0].filename, 'todos-selection.json')
  assert.deepEqual(JSON.parse(await h.blobs[0].text()).records, [{ content: todos[1].content, author: 'lixq', done: true }])
  assert.match(h.panel.notice.value, /已发起/)
  assert.match(h.panel.notice.value, /是否保存成功/)
})

test('export selection is paged locally, bounded, and independent of management batch IDs', (t) => {
  const h = setupPanel(t)
  h.props.todos = Array.from({ length: 45 }, (_, i) => ({ ...todos[0], id: i + 1 }))
  assert.equal(h.panel.pageCount.value, 3)
  h.panel.selectPage(trusted)
  assert.equal(h.panel.selectedIds.value.length, 20)
  h.panel.page.value = 3
  h.panel.selectPage(trusted)
  assert.equal(h.panel.selectedIds.value.length, 25)
  h.panel.prepare(trusted)
  assert.equal(h.panel.prepared.value.summary.recordCount, 25)
  h.panel.clearSelection(trusted)
  h.panel.download(trusted)
  assert.equal(h.downloads.length, 0)
  assert.equal(h.panel.selectedIds.value.length, 0)
})

test('filter changes with the same results clear private selection and reject a captured old download handler', (t) => {
  const h = setupPanel(t)
  prepareOne(h)
  const stale = h.panel.download
  h.props.scopeKey = 'same-rows-different-query'
  assert.equal(h.panel.prepared.value, null)
  assert.equal(h.panel.selectedIds.value.length, 0)
  stale(trusted)
  assert.equal(h.blobs.length, 0)
})

test('equivalent rerenders preserve selection, while content, status, order and IDs invalidate it', (t) => {
  const h = setupPanel(t)
  prepareOne(h)
  h.props.todos = h.props.todos.map(item => ({ ...item }))
  assert.equal(h.panel.selectedIds.value.length, 1)
  assert.ok(h.panel.prepared.value)
  for (const change of [
    () => { h.props.todos[0].content += ' edited' },
    () => { h.props.todos[0].done = true },
    () => { h.props.todos = [...h.props.todos].reverse() },
    () => { h.props.todos[0].id = 999 },
  ]) {
    h.panel.selectPage(trusted)
    h.panel.prepare(trusted)
    change()
    assert.equal(h.panel.selectedIds.value.length, 0)
    assert.equal(h.panel.prepared.value, null)
  }
})

test('format, byte limit and field changes invalidate preview without expanding or clearing selection', (t) => {
  const h = setupPanel(t)
  prepareOne(h)
  for (const [key, value] of [['format', 'csv'], ['byteLimit', 100_000], ['includeCreatedDate', true], ['includeLocalSchedule', true]]) {
    h.panel[key].value = value
    assert.equal(h.panel.prepared.value, null)
    assert.deepEqual(same(h.panel.selectedIds.value), [1])
    h.panel.download(trusted)
    assert.equal(h.blobs.length, 0)
    h.panel.prepare(trusted)
    assert.ok(h.panel.prepared.value)
  }
})

test('local reminder changes matter only when explicitly included, and unrelated notes never leak', (t) => {
  const h = setupPanel(t)
  prepareOne(h)
  h.props.reminders[1] = { dueAt: '2026-12-17', priority: 'high', note: 'not exported' }
  assert.ok(h.panel.prepared.value)
  h.panel.includeLocalSchedule.value = true
  h.panel.prepare(trusted)
  assert.ok(h.panel.prepared.value)
  h.props.reminders[1].note = 'still not exported'
  assert.ok(h.panel.prepared.value)
  h.props.reminders[1].dueAt = '2026-12-18'
  assert.equal(h.panel.prepared.value, null)
  assert.equal(h.panel.selectedIds.value.length, 1)
})

test('hide, deactivate and teardown clear preview, selection, timers, listeners and Blob URLs', (t) => {
  const h = setupPanel(t)
  prepareOne(h)
  h.panel.download(trusted)
  assert.equal(h.timers.size, 1)
  h.document.hidden = true
  h.listeners.get('visibilitychange')()
  assert.deepEqual(h.revoked, ['blob:todo-1'])
  assert.equal(h.timers.size, 0)
  assert.equal(h.panel.prepared.value, null)
  assert.equal(h.panel.selectedIds.value.length, 0)
  h.panel.selectPage(trusted)
  assert.equal(h.panel.selectedIds.value.length, 0)
  h.document.hidden = false
  prepareOne(h)
  h.panel.download(trusted)
  h.props.active = false
  assert.equal(h.panel.prepared.value, null)
  assert.equal(h.panel.selectedIds.value.length, 0)
  assert.equal(h.revoked.length, 2)
  h.props.active = true
  prepareOne(h)
  h.panel.download(trusted)
  h.stop()
  assert.equal(h.revoked.length, 3)
  assert.equal(h.listeners.size + h.timers.size, 0)
  h.panel.download(trusted)
  assert.equal(h.downloads.length, 3)
})

test('expiry and repeated downloads revoke only the correct URL and always remove anchors', (t) => {
  const h = setupPanel(t)
  prepareOne(h)
  h.panel.download(trusted)
  const oldExpiry = [...h.timers.values()][0]
  h.panel.download(trusted)
  assert.deepEqual(h.revoked, ['blob:todo-1'])
  oldExpiry()
  assert.deepEqual(h.revoked, ['blob:todo-1'])
  h.expire()
  assert.deepEqual(h.revoked, ['blob:todo-1', 'blob:todo-2'])
  assert.equal(h.anchors.every(item => item.removed), true)
})

test('Blob-size mismatch, URL errors and native click errors cannot claim a saved file', (t) => {
  for (const config of [{ blobSizeDelta: 1 }, { urlFails: true }, { clickFails: true }]) {
    const h = setupPanel(t, config)
    prepareOne(h)
    h.panel.download(trusted)
    assert.ok(h.panel.error.value)
    assert.equal(h.panel.notice.value, '')
    assert.equal(h.downloads.length, 0)
    assert.equal(h.timers.size, 0)
    assert.equal(h.anchors.every(item => item.removed), true)
    if (config.clickFails) assert.deepEqual(h.revoked, ['blob:todo-1'])
  }
})

test('malformed selected records and exact byte overflow show errors without a partial preview', (t) => {
  const h = setupPanel(t)
  h.props.todos[0].author = 'unknown'
  h.panel.toggleSelection(1, trusted)
  h.panel.prepare(trusted)
  assert.equal(h.panel.prepared.value, null)
  assert.match(h.panel.error.value, /字段无效/)
  h.props.todos = [{ ...todos[0] }]
  h.panel.toggleSelection(1, trusted)
  h.panel.byteLimit.value = 1
  h.panel.prepare(trusted)
  assert.match(h.panel.error.value, /超过/)
  assert.equal(h.blobs.length + h.downloads.length, 0)
})

test('parent wiring stays lazy and filtered, uses no token prop, and unmounts on lock or view switch', () => {
  const parent = readFileSync(new URL('../src/views/TodosView.vue', import.meta.url), 'utf8')
  assert.match(parent, /defineAsyncComponent\(\(\) => import\('@\/components\/todos\/TodosSelectionExport\.vue'\)\)/)
  assert.match(parent, /const selectionExportTodos = computed\(\(\) => \[\.\.\.visiblePending\.value, \.\.\.visibleDone\.value\]\)/)
  assert.match(parent, /function lock\(\): void \{\s+showSelectionExport\.value = false/)
  assert.match(parent, /function setViewMode\(mode: TodosViewMode\): void \{\s+showSelectionExport\.value = false/)
  const usage = parent.match(/<TodosSelectionExport[\s\S]*?\/>/)[0]
  assert.match(usage, /:panel-id="selectionExportId"/)
  assert.match(usage, /:todos="selectionExportTodos"/)
  assert.match(usage, /:scope-key="selectionExportScope"/)
  assert.doesNotMatch(usage, /token|selectedTodoIds|todoComments|todoActivityLog/)
  assert.doesNotMatch(source, /fetch\(|localStorage|sessionStorage|clipboard|v-html/)
  assert.match(source, /class="form-row export-settings"/)
  assert.match(source, /role="status" aria-live="polite" aria-atomic="true"/)
})
