import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as THREE from 'three'
import { createRoomFestivals } from '../src/nest/room-festivals.ts'
import * as festivalGuide from '../src/nest/room-festival-guide.ts'
import { TrackedResources } from '../src/nest/resource-manager.ts'
import { batchStaticMeshes } from '../src/nest/batch-static.ts'

const filename = new URL('../src/components/NestRoomFestivals.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor } = parse(source)
const script = compileScript(descriptor, { id: 'room-festivals-test', inlineTemplate: true })
const compiled = ts.transpileModule(script.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

class TestMouseEvent {
  constructor(type = 'click', isTrusted = true) { this.type = type; this.isTrusted = isTrusted }
}

function component(initialSelected = 'none', copies = 1) {
  const node = (type, text = '') => ({ type, text, children: [], props: {}, parent: null })
  const root = node('root')
  const renderer = vue.createRenderer({
    createElement: type => node(type),
    createText: text => node('#text', text),
    createComment: text => node('#comment', text),
    setText(value, text) { value.text = text },
    setElementText(value, text) { value.text = text; value.children = [] },
    parentNode: value => value.parent,
    nextSibling(value) {
      const siblings = value.parent?.children ?? []
      return siblings[siblings.indexOf(value) + 1] ?? null
    },
    patchProp(value, key, _previous, next) { value.props[key] = next },
    insert(value, parent, anchor = null) {
      if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1)
      value.parent = parent
      const index = anchor ? parent.children.indexOf(anchor) : -1
      if (index < 0) parent.children.push(value)
      else parent.children.splice(index, 0, value)
    },
    remove(value) {
      if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1)
      value.parent = null
    },
  })
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    MouseEvent: TestMouseEvent,
    document: { hidden: false, addEventListener() {}, removeEventListener() {} },
    require(id) {
      if (id === 'vue') return vue
      if (id === '@/nest/room-festival-guide') return festivalGuide
      assert.fail(`Unexpected RoomFestivals dependency ${id}`)
    },
  })
  const events = []
  let selected = initialSelected
  const Host = vue.defineComponent({
    props: ['selected'],
    setup(props) {
      return () => vue.h('div', Array.from({ length: copies }, (_, key) =>
        vue.h(module.exports.default, {
          key,
          selected: props.selected,
          onSelect: value => events.push(value),
        }),
      ))
    },
  })
  const render = () => renderer.render(vue.h(Host, { selected }), root)
  const all = () => {
    const result = []
    const walk = value => { result.push(value); value.children.forEach(walk) }
    walk(root)
    return result
  }
  const options = () => all().filter(value => value.props['data-room-festival'] !== undefined)
  render()
  return {
    all, options, events,
    select(value) { selected = value; render() },
    unmount() { renderer.render(null, root) },
  }
}

test('festival motifs are bounded, hidden by default, unlit, noninteractive and isolated from room contents', () => {
  const decor = createRoomFestivals()
  decor.group.updateMatrixWorld(true)
  assert.equal(decor.group.name, 'nest-room-festivals')
  assert.equal(decor.group.userData.dynamic, true)
  assert.equal(decor.group.children.length, 2)
  assert.ok(decor.group.children.every(theme => theme.visible === false))

  for (const theme of decor.group.children) {
    assert.equal(theme.userData.dynamic, true)
    assert.equal(theme.children.length, 1, 'vertex colors preserve the motif in one draw')
    assert.equal(theme.children[0].material.vertexColors, true)
    const colors = theme.children[0].geometry.getAttribute('color')
    const palette = new Set(Array.from({ length: colors.count }, (_, index) => [colors.getX(index), colors.getY(index), colors.getZ(index)].join(',')))
    assert.equal(palette.size, 3, 'all three motif colors are retained')
    const bounds = new THREE.Box3().setFromObject(theme)
    assert.ok(bounds.min.x > 1.15 && bounds.max.x < 1.7, 'stays between the wall clock and window')
    assert.ok(bounds.min.y > 2.2 && bounds.max.y < 2.85, 'stays high above floor furnishings and below ceiling trim')
    assert.ok(bounds.min.z > -2.99 && bounds.max.z < -2.82, 'sits just in front of the back wall')
    theme.traverse(object => {
      assert.equal(object.userData.kind, undefined)
      assert.equal(object.userData.interactive, undefined)
      assert.equal(object.userData.dynamic, true)
      assert.equal(object.isLight, undefined)
      if (!(object instanceof THREE.Mesh)) return
      assert.equal(object.castShadow, false)
      assert.equal(object.receiveShadow, false)
      assert.ok(object.material instanceof THREE.MeshBasicMaterial, 'motifs do not depend on room lighting')
      assert.equal(object.material.transparent, false)
      assert.equal(object.material.side, THREE.DoubleSide)
      assert.ok(!Object.values(object.material).some(value => value instanceof THREE.Texture))
      for (const attribute of Object.values(object.geometry.attributes)) {
        assert.ok([...attribute.array].every(Number.isFinite), 'all geometry attributes remain finite')
        assert.equal(attribute.count, object.geometry.getAttribute('position').count)
      }
      assert.ok([...object.geometry.index.array].every(index => index < object.geometry.getAttribute('position').count))
      const hits = []
      object.raycast(new THREE.Raycaster(), hits)
      assert.deepEqual(hits, [])
    })
  }

  const wallWindow = { minX: 2.55 - 1.15 / 2, maxX: 2.55 + 1.15 / 2 }
  const occupiedShelfWall = -3.66
  for (const theme of decor.group.children) {
    const bounds = new THREE.Box3().setFromObject(theme)
    assert.ok(bounds.max.x < wallWindow.minX)
    assert.ok(Math.abs(bounds.min.x - occupiedShelfWall) > 4)
  }
  const resources = new TrackedResources()
  resources.track(decor.group)
  resources.dispose()
})

test('spring blossom and winter snow crystal keep distinct measured silhouettes', () => {
  const decor = createRoomFestivals()
  const spring = decor.group.children.find(theme => theme.name.endsWith('spring'))
  const winter = decor.group.children.find(theme => theme.name.endsWith('winter'))
  const springSize = new THREE.Box3().setFromBufferAttribute(spring.children[0].geometry.getAttribute('position')).getSize(new THREE.Vector3())
  const winterSize = new THREE.Box3().setFromBufferAttribute(winter.children[0].geometry.getAttribute('position')).getSize(new THREE.Vector3())
  assert.ok(springSize.x > 0.34 && springSize.x < 0.37, `spring blossom width ${springSize.x}`)
  assert.ok(springSize.y > 0.51 && springSize.y < 0.55, `spring sprig height ${springSize.y}`)
  const projectedWidth = 0.42 * Math.sin(Math.PI / 3) + 0.022 * Math.cos(Math.PI / 3)
  assert.ok(Math.abs(winterSize.x - projectedWidth) < 1e-6, `winter crystal width ${winterSize.x}`)
  assert.ok(Math.abs(winterSize.y - 0.42) < 1e-6, `winter crystal height ${winterSize.y}`)
  const springPositions = spring.children[0].geometry.getAttribute('position')
  const points = Array.from({ length: springPositions.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(springPositions, i))
  for (let index = 0; index < 6; index++) {
    const angle = index * Math.PI / 3
    const tip = new THREE.Vector3(-Math.sin(angle) * 0.2, 0.039 + Math.cos(angle) * 0.2, 0)
    assert.ok(points.some(point => point.distanceTo(tip) < 1e-6), 'six petals reach outwards from the raised center')
  }
  assert.ok(points.some(point => point.z > 0.045 && Math.hypot(point.x, point.y - 0.039) < 0.03))
  assert.ok(points.some(point => point.x < -0.13 && point.y < -0.1), 'left leaf')
  assert.ok(points.some(point => point.x > 0.1 && point.y < -0.18), 'lower right leaf')

  const resources = new TrackedResources()
  resources.track(decor.group)
  resources.dispose()
})

test('winter branches are balanced across all six snowflake rays', () => {
  const decor = createRoomFestivals()
  const winter = decor.group.children.find(theme => theme.name.endsWith('winter'))
  const branches = winter.children[0].geometry.getAttribute('position')
  const centers = []
  const bar = new THREE.BoxGeometry()
  const verticesPerBar = bar.getAttribute('position').count
  bar.dispose()
  // Construction order is one main arm then four branches for each of three arms.
  for (let arm = 0; arm < 3; arm++) for (let branch = 1; branch <= 4; branch++) {
    const offset = (arm * 5 + branch) * verticesPerBar
    const bounds = new THREE.Box3()
    for (let vertex = offset; vertex < offset + verticesPerBar; vertex++) {
      bounds.expandByPoint(new THREE.Vector3().fromBufferAttribute(branches, vertex))
    }
    centers.push(bounds.getCenter(new THREE.Vector3()))
  }
  assert.equal(centers.length, 12, 'each of six rays has two side branches')
  for (const center of centers) {
    assert.ok(centers.some(peer => Math.hypot(center.x + peer.x, center.y + peer.y) < 1e-6), 'every branch has an opposite counterpart')
  }
  for (let ray = 0; ray < 6; ray++) {
    const angle = ray * Math.PI / 3
    const expected = new THREE.Vector3(-Math.sin(angle) * 0.13, Math.cos(angle) * 0.13, 0.004)
    assert.equal(centers.filter(center => center.distanceTo(expected) < 1e-6).length, 2, 'both branches meet the actual rotated arm')
  }
  const resources = new TrackedResources()
  resources.track(decor.group)
  resources.dispose()
})

test('component instances retain distinct accessible heading associations', () => {
  const c = component('none', 2)
  const sections = c.all().filter(value => value.type === 'section')
  const headings = c.all().filter(value => value.type === 'h3')
  assert.equal(new Set(headings.map(value => value.props.id)).size, 2, headings.map(value => value.props.id).join(','))
  for (const section of sections) {
    const heading = section.children.find(value => value.type === 'div').children.find(value => value.type === 'h3')
    assert.equal(section.props['aria-labelledby'], heading.props.id)
  }
  c.unmount()
})

test('selection only toggles existing theme groups and repeated switches retain resource identities', () => {
  const decor = createRoomFestivals()
  const resources = new TrackedResources()
  resources.track(decor.group)
  const firstStats = resources.getStats()
  const identities = decor.group.children.flatMap(theme => theme.children.flatMap(mesh => [mesh.geometry, mesh.material]))
  const spring = decor.group.children.find(theme => theme.name.endsWith('spring'))
  const winter = decor.group.children.find(theme => theme.name.endsWith('winter'))
  assert.ok(spring && winter)
  assert.deepEqual(firstStats, { geometries: 2, materials: 2, textures: 0 })
  assert.equal(decor.setSelected('none'), false)
  assert.equal(decor.setSelected('spring'), true)
  assert.equal(spring.visible, true)
  assert.equal(winter.visible, false)
  assert.equal(decor.setSelected('spring'), false)
  assert.equal(decor.setSelected('winter'), true)
  assert.equal(spring.visible, false)
  assert.equal(winter.visible, true)
  assert.equal(decor.setSelected('none'), true)
  assert.equal(spring.visible, false)
  assert.equal(winter.visible, false)
  assert.equal(decor.setSelected('invalid'), false)
  const room = new THREE.Group()
  room.add(decor.group)
  room.updateMatrixWorld(true)
  const transforms = decor.group.children.map(theme => theme.matrix.clone())
  for (let cycle = 0; cycle < 100; cycle++) {
    for (const value of ['spring', 'winter', 'none']) {
      assert.equal(decor.setSelected(value), true)
      assert.equal(decor.setSelected(value), false)
      assert.deepEqual(decor.group.children.map(theme => theme.visible), [value === 'spring', value === 'winter'])
      assert.equal(batchStaticMeshes(room), 0, 'dynamic motifs never enter room static batches, even when visible')
    }
  }
  assert.deepEqual(decor.group.children.map(theme => theme.matrix), transforms, 'switching never moves the wall motifs')
  decor.setSelected('winter')
  assert.equal(decor.setSelected('invalid'), true)
  assert.ok(decor.group.children.every(theme => !theme.visible))
  assert.equal(decor.setSelected('invalid'), false)
  resources.track(room)
  assert.deepEqual(resources.getStats(), firstStats)
  assert.deepEqual(decor.group.children.flatMap(theme => theme.children.flatMap(mesh => [mesh.geometry, mesh.material])), identities)

  const disposed = new Map()
  for (const resource of new Set(identities)) {
    disposed.set(resource, 0)
    resource.addEventListener('dispose', () => disposed.set(resource, disposed.get(resource) + 1))
  }
  resources.dispose()
  resources.dispose()
  assert.ok([...disposed.values()].every(count => count === 1))
})

test('separate festival builds own independent Three geometries and materials', () => {
  const first = createRoomFestivals()
  const second = createRoomFestivals()
  const firstResources = new Set()
  first.group.traverse(object => {
    if (object instanceof THREE.Mesh) {
      firstResources.add(object.geometry)
      firstResources.add(object.material)
    }
  })
  second.group.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return
    assert.ok(!firstResources.has(object.geometry))
    assert.ok(!firstResources.has(object.material))
  })
  const a = new TrackedResources(), b = new TrackedResources()
  a.track(first.group); b.track(second.group)
  a.dispose(); b.dispose()
})

test('actual Vue component renders accessible native choices and emits selected values without internal state', async () => {
  const c = component()
  const initial = c.options()
  assert.equal(initial.length, 3)
  assert.ok(initial.every(button => button.type === 'button' && button.props.type === 'button'))
  assert.deepEqual(initial.map(button => button.props['aria-pressed']), [true, false, false])
  assert.ok(initial.every(button => button.props['aria-label'].length > 0))
  assert.ok(initial.every(button => button.props.tabindex === undefined && !button.props.disabled), 'native buttons remain in sequential keyboard focus')
  assert.ok(c.all().filter(value => value.type === 'svg').every(value => value.props['aria-hidden'] === 'true'))
  assert.match(c.all().map(value => value.text).join(' '), /手动选择的小装饰，不代表真实节假日日历/)
  const initialChecklist = c.all().find(value => value.props['data-room-festival-checklist'] !== undefined)
  assert.match(initialChecklist.children[0].text, /无装饰 → 无装饰/)
  assert.match(initialChecklist.children[0].text, /主题相同，不执行变更/)
  assert.match(initialChecklist.children[0].text, /前置条件满足 1\/2/)
  assert.match(initialChecklist.children[0].text, /仍需可信点击确认，不代表已应用/)

  initial[1].props.onClick(new TestMouseEvent())
  await vue.nextTick()
  assert.deepEqual(c.events, [], 'a theme preview does not change the parent selection')
  assert.ok(c.all().some(value => value.props['data-room-festival-apply'] !== undefined))
  assert.deepEqual(c.options().map(button => button.props['aria-pressed']), [true, false, false], 'controlled prop remains authoritative while previewing')
  c.all().find(value => value.props['data-room-festival-apply'] !== undefined).props.onClick(new TestMouseEvent())
  await vue.nextTick()
  assert.deepEqual(c.events, ['spring'])
  c.select('spring')
  assert.deepEqual(c.options().map(button => button.props['aria-pressed']), [false, true, false])
  c.options()[2].props.onClick(new TestMouseEvent())
  await vue.nextTick()
  assert.deepEqual(c.events, ['spring'], 'winter remains a preview until explicit apply')
  c.all().find(value => value.props['data-room-festival-apply'] !== undefined).props.onClick(new TestMouseEvent())
  await vue.nextTick()
  assert.deepEqual(c.events, ['spring', 'winter'])
  c.select('winter')
  assert.deepEqual(c.options().map(button => button.props['aria-pressed']), [false, false, true])
  c.options()[0].props.onClick(new TestMouseEvent())
  await vue.nextTick()
  assert.deepEqual(c.events, ['spring', 'winter'])
  c.all().find(value => value.props['data-room-festival-apply'] !== undefined).props.onClick(new TestMouseEvent())
  await vue.nextTick()
  assert.deepEqual(c.events, ['spring', 'winter', 'none'])
  c.unmount()
})

test('template and controls remain keyboard native, white-SVG, bounded and free of side effects', () => {
  const result = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'room-festivals-test', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(source, /role="group"/)
  assert.match(source, /aria-pressed/)
  assert.match(descriptor.styles[0].content, /min-height: 44px/)
  assert.match(descriptor.styles[0].content, /stroke: #fff/)
  assert.doesNotMatch(source, /<select|<input|emoji|localStorage|sessionStorage|fetch\(|sendBeacon|https?:\/\/|Date\.now|setInterval|setTimeout/)
})
