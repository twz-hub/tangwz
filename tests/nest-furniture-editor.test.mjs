import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as THREE from 'three'
import * as editor from '../src/nest/furniture-editor.ts'
import * as historyModule from '../src/nest/furniture-history.ts'
import { createRoomGrowthDecor } from '../src/nest/room-growth-decor.ts'
import { batchStaticMeshes } from '../src/nest/batch-static.ts'
import { TrackedResources } from '../src/nest/resource-manager.ts'

const ids = ['wall-sprig', 'keepsake-shelf', 'woven-banner']
const layouts = ['original', 'airy', 'compact', 'arch', 'balanced']

test('editor has five fixed allowlisted arrangements for the existing three wall decorations', () => {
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

test('arch is a fourth safe, distinct room arrangement inside the canonical wall envelope', () => {
  const [sprig, shelf, banner] = editor.sampleFurnitureLayout('arch')
  assert.ok(sprig.position[2] < shelf.position[2] && shelf.position[2] < banner.position[2])
  assert.ok(shelf.position[1] > sprig.position[1] && shelf.position[1] > banner.position[1])
  const decor = createRoomGrowthDecor(), resources = new TrackedResources()
  resources.track(decor.group)
  try {
    editor.applyFurnitureLayout(decor.items, 'arch')
    decor.group.updateWorldMatrix(true, true)
    const boxes = ids.map(id => new THREE.Box3().setFromObject(decor.items[id]))
    for (const box of boxes) {
      assert.ok(box.min.x > -3.99 && box.max.x < -3.74)
      assert.ok(box.min.y > 2.1 && box.max.y < 2.8)
      assert.ok(box.min.z > -2.1 && box.max.z < 0.5)
    }
    for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) assert.equal(boxes[a].intersectsBox(boxes[b]), false)
  } finally { resources.dispose() }
})

test('balanced keepsake composition mirrors the side pieces around a low center shelf', () => {
  const [sprig, shelf, banner] = editor.sampleFurnitureLayout('balanced')
  assert.ok(sprig.position[2] < shelf.position[2] && shelf.position[2] < banner.position[2])
  assert.equal(sprig.position[1], banner.position[1])
  assert.ok(sprig.position[2] + banner.position[2] === 2 * shelf.position[2], 'side pieces balance around the centered shelf')
  assert.ok(shelf.position[1] < sprig.position[1])
  assert.match(editor.FURNITURE_LAYOUTS.find(layout => layout.id === 'balanced').description, /两侧呼应/)
  const decor = createRoomGrowthDecor(), resources = new TrackedResources()
  resources.track(decor.group)
  try {
    editor.applyFurnitureLayout(decor.items, 'balanced')
    decor.group.updateWorldMatrix(true, true)
    const boxes = ids.map(id => new THREE.Box3().setFromObject(decor.items[id]))
    for (const box of boxes) {
      assert.ok(box.min.x > -3.99 && box.max.x < -3.74)
      assert.ok(box.min.y > 2.1 && box.max.y < 2.8)
      assert.ok(box.min.z > -2.1 && box.max.z < 0.5)
    }
    for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) assert.equal(boxes[a].intersectsBox(boxes[b]), false)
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

test('share codes round-trip only versioned safe preset IDs and explicitly classify every current/conflict pair', () => {
  for (const candidate of layouts) {
    const code = editor.createFurnitureShareCode(candidate)
    assert.equal(code, `nest-layout:1:${candidate}`)
    for (const current of layouts) {
      const preview = editor.previewFurnitureShare(` \n${code}\t`, current)
      assert.ok(Object.isFrozen(preview))
      assert.deepEqual(preview, { status: current === candidate ? 'current' : 'conflict', layoutId: candidate, currentId: current })
      assert.equal(editor.furnitureShareCommitId(preview, current), current === candidate ? null : candidate)
      assert.equal(editor.selectFurnitureLayout(editor.createFurnitureEditorState(), code).selected, 'original', 'share input is never a selection')
      for (const changedCurrent of layouts.filter(id => id !== current)) {
        assert.equal(editor.furnitureShareCommitId(preview, changedCurrent), null, 'baseline conflict never silently overwrites a changed layout')
      }
    }
  }
  for (const invalid of [null, undefined, 'sofa', '__proto__', ['airy'], { selected: 'airy' }]) assert.equal(editor.createFurnitureShareCode(invalid), null)
  assert.equal(editor.furnitureShareCommitId(null, 'original'), null)
})

test('share parser rejects malformed, arbitrary coordinates, spoofed IDs, unknown layouts and unsupported versions distinctly', () => {
  for (const code of [null, undefined, 1, {}, ['nest-layout:1:airy'], '', 'airy', 'nest-layout:1:',
    'nest-layout:1:Airy', 'nest-layout:1:__proto__', 'nest-layout:1:airy\0', 'nest-layout:1:airy:0,1,2',
    'nest-layout:1:airy\ncompact', 'nest-layout:1:airy\n<script>', '{"version":1,"selected":"airy","position":[0,0,0]}',
    'nest-layout:1:airy?x=1', 'nest-layout:1:airy#compact', 'nest-layout:1:airy'.padEnd(65), 'nest-layout:123456789:airy']) {
    assert.equal(editor.previewFurnitureShare(code, 'compact').status, 'malformed', String(code))
  }
  for (const candidate of ['sofa', 'constructor', 'prototype', 'future-preset']) {
    assert.equal(editor.previewFurnitureShare(`nest-layout:1:${candidate}`, 'original').status, 'unknown-layout')
  }
  for (const version of ['0', '2', '01', '99999999']) {
    assert.equal(editor.previewFurnitureShare(`nest-layout:${version}:airy`, 'original').status, 'version-mismatch')
  }
  for (const status of ['malformed', 'version-mismatch', 'unknown-layout']) assert.equal(editor.furnitureShareCommitId({ status }, 'original'), null)
  assert.equal(editor.furnitureShareCommitId({ status: 'conflict', currentId: 'original', layoutId: 'sofa' }, 'original'), null)
})

test('local layout bookmark stores only safe IDs and requires conflict-safe confirmation', () => {
  const values = new Map()
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) }
  const key = editor.FURNITURE_SAVE_KEY
  assert.equal(editor.previewFurnitureLocal(storage, 'airy', 'restore').status, 'empty')
  const save = editor.previewFurnitureLocal(storage, 'airy', 'save')
  assert.equal(save.status, 'ready')
  assert.deepEqual(editor.commitFurnitureLocal(storage, save, 'airy'), { status: 'applied' })
  assert.deepEqual([...values], [[key, 'nest-layout:1:airy']], 'only bounded canonical preset code is persisted')
  assert.equal(editor.previewFurnitureLocal(storage, 'airy', 'restore').status, 'current')
  const restore = editor.previewFurnitureLocal(storage, 'compact', 'restore')
  assert.equal(restore.status, 'ready')
  assert.equal(restore.layoutId, 'airy')
  assert.deepEqual(editor.commitFurnitureLocal(storage, restore, 'compact'), { status: 'applied', layoutId: 'airy' })
  assert.equal(editor.commitFurnitureLocal(storage, restore, 'original').status, 'stale')
  const changed = editor.previewFurnitureLocal(storage, 'original', 'restore')
  values.set(key, 'nest-layout:1:arch')
  assert.equal(editor.commitFurnitureLocal(storage, changed, 'original').status, 'stale', 'changed local value is never overwritten')
  const overwrite = editor.previewFurnitureLocal(storage, 'original', 'save')
  assert.deepEqual(editor.commitFurnitureLocal(storage, overwrite, 'original'), { status: 'applied' })
  assert.equal(values.get(key), 'nest-layout:1:original')
  const forget = editor.previewFurnitureLocal(storage, 'airy', 'forget')
  assert.deepEqual(editor.commitFurnitureLocal(storage, forget, 'airy'), { status: 'applied' })
  assert.equal(values.has(key), false)
  const defaults = editor.previewFurnitureLocal(storage, 'arch', 'defaults')
  assert.deepEqual(editor.commitFurnitureLocal(storage, defaults, 'arch'), { status: 'applied', layoutId: 'original' })
  assert.equal(editor.previewFurnitureLocal({ getItem: () => '{"selected":"sofa","position":[0,0,0]}' }, 'airy', 'restore').status, 'invalid')
  assert.equal(editor.previewFurnitureLocal({ getItem: () => 'nest-layout:1:future' }, 'airy', 'restore').status, 'invalid')
  assert.equal(editor.previewFurnitureLocal(null, 'airy', 'save').status, 'unavailable')
  assert.equal(editor.previewFurnitureLocal(null, 'airy', 'defaults').status, 'ready')
  assert.equal(editor.previewFurnitureLocal({ getItem() { throw Error('blocked') } }, 'airy', 'restore').status, 'unavailable')
  const throwing = { getItem: () => null, setItem() { throw Error('quota') }, removeItem() {} }
  assert.equal(editor.commitFurnitureLocal(throwing, editor.previewFurnitureLocal(throwing, 'airy', 'save'), 'airy').status, 'unavailable')
})

const filename = new URL('../src/components/NestFurnitureEditor.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor } = parse(source)
const script = compileScript(descriptor, { id: 'furniture-test' })
const furnitureTemplate = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'furniture-test', compilerOptions: { bindingMetadata: script.bindings } })
const compiled = ts.transpileModule(`${script.content}
${furnitureTemplate.code}`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
class TestMouseEvent extends Event {
  constructor(type = 'click', trusted = false) {
    super(type)
    if (trusted) Object.defineProperty(this, 'isTrusted', { value: true })
  }
}
const click = () => new TestMouseEvent('click', true)

function component(selected = 'original', disabled = false) {
  const module = { exports: {} }, events = [], mounted = [], cleanup = [], listeners = new Map()
  const values = new Map()
  const window = { localStorage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) } }
  const document = {
    hidden: false,
    addEventListener(name, callback) { listeners.set(name, callback) },
    removeEventListener(name, callback) { if (listeners.get(name) === callback) listeners.delete(name) },
  }
  const imports = { vue: { ...vue, useId: () => 'furniture-test',
    onMounted: callback => mounted.push(callback), onBeforeUnmount: callback => cleanup.push(callback),
  }, '@/nest/furniture-editor': editor, '@/nest/furniture-history': historyModule }
  const sharePanel = { open: true }
  vm.runInNewContext(compiled, { module, exports: module.exports, document, window, MouseEvent: TestMouseEvent,
    require(id) { assert.ok(id in imports, id); return imports[id] },
  })
  const props = vue.reactive({ selected, disabled })
  const scope = vue.effectScope()
  const result = scope.run(() => module.exports.default.setup(props, { expose() {}, emit: (...args) => events.push(args) }))
  const dispose = () => { cleanup.forEach(callback => callback()); scope.stop() }
  result.sharePanel.value = sharePanel
  function renderButtons() {
    const root = module.exports.render({}, [], props, vue.proxyRefs(result)), buttons = []
    function walk(node) {
      if (!node || typeof node !== 'object') return
      if (node.type === 'button') buttons.push(node)
      if (Array.isArray(node.children)) node.children.forEach(walk)
    }
    walk(root)
    return buttons
  }
  return { state: result, events, props, mounted, dispose, listeners, document, window, sharePanel, renderButtons }
}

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

test('layout history is bounded, allowlisted, and requires a trusted preview plus confirmed matching state', async () => {
  const control = component()
  try {
    const state = control.state
    state.choose('airy')
    control.props.selected = 'airy'
    await vue.nextTick()
    state.choose('compact')
    control.props.selected = 'compact'
    await vue.nextTick()
    assert.deepEqual(state.history.value.past, ['original', 'airy'])
    state.previewHistory('undo', new TestMouseEvent())
    state.previewHistory('undo', click())
    assert.equal(state.historyTarget.value, 'airy')
    state.applyHistory(new TestMouseEvent())
    assert.equal(state.history.value.current, 'compact')
    state.applyHistory(click())
    assert.deepEqual(control.events.slice(-1), [['select', 'airy']])
    control.props.selected = 'airy'
    await vue.nextTick()
    assert.deepEqual(state.history.value, { past: ['original'], current: 'airy', future: ['compact'] })
    state.previewHistory('redo', click())
    assert.equal(state.historyTarget.value, 'compact')
    control.props.selected = 'original'
    await vue.nextTick()
    assert.equal(state.historyPreview.value, null)
    assert.equal(state.history.value.past.length, 0)
    assert.equal(state.history.value.future.length, 0)
  } finally { control.dispose() }
  let history = historyModule.createFurnitureHistory('original')
  for (const id of ['airy', 'compact', 'arch', 'balanced', 'original', 'airy', 'compact', 'arch', 'balanced', 'original']) {
    history = historyModule.recordFurnitureHistory(history, id)
  }
  assert.equal(history.past.length, historyModule.FURNITURE_HISTORY_LIMIT)
  assert.equal(historyModule.recordFurnitureHistory(history, '__proto__'), history)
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

test('share import requires separate trusted preview/confirm and emits only existing select, never reset or arbitrary data', () => {
  const control = component()
  try {
    const state = control.state
    state.editShare({ target: { value: 'nest-layout:1:compact' } })
    state.applyShare(click())
    state.previewShare(new TestMouseEvent())
    state.previewShare(new TestMouseEvent('pointerdown', true))
    state.previewShare({ type: 'click', isTrusted: true })
    assert.equal(state.sharePreview.value, null)
    assert.deepEqual(control.events, [])
    state.previewShare(click())
    assert.equal(state.sharePreview.value.status, 'conflict')
    assert.match(state.shareMessage.value, /布局冲突.*原来位置.*紧凑相伴.*尚未采用/)
    assert.deepEqual(control.events, [], 'preview does not call the parent')
    state.applyShare(new TestMouseEvent())
    assert.deepEqual(control.events, [])
    state.applyShare(click())
    state.applyShare(click())
    assert.deepEqual(control.events, [['select', 'compact']])
    assert.equal(control.props.selected, 'original', 'parent remains owner')
    assert.equal(state.shareInput.value, '')
    assert.equal(state.sharePreview.value, null)
  } finally { control.dispose() }
})

test('local controls need a trusted preview and separate confirm; stale preview and disable cannot apply', () => {
  const control = component('compact')
  try {
    const state = control.state
    state.previewLocal('save', new TestMouseEvent())
    assert.equal(state.localPreview.value, null)
    state.previewLocal('save', click())
    assert.equal(state.localPreview.value.status, 'ready')
    assert.deepEqual(control.events, [])
    state.applyLocal(new TestMouseEvent())
    assert.equal(control.window.localStorage.getItem(editor.FURNITURE_SAVE_KEY), null)
    state.applyLocal(click())
    assert.equal(control.window.localStorage.getItem(editor.FURNITURE_SAVE_KEY), 'nest-layout:1:compact')
    state.previewLocal('restore', click())
    assert.equal(state.localPreview.value.status, 'current')
    control.window.localStorage.setItem(editor.FURNITURE_SAVE_KEY, 'nest-layout:1:airy')
    state.previewLocal('restore', click())
    assert.equal(state.localPreview.value.layoutId, 'airy')
    control.props.selected = 'original'
    state.applyLocal(click())
    assert.match(state.localNotice.value, /重新预演/)
    assert.deepEqual(control.events, [])
    control.props.selected = 'compact'
    state.previewLocal('restore', click())
    control.props.disabled = true
    state.applyLocal(click())
    assert.deepEqual(control.events, [])
    control.props.disabled = false
    control.props.selected = 'original'
    control.window.localStorage.setItem(editor.FURNITURE_SAVE_KEY, 'nest-layout:1:compact')
    state.previewLocal('restore', click())
    assert.equal(state.localPreview.value.layoutId, 'compact')
    state.applyLocal(click())
    assert.deepEqual(control.events, [['select', 'compact']])
    assert.equal(control.props.selected, 'original')
  } finally { control.dispose() }
})

test('share status distinguishes invalid, unknown, version mismatch and already-current codes without emitting', () => {
  const control = component('airy')
  try {
    for (const [code, status, message] of [
      ['{bad}', 'malformed', /格式无效/], ['nest-layout:2:airy', 'version-mismatch', /版本不兼容/],
      ['nest-layout:1:sofa', 'unknown-layout', /不在安全目录/], ['nest-layout:1:airy', 'current', /相同，无需采用/],
    ]) {
      control.state.editShare({ target: { value: code } })
      control.state.previewShare(click())
      assert.equal(control.state.sharePreview.value.status, status)
      assert.match(control.state.shareMessage.value, message)
      control.state.applyShare(click())
    }
    assert.deepEqual(control.events, [])
    assert.equal(control.state.shareCode.value, 'nest-layout:1:airy')
    control.props.selected = 'compact'
    assert.equal(control.state.shareCode.value, 'nest-layout:1:compact')
  } finally { control.dispose() }
})

test('share previews clear synchronously on selection, disabled, composition, input edits, reset, hidden, cancel and unmount', () => {
  const control = component('airy')
  const state = control.state
  const prepare = () => {
    state.editShare({ target: { value: 'nest-layout:1:compact' } })
    state.previewShare(click())
    assert.equal(state.sharePreview.value.status, 'conflict')
  }
  try {
    control.mounted.forEach(callback => callback())
    assert.equal(control.listeners.has('visibilitychange'), true)
    prepare()
    control.props.selected = 'original'
    state.applyShare(click())
    assert.equal(state.sharePreview.value, null)
    assert.deepEqual(control.events, [], 'a stale preview cannot overwrite a new parent state')
    prepare()
    control.props.disabled = true
    state.applyShare(click())
    state.previewShare(click())
    assert.equal(state.sharePreview.value, null)
    control.props.disabled = false
    prepare()
    state.startComposition()
    state.previewShare(click())
    state.applyShare(click())
    assert.equal(state.sharePreview.value, null)
    state.composing.value = false
    prepare()
    state.editShare({ target: { value: 'nest-layout:1:airy' } })
    state.applyShare(click())
    assert.equal(state.sharePreview.value, null)
    prepare()
    control.document.hidden = true
    state.applyShare(click())
    control.listeners.get('visibilitychange')()
    assert.equal(state.shareInput.value, '')
    assert.equal(state.sharePreview.value, null)
    control.document.hidden = false
    state.applyShare(click())
    assert.deepEqual(control.events, [])
    prepare()
    const escape = key({ key: 'Escape', keyCode: 27 })
    state.guardKeyboard(escape)
    assert.equal(escape.prevented, true)
    assert.equal(state.sharePreview.value, null)
    prepare()
    state.clearShare()
    assert.equal(state.sharePreview.value, null)
    prepare()
    state.choose('airy')
    assert.equal(state.sharePreview.value, null)
    assert.deepEqual(control.events, [['select', 'airy']])
    control.props.selected = 'airy'
    prepare()
    state.reset()
    assert.equal(state.sharePreview.value, null)
    assert.deepEqual(control.events, [['select', 'airy'], ['reset']], 'reset retains its independent original event')
    prepare()
    control.dispose()
    assert.equal(state.sharePreview.value, null)
    assert.equal(state.shareInput.value, '')
    assert.equal(control.listeners.size, 0)
  } finally { control.dispose() }
})

test('template compiles with honest visit-only copy, native ARIA controls, 44px targets and white SVG', () => {
  const result = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'furniture-test', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(source, /明确记住才写入本机/)
  assert.match(source, /data-furniture-share-export/)
  assert.match(source, /data-furniture-share-input/)
  assert.match(source, /data-furniture-share-preview/)
  assert.match(source, /data-furniture-share-apply/)
  assert.match(source, /确认替换为/)
  assert.match(source, /分享码仅含版本和布局名/)
  assert.doesNotMatch(source, /navigator\.clipboard|writeText\(|fetch\(|sessionStorage/)
  assert.match(readFileSync(new URL('../src/nest/furniture-editor.ts', import.meta.url), 'utf8'), /FURNITURE_SHARE_MAX_LENGTH/)
  assert.match(source, /只调整已解锁并摆放的三件墙饰/)
  assert.match(source, /默认不自动摆放/)
  assert.match(source, /aria-pressed/)
  assert.match(source, /role="group"/)
  assert.match(source, /@keydown="guardKeyboard"/)
  assert.match(source, /@keyup="guardKeyboard"/)
  assert.match(source, /@compositionstart.stop/)
  assert.match(source, /type="button"/)
  assert.match(descriptor.styles[0].content, /min-width: 44px; min-height: 44px/)
  assert.match(descriptor.styles[0].content, /stroke: #fff/)
  assert.match(source, /data-local-action/)
  assert.match(source, /data-local-layout-confirm/)
  assert.match(source, /预演本机布局/)
  assert.doesNotMatch(source, /sessionStorage|fetch\(|telemetry|Teleport|setInterval|setTimeout/)
  assert.match(source, /window\.localStorage/)
  const helper = readFileSync(new URL('../src/nest/furniture-editor.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(helper, /localStorage|sessionStorage|fetch\(|Date\(|setInterval|setTimeout/)
  assert.match(helper, /FURNITURE_SAVE_KEY/)
})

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

test('favorites accept only bounded unique allowlisted IDs and detect stale writes', () => {
  const values=new Map(), storage={ getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k) }
  assert.deepEqual(editor.readFurnitureFavorites(storage),[])
  assert.equal(editor.updateFurnitureFavorite(storage,[], 'arch'),true)
  assert.deepEqual(editor.readFurnitureFavorites(storage),['arch'])
  assert.equal(editor.updateFurnitureFavorite(storage,[], 'airy'),false)
  assert.equal(editor.updateFurnitureFavorite(storage,['arch'], '__proto__'),false)
  assert.equal(editor.updateFurnitureFavorite(storage,['arch'], 'arch',true),true)
  for(const raw of ['x',JSON.stringify({version:1,ids:['arch','arch']}),JSON.stringify({version:1,ids:['evil']}),JSON.stringify({version:1,ids:[],coordinates:[]}), 'x'.repeat(201)]) {
    values.set(editor.FURNITURE_FAVORITES_KEY,raw)
    assert.equal(editor.readFurnitureFavorites(storage),null)
    assert.equal(editor.updateFurnitureFavorite(storage,[], 'original'),false)
  }
})
test('recent safe share previews are bounded, deduplicated, trusted and lifecycle-local', () => {
  const c = component()
  try {
    const state = c.state
    c.mounted.forEach(callback => callback())
    const preview = code => {
      state.editShare({ target: { value: code } })
      state.previewShare(click())
    }
    assert.equal(state.recentShares.value.length, 0)
    for (const id of ['airy', 'compact', 'arch', 'balanced', 'original']) preview(editor.createFurnitureShareCode(id))
    assert.deepEqual([...state.recentShares.value], ['original', 'balanced', 'arch', 'compact'])
    preview(editor.createFurnitureShareCode('arch'))
    assert.deepEqual([...state.recentShares.value], ['arch', 'original', 'balanced', 'compact'])
    for (const code of ['{bad}', 'nest-layout:2:airy', 'nest-layout:1:sofa']) preview(code)
    assert.deepEqual([...state.recentShares.value], ['arch', 'original', 'balanced', 'compact'])
    assert.equal(state.shareInput.value, 'nest-layout:1:sofa', 'raw caller code remains only in the active input, not history')
    const staleRemove = state.manageRecentShare('remove', 'arch')
    staleRemove(new TestMouseEvent())
    assert.equal(state.recentShares.value[0], 'arch')
    const repreview = state.manageRecentShare('preview', 'compact')
    repreview(click())
    assert.equal(state.shareInput.value, editor.createFurnitureShareCode('compact'))
    assert.equal(state.sharePreview.value.status, 'conflict')
    assert.deepEqual([...state.recentShares.value], ['compact', 'arch', 'original', 'balanced'])
    state.manageRecentShare('remove', 'arch')(click())
    assert.deepEqual([...state.recentShares.value], ['compact', 'original', 'balanced'])
    const detachedClear = state.manageRecentShare('clear')
    state.editShare({ target: { value: 'nest-layout:1:airy' } })
    detachedClear(click())
    assert.equal(state.recentShares.value.length, 3, 'stale management callbacks cannot mutate updated state')
    const clear = state.manageRecentShare('clear')
    clear(new TestMouseEvent())
    assert.equal(state.recentShares.value.length, 3, 'synthetic clear is ignored')
    clear(click())
    assert.equal(state.recentShares.value.length, 0)
    state.sharePanel.value.open = false
    state.sharePanelChanged({ target: state.sharePanel.value })
    assert.equal(state.recentShares.value.length, 0)
    state.sharePanel.value.open = true
    preview(editor.createFurnitureShareCode('airy'))
    assert.deepEqual([...state.recentShares.value], ['airy'])
    c.document.hidden = true
    c.listeners.get('visibilitychange')()
    assert.equal(state.recentShares.value.length, 0)
    c.document.hidden = false
    preview(editor.createFurnitureShareCode('balanced'))
    assert.deepEqual([...state.recentShares.value], ['balanced'])
    c.props.disabled = true
    assert.equal(state.recentShares.value.length, 0)
  } finally { c.dispose() }
})

test('rendered share managers re-preview without applying and retire across input, hide, external selection and unmount', async () => {
  const c = component()
  const { state } = c
  c.mounted.forEach(callback => callback())
  const button = (key, value) => c.renderButtons().find(node => value === undefined ? key in (node.props ?? {}) : node.props?.[key] === value).props.onClick
  const preview = id => {
    state.editShare({ target: { value: `nest-layout:1:${id}` } })
    button('data-furniture-share-preview')(click())
  }
  try {
    preview('arch')
    preview('airy')
    const saved = state.recentShares.value
    assert.ok(Object.isFrozen(saved) && saved.every(editor.isFurnitureLayoutId))
    const again = button('data-recent-share-preview', 'arch')
    for (const event of [new TestMouseEvent(), new TestMouseEvent('keydown', true), { type: 'click', isTrusted: true }]) again(event)
    c.document.hidden = true; again(click()); c.document.hidden = false
    state.composing.value = true; again(click()); state.composing.value = false
    state.sharePanel.value.open = false; again(click()); state.sharePanel.value.open = true
    assert.equal(state.recentShares.value, saved)
    again(click())
    assert.equal(state.shareInput.value, 'nest-layout:1:arch')
    assert.equal(state.sharePreview.value.layoutId, 'arch')
    assert.deepEqual([...state.recentShares.value], ['arch', 'airy'])
    assert.deepEqual(c.events, [], 're-preview never applies a layout')
    const remove = button('data-recent-share-remove', 'airy')
    remove(click()); remove(click())
    assert.deepEqual([...state.recentShares.value], ['arch'])
    const staleClear = button('data-recent-share-clear')
    preview('compact')
    staleClear(click())
    assert.deepEqual([...state.recentShares.value], ['compact', 'arch'])
    state.applyShare(click())
    c.props.selected = 'compact'
    await vue.nextTick()
    assert.deepEqual([...state.recentShares.value], ['compact', 'arch'], 'accepted internal import remains in this visit list')
    c.props.selected = 'balanced'
    assert.equal(state.recentShares.value.length, 0, 'external selection clears management')
    preview('airy')
    const stale = button('data-recent-share-preview', 'airy')
    state.sharePanel.value.open = false
    state.sharePanelChanged({ target: state.sharePanel.value })
    state.sharePanel.value.open = true
    stale(click())
    assert.equal(state.recentShares.value.length, 0)
    preview('original')
    const staleImport = button('data-furniture-share-preview')
    c.dispose()
    stale(click()); staleImport(click()); state.previewShare(click())
    assert.equal(state.recentShares.value.length, 0)
    assert.equal(c.window.localStorage.getItem(editor.FURNITURE_SAVE_KEY), null)
    assert.equal(c.window.localStorage.getItem(editor.FURNITURE_FAVORITES_KEY), null)
  } finally { c.dispose() }
})

test('favorites component reads explicitly, previews without adopting and confirms removal', () => {
  const c=component()
  assert.equal(c.state.favorites.value,null)
  c.state.loadFavorites(new TestMouseEvent('click',false)); assert.equal(c.state.favorites.value,null)
  c.state.loadFavorites(click()); c.state.changeFavorite(click())
  assert.deepEqual([...c.state.favorites.value],['original'])
  c.props.selected='airy'
  c.state.previewFavorite('original')(click())
  assert.equal(c.events.length,0)
  assert.equal(c.state.sharePreview.value.status,'conflict')
  c.state.applyShare(click()); assert.deepEqual(c.events,[['select','original']])
  c.state.changeFavorite(click(),'original'); assert.equal(c.state.favorites.value.length,1)
  c.document.hidden=true
  c.state.changeFavorite(click(),'original'); assert.equal(c.state.favorites.value.length,1)
  c.document.hidden=false
  c.state.changeFavorite(click(),'original'); assert.equal(c.state.favorites.value.length,0)
  c.dispose()
})
