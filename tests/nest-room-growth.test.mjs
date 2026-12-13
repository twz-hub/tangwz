import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as THREE from 'three'
import * as growth from '../src/nest/room-growth.ts'
import { createRoomGrowthDecor, applyRoomGrowthDecor } from '../src/nest/room-growth-decor.ts'
import { TrackedResources } from '../src/nest/resource-manager.ts'

const all = () => growth.ROOM_GROWTH_INTERACTIONS.reduce(growth.recordRoomGrowthInteraction, growth.createRoomGrowthState())

test('growth parser rejects corrupt, oversized, unversioned and unbounded envelopes', () => {
  for (const raw of [null, undefined, '', '{', 'null', 'true', '[]', '{}',
    JSON.stringify({ version: 2, interactions: ['cat'], selected: [] }),
    JSON.stringify({ version: 1, interactions: 'cat', selected: [] }),
    JSON.stringify({ version: 1, interactions: Array(9).fill('cat'), selected: [] }),
    JSON.stringify({ version: 1, interactions: [], selected: Array(4).fill('wall-sprig') }),
    ' '.repeat(growth.ROOM_GROWTH_MAX_BYTES + 1)]) {
    assert.deepEqual(growth.parseRoomGrowth(raw), growth.createRoomGrowthState())
  }
})

test('stored state is allowlisted, deduplicated, bounded and never unlocks by selected ids alone', () => {
  const parsed = growth.parseRoomGrowth(JSON.stringify({ version: 1,
    interactions: ['tea', 'cat', 'tea', '<script>', { kind: 'lamp' }],
    selected: ['woven-banner', 'wall-sprig', 'wall-sprig'], private: 'do not retain' }))
  assert.deepEqual(parsed, { version: 1, interactions: ['cat', 'tea'], selected: ['wall-sprig'] })
  const locked = growth.parseRoomGrowth('{"version":1,"interactions":[],"selected":["woven-banner"]}')
  assert.deepEqual(locked.selected, [])
  const encoded = growth.serializeRoomGrowth({ ...all(), revision: 123, token: 'never save this' })
  assert.ok(encoded.length < growth.ROOM_GROWTH_MAX_BYTES)
  assert.doesNotMatch(encoded, /revision|token|never save/)
  assert.deepEqual(growth.parseRoomGrowth(encoded), all())
})

test('only distinct actual interaction kinds advance finite progress, repeats and unknown actions do nothing', () => {
  let state = growth.createRoomGrowthState()
  for (const kind of [null, undefined, 1, {}, 'visitor', 'wand', 'book', 'tv']) {
    assert.equal(growth.recordRoomGrowthInteraction(state, kind), state)
  }
  for (const [index, kind] of growth.ROOM_GROWTH_INTERACTIONS.entries()) {
    const previous = structuredClone(state)
    const next = growth.recordRoomGrowthInteraction(state, kind)
    assert.deepEqual(state, previous, 'pure update does not mutate prior state')
    state = next
    assert.equal(state.interactions.length, index + 1)
    for (let n = 0; n < 100; n++) assert.equal(growth.recordRoomGrowthInteraction(state, kind), state)
  }
  assert.equal(state.interactions.length, 8)
  assert.deepEqual(growth.unlockedRoomGrowthIds(state), ['wall-sprig', 'keepsake-shelf', 'woven-banner'])
})

test('new unlocks auto-select once; hidden choices survive subsequent unlocks and serialized reloads', () => {
  let state = growth.recordRoomGrowthInteraction(growth.createRoomGrowthState(), 'cat')
  assert.deepEqual(state.selected, [])
  assert.equal(growth.toggleRoomGrowthDecoration(state, 'wall-sprig'), state)
  state = growth.recordRoomGrowthInteraction(state, 'tea')
  assert.deepEqual(state.selected, ['wall-sprig'])
  state = growth.toggleRoomGrowthDecoration(state, 'wall-sprig')
  state = growth.recordRoomGrowthInteraction(state, 'curtain')
  state = growth.recordRoomGrowthInteraction(state, 'art')
  assert.deepEqual(state.selected, ['keepsake-shelf'])
  state = growth.parseRoomGrowth(growth.serializeRoomGrowth(state))
  assert.deepEqual(state.selected, ['keepsake-shelf'])
  assert.equal(growth.toggleRoomGrowthDecoration(state, 'unknown'), state)
  state = growth.toggleRoomGrowthDecoration(state, 'wall-sprig')
  assert.deepEqual(state.selected, ['wall-sprig', 'keepsake-shelf'])
  assert.deepEqual(growth.unlockedRoomGrowthIds(state), ['wall-sprig', 'keepsake-shelf'])
})

test('storage-disabled callers retain state for the current visit without any ambient storage dependency', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw Error('disabled') } })
  try {
    let state = growth.parseRoomGrowth(null)
    state = growth.recordRoomGrowthInteraction(state, 'cat')
    state = growth.recordRoomGrowthInteraction(state, 'tea')
    assert.deepEqual(state.selected, ['wall-sprig'])
    assert.equal(typeof growth.serializeRoomGrowth(state), 'string')
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  }
})

test('growth geometry is small upper-wall-only, unpickable, independently allocated and applies visibility idempotently', () => {
  const decor = createRoomGrowthDecor(), other = createRoomGrowthDecor()
  const resources = new TrackedResources(), otherResources = new TrackedResources()
  resources.track(decor.group)
  otherResources.track(other.group)
  let meshCount = 0
  assert.equal(applyRoomGrowthDecor(decor, []), false)
  assert.equal(applyRoomGrowthDecor(decor, ['unknown']), false)
  assert.equal(applyRoomGrowthDecor(decor, ['wall-sprig', 'wall-sprig']), true)
  assert.equal(applyRoomGrowthDecor(decor, ['wall-sprig']), false)
  for (const [id, item] of Object.entries(decor.items)) {
    assert.equal(item.visible, id === 'wall-sprig')
    const bounds = new THREE.Box3().setFromObject(item)
    assert.ok(bounds.min.x > -3.99 && bounds.max.x < -3.74, `${id} stays close to left wall`)
    assert.ok(bounds.min.y > 2.1 && bounds.max.y < 2.8, `${id} has no walking/collision footprint`)
    assert.ok(bounds.min.z > -2.1 && bounds.max.z < 0.3, `${id} stays clear of bookshelf and fireplace`)
  }
  const seen = new Map()
  decor.group.traverse(object => {
    assert.equal(object.userData.kind, undefined)
    assert.equal(object.userData.interactive, undefined)
    assert.equal(object.userData.dynamic, true)
    if (!(object instanceof THREE.Mesh)) return
    meshCount++
    const hits = []
    object.raycast(new THREE.Raycaster(), hits)
    assert.deepEqual(hits, [])
    const peer = []
    other.group.traverse(value => { if (value instanceof THREE.Mesh) peer.push(value) })
    assert.ok(peer.every(value => value.geometry !== object.geometry && value.material !== object.material))
    for (const resource of [object.geometry, object.material]) {
      if (seen.has(resource)) continue
      seen.set(resource, 0)
      resource.addEventListener('dispose', () => seen.set(resource, seen.get(resource) + 1))
    }
  })
  assert.equal(meshCount, 9, 'merge compatible materials per keepsake: 19 source meshes become 9 draws')
  assert.deepEqual(Object.values(decor.items).map(item => item.children.length), [2, 4, 3])
  assert.equal(resources.getStats().textures, 0)
  resources.dispose()
  resources.dispose()
  assert.ok([...seen.values()].every(value => value === 1))
  otherResources.dispose()
})

test('merged sprig vertices and normals exactly match original transformed leaves', () => {
  const decor = createRoomGrowthDecor()
  const merged = decor.items['wall-sprig'].children.find(child => child.material.color.getHex() === 0x789581).geometry
  const expectedPositions = [], expectedNormals = []
  const source = new THREE.SphereGeometry(1, 8, 6)
  for (const [x, y, angle] of [[-0.075, -0.11, -0.7], [0.075, -0.025, 0.7], [-0.075, 0.07, -0.7], [0.05, 0.16, 0.6]]) {
    const pose = new THREE.Object3D()
    pose.position.set(x, y, 0.035)
    pose.scale.set(0.045, 0.105, 0.025)
    pose.rotation.z = angle
    pose.updateMatrix()
    const geometry = source.clone().applyMatrix4(pose.matrix)
    expectedPositions.push(...geometry.getAttribute('position').array)
    expectedNormals.push(...geometry.getAttribute('normal').array)
    geometry.dispose()
  }
  assert.deepEqual([...merged.getAttribute('position').array], expectedPositions)
  assert.deepEqual([...merged.getAttribute('normal').array], expectedNormals)
  source.dispose()
  const tracked = new TrackedResources()
  tracked.track(decor.group)
  tracked.dispose()
})

const filename = new URL('../src/components/NestRoomGrowth.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor } = parse(source)
const script = compileScript(descriptor, { id: 'growth-test' })
const compiled = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
function component(state, disabled = false) {
  const module = { exports: {} }, events = []
  const imports = { vue: { ...vue, useId: () => 'growth-test' }, '@/nest/room-growth': growth }
  vm.runInNewContext(compiled, { module, exports: module.exports,
    require(id) { assert.ok(id in imports, id); return imports[id] },
  })
  const result = module.exports.default.setup({ state, disabled, storageAvailable: false }, { expose() {}, emit: (...args) => events.push(args) })
  return { state: result, events }
}

test('compiled inline control emits only unlocked choices, has bounded progress and never mutates props', () => {
  const original = all(), snapshot = structuredClone(original)
  const control = component(original)
  control.state.toggle('wall-sprig')
  assert.deepEqual(control.events, [['toggle', 'wall-sprig']])
  assert.deepEqual(original, snapshot)
  assert.equal(control.state.count.value, 8)
  const locked = component(growth.createRoomGrowthState())
  locked.state.toggle('wall-sprig')
  assert.deepEqual(locked.events, [])
  const disabled = component(all(), true)
  disabled.state.toggle('wall-sprig')
  assert.deepEqual(disabled.events, [])
})

test('growth template compiles with honest local-only copy, pressed/disabled states and 44px white SVG controls', () => {
  const result = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'growth-test', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(source, /只保存在当前浏览器，不上传、不同步/)
  assert.match(source, /仅本页会话保留/)
  assert.match(source, /每种互动只记一次/)
  assert.match(source, /aria-pressed/)
  assert.match(source, /aria-live="polite"/)
  assert.match(descriptor.styles[0].content, /min-height: 44px/)
  assert.match(descriptor.styles[0].content, /stroke: #fff/)
  assert.doesNotMatch(source, /localStorage|sessionStorage|fetch\(|telemetry|Teleport|dialog|onMounted|onUnmounted|v-html/)
})
