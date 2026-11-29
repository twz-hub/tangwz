import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const { descriptor } = parse(readFileSync(new URL('../src/views/NestView.vue', import.meta.url), 'utf8'))
const script = compileScript(descriptor, { id: 'nest-view-input' }).content.replaceAll('import.meta.env.DEV', 'false')
const compiled = ts.transpileModule(script, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

function view() {
  const module = { exports: {} }
  const imports = {
    vue: { ...vue, onMounted() {}, onBeforeUnmount() {} },
    '@/config': { coupleConfig: { names: ['A', 'B'] } },
    '@/nest/enhanced-scene': {}, '@/nest/cat-bake': {}, '@/nest/device-detection': {},
    '@/nest/bookshelf-catalog': { getShelfBook() {} },
  }
  vm.runInNewContext(compiled, { module, exports: module.exports, console,
    require(id) { assert.ok(id in imports, `Unexpected dependency: ${id}`); return imports[id] },
  })
  const state = module.exports.default.setup({}, { expose() {} })
  const moves = []
  const captures = []
  state.scene = { setMovement: (...args) => moves.push(args), stopMoving: () => moves.push('stop') }
  state.state.value = { ...state.state.value, mode: 'walk', phase: 'inside' }
  state.joystickRef.value = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 104, height: 104 }) }
  function down(pointerId, clientX, clientY, isPrimary = true) {
    state.joystickDown({ pointerId, button: 0, clientX, clientY, isPrimary, pointerType: 'touch',
      currentTarget: { setPointerCapture: id => captures.push(id) }, preventDefault() {} })
  }
  return { state, moves, captures, down }
}

test('a second joystick touch cannot replace the first pointer or stop its movement on release', () => {
  const { state, moves, captures, down } = view()
  down(1, 52, 20)
  assert.equal(moves[0][0], 1)
  down(2, 84, 52, false)
  state.joystickUp({ pointerId: 2 })
  assert.equal(moves.length, 1, 'The second touch must neither redirect nor stop the owned movement')
  assert.deepEqual(captures, [1])

  state.joystickMove({ pointerId: 1, clientX: 52, clientY: 10 })
  assert.equal(moves.length, 2)
  assert.equal(moves[1][0], 1)
  state.joystickUp({ pointerId: 1 })
  assert.equal(moves.at(-1), 'stop')
  assert.equal(state.joystickX.value, 0)
  assert.equal(state.joystickY.value, 0)
})

test('an unowned joystick still accepts a nonprimary touch while another finger looks around', () => {
  const { moves, captures, down } = view()
  down(2, 52, 20, false)
  assert.equal(moves[0][0], 1)
  assert.deepEqual(captures, [2])
})
