import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as THREE from 'three'
import * as editor from '../src/nest/furniture-editor.ts'
import { createRoomGrowthDecor } from '../src/nest/room-growth-decor.ts'
import { batchStaticMeshes } from '../src/nest/batch-static.ts'
import { TrackedResources } from '../src/nest/resource-manager.ts'

const ids = ['wall-sprig', 'keepsake-shelf', 'woven-banner']
const layouts = ['original', 'airy', 'compact']

test('editor has exactly three fixed allowlisted layouts for the existing three wall decorations', () => {
  assert.deepEqual(editor.FURNITURE_LAYOUTS.map(option => option.id), layouts)
  for (const layout of layouts) {
    const poses = editor.sampleFurnitureLayout(layout)
    assert.deepEqual(poses.map(pose => pose.id), ids)
    assert.ok(Object.isFrozen(poses))
    for (const pose of poses) {
      assert.ok(Object.isFrozen(pose) && Object.isFrozen(pose.position))
      assert.equal(pose.position[0], -3.945)
      assert.equal(pose.rotationY, Math.PI / 2)
      assert.ok(pose.position.every(Number.isFinite))
      assert.throws(() => { pose.position[0] = 123 }, TypeError)
    }
  }
  assert.throws(() => { editor.FURNITURE_LAYOUTS[0].id = 'evil' }, TypeError)
})

test('compact ascends from banner through shelf to sprig and original remains the exact reset option', () => {
  assert.deepEqual(editor.sampleFurnitureLayout('original').map(pose => pose.position), [
    [-3.945, 2.48, -1.72], [-3.945, 2.48, -0.87], [-3.945, 2.48, 0.03],
  ])
  assert.deepEqual(editor.sampleFurnitureLayout('compact').map(pose => pose.position), [
    [-3.945, 2.5, -0.15], [-3.945, 2.45, -0.85], [-3.945, 2.4, -1.55],
  ])
  const [sprig, shelf, banner] = editor.sampleFurnitureLayout('compact')
  assert.ok(banner.position[2] < shelf.position[2] && shelf.position[2] < sprig.position[2], 'side keepsakes trade places, not just shrink gaps')
  assert.ok(banner.position[1] < shelf.position[1] && shelf.position[1] < sprig.position[1], 'successive wall ornaments climb in height')
  assert.match(editor.FURNITURE_LAYOUTS.find(layout => layout.id === 'compact').description, /搁板居中.*上行的阶梯/)
})

test('airy forms a valley of three distinct silhouettes instead of shrinking the original row', () => {
  const [sprig, shelf, banner] = editor.sampleFurnitureLayout('airy')
  assert.ok(sprig.position[2] < banner.position[2] && banner.position[2] < shelf.position[2])
  assert.ok(Math.min(sprig.position[1], shelf.position[1]) - banner.position[1] >= 0.12)
  assert.match(editor.FURNITURE_LAYOUTS.find(option => option.id === 'airy').description, /织旗居中稍低/)
  const decor = createRoomGrowthDecor(), resources = new TrackedResources()
  resources.track(decor.group)
  try {
    editor.applyFurnitureLayout(decor.items, 'airy')
    decor.group.updateWorldMatrix(true, true)
    const boxes = ids.map(id => new THREE.Box3().setFromObject(decor.items[id]))
    const centers = boxes.map(box => box.getCenter(new THREE.Vector3()))
    assert.ok(centers[0].z < centers[2].z && centers[2].z < centers[1].z, 'actual geometry also brackets the center banner')
    for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) {
      const gap = Math.max(boxes[b].min.z - boxes[a].max.z, boxes[a].min.z - boxes[b].max.z)
      assert.ok(gap > 0.35, 'room-unit spacing leaves a genuine open valley with clear silhouettes')
    }
  } finally { resources.dispose() }
})

test('compact rising steps keep actual shapes separate and tighter than the open valley', () => {
  const decor = createRoomGrowthDecor(), resources = new TrackedResources()
  resources.track(decor.group)
  try {
    editor.applyFurnitureLayout(decor.items, 'compact')
    decor.group.updateWorldMatrix(true, true)
    const boxes = ids.map(id => new THREE.Box3().setFromObject(decor.items[id]))
    const centers = boxes.map(box => box.getCenter(new THREE.Vector3()))
    assert.ok(centers[2].z < centers[1].z && centers[1].z < centers[0].z)
    assert.ok(centers[2].y < centers[1].y && centers[1].y < centers[0].y,
      'actual wall silhouettes climb from banner through shelf to sprig')
    for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) {
      const gap = Math.max(boxes[b].min.z - boxes[a].max.z, boxes[a].min.z - boxes[b].max.z)
      assert.ok(gap > 0.2, 'compact still leaves clear separation between real shapes')
    }
    const width = Math.max(...boxes.map(box => box.max.z)) - Math.min(...boxes.map(box => box.min.z))
    editor.applyFurnitureLayout(decor.items, 'airy')
    decor.group.updateWorldMatrix(true, true)
    const airy = ids.map(id => new THREE.Box3().setFromObject(decor.items[id]))
    const airyWidth = Math.max(...airy.map(box => box.max.z)) - Math.min(...airy.map(box => box.min.z))
    assert.ok(width < airyWidth - 0.4, 'compact has a substantially tighter silhouette than airy')
  } finally { resources.dispose() }
})

test('all preset transitions keep all eight visibility subsets, resource identity and exact reset positions', () => {
  const decor = createRoomGrowthDecor(), resources = new TrackedResources()
  resources.track(decor.group)
  const children = [...decor.group.children]
  const meshes = []
  decor.group.traverse(object => { if (object.isMesh) meshes.push([object, object.geometry, object.material]) })
  try {
    for (const from of layouts) for (const to of layouts) for (let mask = 0; mask < 8; mask++) {
      editor.applyFurnitureLayout(decor.items, from)
      ids.forEach((id, index) => { decor.items[id].visible = !!(mask & (1 << index)) })
      assert.equal(editor.applyFurnitureLayout(decor.items, to), from !== to)
      editor.sampleFurnitureLayout(to).forEach((pose, index) => {
        assert.deepEqual(decor.items[pose.id].position.toArray(), pose.position)
        assert.equal(decor.items[pose.id].visible, !!(mask & (1 << index)))
      })
      assert.deepEqual(decor.group.children, children)
      meshes.forEach(([mesh, geometry, material]) => { assert.equal(mesh.geometry, geometry); assert.equal(mesh.material, material) })
      editor.applyFurnitureLayout(decor.items, 'original')
      editor.sampleFurnitureLayout('original').forEach(pose => assert.deepEqual(decor.items[pose.id].position.toArray(), pose.position))
    }
  } finally { resources.dispose() }
})

test('session updates are immutable, finite and strictly reject text, coordinates and inherited IDs', () => {
  const initial = editor.createFurnitureEditorState()
  assert.deepEqual(initial, { version: 1, selected: 'original' })
  assert.ok(Object.isFrozen(initial))
  for (const value of [null, undefined, '', 'Original', '__proto__', 'constructor', 'sofa', 'table', 'plant', 'book',
    'airy\0', '<script>', 1, true, ['airy'], { selected: 'airy' }, { toString: () => 'airy' }]) {
    assert.equal(editor.isFurnitureLayoutId(value), false)
    assert.equal(editor.selectFurnitureLayout(initial, value), initial)
    assert.equal(editor.sampleFurnitureLayout(value), editor.sampleFurnitureLayout('original'))
  }
  let state = initial
  for (let i = 0; i < 1000; i++) {
    const id = layouts[i % layouts.length]
    state = editor.selectFurnitureLayout(state, id)
    assert.deepEqual(Object.keys(state), ['version', 'selected'])
    assert.equal(state.selected, id)
    assert.ok(Object.isFrozen(state))
    assert.equal(editor.selectFurnitureLayout(state, id), state)
  }
  assert.deepEqual(initial, { version: 1, selected: 'original' })
  assert.deepEqual(editor.resetFurnitureEditorState(), initial)
})

test('every preset stays high on the left wall, clear of books/fireplace and separates all three shapes', () => {
  const decor = createRoomGrowthDecor()
  const resources = new TrackedResources()
  resources.track(decor.group)
  try {
    for (const layout of layouts) {
      editor.applyFurnitureLayout(decor.items, layout)
      decor.group.updateWorldMatrix(true, true)
      const bounds = ids.map(id => new THREE.Box3().setFromObject(decor.items[id]))
      for (const [index, box] of bounds.entries()) {
        assert.ok(box.min.x > -3.99 && box.max.x < -3.74, `${layout}/${ids[index]} wall depth`)
        assert.ok(box.min.y > 2.1 && box.max.y < 2.8, `${layout}/${ids[index]} above walking space`)
        assert.ok(box.min.z > -2.1 && box.max.z < 0.5, `${layout}/${ids[index]} avoids fireplace/bookshelf`)
      }
      for (let a = 0; a < bounds.length; a++) {
        for (let b = a + 1; b < bounds.length; b++) assert.equal(bounds[a].intersectsBox(bounds[b]), false)
      }
    }
  } finally { resources.dispose() }
})

test('apply preserves visibility, metadata, material ownership and batching identity; reset restores exact originals', () => {
  const decor = createRoomGrowthDecor()
  const resources = new TrackedResources()
  resources.track(decor.group)
  const snapshot = ids.map(id => ({ position: decor.items[id].position.toArray(), rotation: decor.items[id].rotation.toArray() }))
  const before = []
  decor.items['wall-sprig'].visible = true
  decor.group.traverse(object => before.push({ object, parent: object.parent, visible: object.visible,
    userData: structuredClone(object.userData), geometry: object.geometry, material: object.material }))
  try {
    assert.equal(editor.applyFurnitureLayout(decor.items, 'original'), false)
    assert.equal(editor.applyFurnitureLayout(decor.items, { selected: 'airy' }), false)
    assert.equal(editor.applyFurnitureLayout(decor.items, 'airy'), true)
    assert.equal(editor.applyFurnitureLayout(decor.items, 'airy'), false)
    assert.equal(batchStaticMeshes(decor.group), 0, 'dynamic groups remain independently movable')
    for (const entry of before) {
      const object = entry.object
      assert.equal(object.parent, entry.parent)
      assert.equal(object.visible, entry.visible, 'a layout must not unlock or reveal hidden decorations')
      assert.deepEqual(object.userData, entry.userData)
      assert.equal(object.geometry, entry.geometry)
      assert.equal(object.material, entry.material)
    }
    assert.equal(editor.applyFurnitureLayout(decor.items, 'original'), true)
    assert.deepEqual(ids.map(id => ({ position: decor.items[id].position.toArray(), rotation: decor.items[id].rotation.toArray() })), snapshot)
    // No root traversal: an unrelated key named like collision furniture cannot be touched.
    Object.defineProperty(decor.items, 'sofa', { get() { throw Error('must not access sofa') } })
    assert.equal(editor.applyFurnitureLayout(decor.items, 'compact'), true)
  } finally { resources.dispose() }
})

test('session state has no ambient browser storage/network dependency or serializable arbitrary content', () => {
  const descriptors = new Map()
  for (const name of ['localStorage', 'sessionStorage', 'fetch']) {
    descriptors.set(name, Object.getOwnPropertyDescriptor(globalThis, name))
    Object.defineProperty(globalThis, name, { configurable: true, get() { throw Error(`${name} forbidden`) } })
  }
  try {
    let state = editor.createFurnitureEditorState()
    state = editor.selectFurnitureLayout(state, 'airy')
    assert.equal(state.selected, 'airy')
    assert.equal(JSON.stringify(state), '{"version":1,"selected":"airy"}')
    assert.equal(editor.resetFurnitureEditorState().selected, 'original')
  } finally {
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor)
      else delete globalThis[name]
    }
  }
})

const filename = new URL('../src/components/NestFurnitureEditor.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor } = parse(source)
const script = compileScript(descriptor, { id: 'furniture-test' })
const compiled = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
function component(selected = 'original', disabled = false) {
  const module = { exports: {} }, events = []
  const imports = { vue: { ...vue, useId: () => 'furniture-test' }, '@/nest/furniture-editor': editor }
  vm.runInNewContext(compiled, { module, exports: module.exports,
    require(id) { assert.ok(id in imports, id); return imports[id] },
  })
  const props = Object.freeze({ selected, disabled })
  const result = module.exports.default.setup(props, { expose() {}, emit: (...args) => events.push(args) })
  return { state: result, events, props }
}

test('preset sketches use exact canonical coordinates and have no independent placement state', () => {
  const { state, events } = component()
  assert.deepEqual(state.sketches.map(item => item.id), layouts)
  for (const sketch of state.sketches) {
    assert.equal(sketch.placements, editor.sampleFurnitureLayout(sketch.id))
    for (const pose of sketch.placements) {
      const [, y, z] = pose.position
      assert.equal(state.sketchPoint(pose.position), `translate(${18 + (z + 2.1) / 2.6 * 112} ${43 - (y - 2.1) / .7 * 28})`)
    }
  }
  assert.deepEqual(events, [])
})

function key(overrides = {}) {
  return { key: 'Enter', keyCode: 13, isComposing: false, repeat: false, stopped: false, prevented: false,
    stopPropagation() { this.stopped = true }, preventDefault() { this.prevented = true }, ...overrides }
}

test('compiled component emits only known changed choices and a separate reset, without mutating props', () => {
  const control = component()
  for (const invalid of ['sofa', '__proto__', {}, null]) control.state.choose(invalid)
  control.state.choose('original')
  control.state.reset()
  assert.deepEqual(control.events, [])
  control.state.choose('airy')
  assert.deepEqual(control.events, [['select', 'airy']])
  assert.equal(control.props.selected, 'original')
  const selected = component('compact')
  selected.state.reset()
  assert.deepEqual(selected.events, [['reset']])
  const disabled = component('airy', true)
  disabled.state.choose('compact')
  disabled.state.reset()
  assert.deepEqual(disabled.events, [])
})

test('keyboard guard stops room movement but keeps native Tab/arrows/buttons; composition cannot select or reset', () => {
  const control = component('airy')
  for (const sample of [key(), key({ key: 'Tab', keyCode: 9 }), key({ key: 'ArrowDown', keyCode: 40 }), key({ key: 'w', keyCode: 87 })]) {
    control.state.guardKeyboard(sample)
    assert.equal(sample.stopped, true)
    assert.equal(sample.prevented, false)
  }
  for (const sample of [key({ isComposing: true }), key({ keyCode: 229 }), key({ key: ' ', keyCode: 32, isComposing: true }), key({ repeat: true })]) {
    control.state.guardKeyboard(sample)
    assert.equal(sample.stopped, true)
    assert.equal(sample.prevented, true)
  }
  control.state.composing.value = true
  control.state.choose('compact')
  control.state.reset()
  assert.deepEqual(control.events, [])
  const composing = key()
  control.state.guardKeyboard(composing)
  assert.equal(composing.prevented, true)
  control.state.composing.value = false
  control.state.reset()
  assert.deepEqual(control.events, [['reset']])
})

test('template compiles with honest visit-only copy, native ARIA controls, 44px targets and white SVG', () => {
  const result = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'furniture-test', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(source, /本次访问不保存/)
  assert.match(source, /只调整已解锁并摆放的三件墙饰/)
  assert.match(source, /刷新或离页后恢复原位/)
  assert.match(source, /aria-pressed/)
  assert.match(source, /class="preset-sketch"/)
  assert.match(source, /sampleFurnitureLayout\(option\.id\)/)
  assert.match(source, /data-preset-item/)
  assert.match(source, /收起项保持收起/)
  assert.match(source, /role="group"/)
  assert.match(source, /@keydown="guardKeyboard"/)
  assert.match(source, /@keyup="guardKeyboard"/)
  assert.match(source, /@compositionstart.stop/)
  assert.match(source, /type="button"/)
  assert.match(descriptor.styles[0].content, /min-width: 44px; min-height: 44px/)
  assert.match(descriptor.styles[0].content, /stroke: #fff/)
  assert.doesNotMatch(source, /v-html|localStorage|sessionStorage|fetch\(|telemetry|Teleport|setInterval|setTimeout/)
  const helper = readFileSync(new URL('../src/nest/furniture-editor.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(helper, /localStorage|sessionStorage|fetch\(|JSON\.parse|Date\(|setInterval|setTimeout/)
})
