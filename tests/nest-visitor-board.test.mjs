import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as boardModel from '../src/nest/visitor-board.ts'

const filename = new URL('../src/components/NestVisitorBoard.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor, errors } = parse(source)
assert.deepEqual(errors, [])
const script = compileScript(descriptor, { id: 'visitor-board-test' })
const compiled = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
let id = 0

function mountBoard(board = boardModel.createVisitorBoard()) {
  const module = { exports: {} }
  const mounted = []
  const cleanup = []
  const listeners = new Map()
  const doc = {
    hidden: false,
    addEventListener(name, callback) { listeners.set(name, callback) },
    removeEventListener(name, callback) { if (listeners.get(name) === callback) listeners.delete(name) },
  }
  const imports = {
    vue: { ...vue, useId: () => `board-test-${++id}`, onMounted: callback => mounted.push(callback), onBeforeUnmount: callback => cleanup.push(callback) },
    '@/nest/visitor-board': boardModel,
  }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, document: doc,
    require(name) { assert.ok(name in imports, `Unexpected board dependency: ${name}`); return imports[name] },
  })
  const state = module.exports.default.setup({ board }, { expose() {} })
  mounted.forEach(callback => callback())
  return { state, board, cleanup, listeners, doc }
}

function inputEvent(value, currentTarget) {
  currentTarget.value = value
  return { value, currentTarget, target: currentTarget, isComposing: false, keyCode: 0, stopped: false, stopPropagation() { this.stopped = true } }
}

test('board bounds pasted Unicode by code point and distinguishes complex graphemes', () => {
  assert.equal(boardModel.VISITOR_BOARD_CAPACITY, 8)
  assert.equal(boardModel.VISITOR_BOARD_TEXT_LIMIT, 200)
  assert.equal(boardModel.visitorBoardCharacterCount('👨‍👩‍👧‍👦'), 7)
  assert.equal(Array.from(boardModel.visitorBoardText('𠮷'.repeat(205))).length, 200)
  assert.equal(Array.from(boardModel.visitorBoardText('a'.repeat(199) + '👨‍👩‍👧‍👦')).length, 200)
  assert.equal(boardModel.visitorBoardText(null), '')
  assert.equal(boardModel.visitorBoardText('<img src=x onerror=alert(1)>'), '<img src=x onerror=alert(1)>')
})

test('page-owned board adds plain text, rejects blanks, caps entries and removes by opaque visit id', () => {
  const first = boardModel.createVisitorBoard()
  assert.equal(first.add(' \n\t '), 'empty')
  assert.equal(first.add(' literal <b>text</b> '), 'added')
  assert.deepEqual(first.entries.map(item => item.text), ['literal <b>text</b>'])
  for (let i = 1; i < boardModel.VISITOR_BOARD_CAPACITY; i++) assert.equal(first.add(`note ${i}`), 'added')
  assert.equal(first.entries.length, 8)
  assert.equal(first.add('ninth'), 'full')
  const removed = first.entries[0].id
  assert.equal(first.remove(removed), true)
  assert.equal(first.remove(removed), false)
  assert.equal(first.add('now fits'), 'added')
  const nextVisit = boardModel.createVisitorBoard()
  nextVisit.add('different visit')
  assert.equal(nextVisit.entries[0].id, 1)
  assert.equal(first.entries[0].id, 2)
  assert.equal(boardModel.createVisitorBoard().entries.length, 0)
})

test('explicit clear requires matching current confirmation and entries stay immutable snapshots', () => {
  const board = boardModel.createVisitorBoard()
  board.add('note')
  const prior = board.entries
  const request = board.requestClear(false)
  assert.ok(request)
  assert.equal(board.confirmClear(Symbol('forged')), false)
  board.add('new note')
  assert.equal(board.confirmClear(request), false)
  assert.equal(board.entries.length, 2)
  const freshRequest = board.requestClear(false)
  assert.ok(freshRequest)
  assert.equal(board.confirmClear(request), false)
  assert.equal(board.confirmClear(freshRequest), true)
  assert.equal(board.entries.length, 0)
  assert.equal(prior.length, 1)
  assert.equal(Object.isFrozen(prior), true)
  assert.equal(board.requestClear(false), null)
})

test('reset preserves page owner while dispose permanently clears and disables it', () => {
  const board = boardModel.createVisitorBoard()
  board.add('temporary')
  board.reset()
  assert.equal(board.entries.length, 0)
  assert.equal(board.add('again'), 'added')
  board.dispose()
  assert.equal(board.entries.length, 0)
  assert.equal(board.add('late'), 'disposed')
  assert.equal(board.remove(1), false)
  assert.equal(board.requestClear(false), null)
})

test('component draft obeys Unicode limit and guards IME and stale editor events', () => {
  const { state, board } = mountBoard()
  const editor = { value: '' }
  state.textarea.value = editor
  state.onInput(inputEvent('𠮷'.repeat(210), editor))
  assert.equal(Array.from(state.draft.value).length, 200)
  assert.equal(Array.from(editor.value).length, 200)
  state.compositionStart({ currentTarget: editor })
  editor.value = '正在输入'
  state.onInput({ ...inputEvent(editor.value, editor), isComposing: true })
  assert.equal(state.draft.value, '𠮷'.repeat(200))
  assert.equal(editor.value, '正在输入')
  state.add()
  assert.equal(board.entries.length, 0)
  const enter = { ...inputEvent(editor.value, editor), key: 'Enter' }
  state.onKeydown(enter)
  assert.equal(enter.stopped, true)
  state.compositionEnd({ currentTarget: editor })
  assert.equal(state.draft.value, '正在输入')
  const staleEditor = editor
  state.discardEditor()
  staleEditor.value = 'late composition'
  state.compositionEnd({ currentTarget: staleEditor })
  state.onInput(inputEvent(staleEditor.value, staleEditor))
  assert.equal(state.draft.value, '')
  assert.equal(state.editorKey.value, 1)
})

test('component adds/removes local notes and confirms clear without losing drafts on cancellation', async () => {
  const { state, board } = mountBoard()
  state.draft.value = 'first'
  state.add()
  assert.deepEqual(board.entries.map(item => item.text), ['first'])
  assert.equal(state.draft.value, '')
  state.draft.value = 'unsubmitted'
  await state.requestClear()
  assert.ok(state.clearRequest.value)
  state.cancelClear()
  assert.equal(board.entries.length, 1)
  assert.equal(state.draft.value, 'unsubmitted')
  assert.equal(state.clearRequest.value, null)
  await state.requestClear()
  state.confirmClear()
  assert.equal(board.entries.length, 0)
  assert.equal(state.draft.value, '')
  state.draft.value = 'preserve on full'
  for (let i = 0; i < boardModel.VISITOR_BOARD_CAPACITY; i++) board.add(`note${i}`)
  state.add()
  assert.equal(state.draft.value, 'preserve on full')
  assert.match(state.status.value, /已满/)
  state.remove(board.entries[0].id)
  assert.equal(board.entries.length, 7)
})

test('hidden visibility and unmount clear component draft, pending confirmation and stale memory', async () => {
  const { state, board, cleanup, listeners, doc } = mountBoard()
  state.draft.value = 'draft'
  board.add('page visit note')
  await state.requestClear()
  assert.ok(state.clearRequest.value)
  doc.hidden = true
  listeners.get('visibilitychange')()
  assert.equal(state.draft.value, '')
  assert.equal(state.clearRequest.value, null)
  assert.deepEqual(board.entries.map(item => item.text), ['page visit note'])
  state.draft.value = 'new draft'
  cleanup.forEach(callback => callback())
  assert.equal(state.draft.value, '')
  assert.equal(listeners.has('visibilitychange'), false)
  assert.equal(board.entries.length, 1)
  board.dispose()
  assert.equal(board.entries.length, 0)
})

test('template is accessible, explicit about privacy and has no persistence or network path', () => {
  const result = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'visitor-board-test', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(descriptor.template.content, /仅供你在本次页面访问中查看/)
  assert.match(descriptor.template.content, /不会保存、上传、发送给站主或与其他访客共享/)
  assert.match(descriptor.template.content, /收起留言板或切到后台会丢弃未添加的输入/)
  assert.match(descriptor.template.content, /:aria-labelledby="`\$\{id\}-title`"/)
  assert.match(descriptor.template.content, /\{\{ entry\.text \}\}/)
  assert.match(descriptor.template.content, /确认清空/)
  assert.doesNotMatch(source, /v-html|localStorage|sessionStorage|fetch\(|sendBeacon|navigator\.sendBeacon|visitorWall|VisitorMood|react\(/)
  assert.match(descriptor.styles[0].content, /min-height: 44px/)
})
