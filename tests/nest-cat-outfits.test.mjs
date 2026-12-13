import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as THREE from 'three'
import * as vue from 'vue'

import { buildCat } from '../src/nest/build-cat.ts'
import { batchStaticMeshes } from '../src/nest/batch-static.ts'
import { applyCatLocomotion, applyCatMotion } from '../src/nest/cat-motion.ts'
import {
  CAT_OUTFIT_OPTIONS,
  CAT_OUTFITS,
  createCatOutfits,
  normalizeCatOutfit,
} from '../src/nest/cat-outfits.ts'
import { TrackedResources } from '../src/nest/resource-manager.ts'

const componentPath = new URL('../src/components/NestCatOutfits.vue', import.meta.url)
const componentSource = readFileSync(componentPath, 'utf8')
const descriptor = parse(componentSource, { filename: componentPath.pathname }).descriptor
const componentScript = compileScript(descriptor, { id: 'cat-outfits-test', inlineTemplate: true })
const compiledComponent = ts.transpileModule(componentScript.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

function meshesOf(root) {
  const meshes = []
  root.traverse(object => { if (object.isMesh) meshes.push(object) })
  return meshes
}

function transform(object) {
  return [...object.position.toArray(), ...object.rotation.toArray(), ...object.scale.toArray(), object.visible]
}

function visibleHits(root, origin, direction) {
  root.updateWorldMatrix(true, true)
  return new THREE.Raycaster(origin, direction).intersectObject(root, true).filter(({ object }) => {
    for (let part = object; part; part = part.parent) if (!part.visible) return false
    return true
  })
}

function outfitComponent() {
  const module = { exports: {} }
  vm.runInNewContext(compiledComponent, {
    module,
    exports: module.exports,
    require(id) {
      if (id === 'vue') return vue
      if (id === '@/nest/cat-outfits') return { CAT_OUTFIT_OPTIONS }
      throw new Error(`Unexpected outfit component dependency: ${id}`)
    },
  })
  return module.exports.default
}

function mount(Component, initial = 'none') {
  const events = []
  const node = (type, text = '') => ({ type, text, children: [], props: {}, parent: null })
  const renderer = vue.createRenderer({
    createElement: type => node(type),
    createText: text => node('#text', text),
    createComment: text => node('#comment', text),
    setText(value, text) { value.text = text },
    setElementText(value, text) { value.text = text; value.children = [] },
    parentNode: value => value.parent,
    nextSibling(value) { const siblings = value.parent?.children ?? []; return siblings[siblings.indexOf(value) + 1] ?? null },
    patchProp(value, key, previous, next) { value.props[key] = next },
    insert(value, parent, anchor = null) {
      if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1)
      value.parent = parent
      const index = anchor ? parent.children.indexOf(anchor) : -1
      if (index < 0) parent.children.push(value); else parent.children.splice(index, 0, value)
    },
    remove(value) {
      if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1)
      value.parent = null
    },
  })
  const root = node('root')
  let selected = initial
  const render = () => renderer.render(vue.h(Component, {
    selected,
    onSelect: value => { events.push(value); selected = value },
  }), root)
  render()
  const all = () => {
    const result = []
    const walk = value => { result.push(value); value.children.forEach(walk) }
    walk(root)
    return result
  }
  return {
    events,
    all,
    render,
    buttons: () => all().filter(value => value.type === 'button'),
    unmount: () => renderer.render(null, root),
  }
}

test('outfit state is a strict whitelist with a safe none fallback', () => {
  assert.deepEqual(CAT_OUTFITS, ['none', 'bow', 'scarf'])
  for (const outfit of CAT_OUTFITS) assert.equal(normalizeCatOutfit(outfit), outfit)
  for (const invalid of [undefined, null, '', 'hat', 'bow ', 1, {}, ['scarf']]) {
    assert.equal(normalizeCatOutfit(invalid), 'none')
  }
})

test('real buildCat integration attaches a hidden, bounded outfit rig to torso without touching face/navigation', () => {
  const cat = buildCat('low')
  const outfits = createCatOutfits(cat)
  const resourceManager = new TrackedResources()
  resourceManager.track(cat.group)
  try {
    assert.equal(outfits.group.parent, cat.rig.torso)
    assert.equal(outfits.group.visible, false)
    assert.equal(outfits.selected, 'none')
    assert.deepEqual(transform(cat.group), [0, 0, 0, 0, 0, 0, 'XYZ', 1, 1, 1, true])
    assert.equal(cat.head.parent, cat.group)
    assert.equal(cat.group.getObjectByName('Maimai_Nose').parent, cat.head)
    assert.equal(cat.group.getObjectByName('Maimai_Ear_-1').parent, cat.head)

    const meshes = meshesOf(outfits.group)
    assert.equal(meshes.length, 5)
    assert.ok(meshes.length <= 6, 'both looks remain a small, fixed geometry budget')
    assert.ok(meshes.every(mesh => mesh.userData.kind === 'cat' && mesh.userData.dynamic === true && mesh.userData.interactive === true))
    assert.ok(meshes.every(mesh => mesh.material.isMeshToonMaterial))
    outfits.group.traverse(part => {
      assert.equal(part.userData.kind, 'cat', part.name)
      assert.equal(part.userData.dynamic, true, part.name)
      assert.equal(part.userData.interactive, true, part.name)
    })
    const stats = resourceManager.getStats()
    assert.equal(stats.geometries, new Set(meshesOf(cat.group).map(mesh => mesh.geometry)).size)
    assert.equal(stats.materials, new Set(meshesOf(cat.group).flatMap(mesh => Array.isArray(mesh.material) ? mesh.material : [mesh.material])).size)
    const outfitResources = new TrackedResources()
    outfitResources.track(outfits.group)
    assert.deepEqual(outfitResources.getStats(), { geometries: 5, materials: 2, textures: 0 },
      'fixed outfit-only budget includes both hidden looks, independently of base cat resources')
    assert.ok(meshes.every(mesh => mesh.material.map === null && mesh.material.gradientMap == null))
    assert.equal(meshes.reduce((sum, mesh) => sum + (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3, 0) < 500, true)
    for (const outfit of CAT_OUTFITS) {
      outfits.setSelected(outfit)
      let visibleMeshes = 0
      outfits.group.traverseVisible(part => { if (part.isMesh) visibleMeshes++ })
      assert.equal(visibleMeshes, outfit === 'none' ? 0 : outfit === 'bow' ? 3 : 2)
    }
  } finally {
    resourceManager.dispose()
  }
})

test('both outfits sit in front of the real chest and retain visible cat picking', () => {
  const cat = buildCat()
  const outfits = createCatOutfits(cat)
  const resources = new TrackedResources()
  resources.track(cat.group)
  try {
    for (const outfit of ['bow', 'scarf']) {
      outfits.setSelected(outfit)
      const samples = outfit === 'bow'
        ? [[-0.043, 0.225], [0, 0.225], [0.043, 0.225]]
        : [[-0.04, 0.15], [0, 0.15], [0.04, 0.15], [0, 0.225], [0, 0.24]]
      for (const [x, y] of samples) {
        const hit = visibleHits(cat.group, new THREE.Vector3(x, y, 1), new THREE.Vector3(0, 0, -1))[0]
        assert.ok(hit, `${outfit} at ${x}/${y} is pickable`)
        assert.ok(hit.object.name.startsWith(`Maimai_Outfit_${outfit === 'bow' ? 'Bow' : 'ScarfTail'}`),
          `${outfit} at ${x}/${y} is not buried behind ${hit.object.name}`)
        assert.equal(hit.object.userData.kind, 'cat')
      }
    }
    outfits.setSelected('none')
    const hits = visibleHits(cat.group, new THREE.Vector3(0, 0.225, 1), new THREE.Vector3(0, 0, -1))
    assert.ok(hits.length > 0)
    assert.ok(hits.every(hit => !hit.object.name.startsWith('Maimai_Outfit_')),
      'hidden outfits never intercept scene picking')
  } finally {
    resources.dispose()
    outfits.dispose()
  }
})

test('real locomotion and reduced-motion samples carry outfits without drift or static batching', () => {
  const cat = buildCat()
  const outfits = createCatOutfits(cat)
  const resources = new TrackedResources()
  resources.track(cat.group)
  const room = {
    cat: cat.group, catHead: cat.head, catTail: cat.tail, catEyes: cat.eyes,
    catPaw: cat.paw, catEars: cat.ears, catRig: cat.rig,
  }
  try {
    const parts = []
    outfits.group.traverse(part => parts.push(part))
    const local = parts.map(part => transform(part).slice(0, -1))
    const probe = cat.group.getObjectByName('Maimai_Outfit_ScarfTail')
    const worldByPose = new Map()
    let moved = false
    for (let repeat = 0; repeat < 3; repeat++) {
      for (const motion of [true, false]) {
        for (const pose of ['sit', 'walk', 'lie', 'stretch', 'jump', 'window-look']) {
          outfits.setSelected(repeat % 2 === 0 ? 'scarf' : 'bow')
          applyCatMotion(room, 2.5, 0.5, motion)
          applyCatLocomotion(room, {
            pose, poseBlend: 1, gait: Math.PI / 2, support: pose === 'jump' ? 'air' : 'floor',
          })
          cat.group.updateMatrixWorld(true)
          const expected = probe.position.clone().applyMatrix4(outfits.group.matrix)
            .applyMatrix4(cat.rig.torso.matrixWorld)
          const actual = probe.getWorldPosition(new THREE.Vector3())
          assert.ok(actual.distanceTo(expected) < 1e-12, `${pose}: follows torso`)
          const key = `${motion}/${pose}`
          if (repeat === 0) worldByPose.set(key, actual.clone())
          else assert.ok(actual.distanceTo(worldByPose.get(key)) < 1e-12, `${key}: no drift`)
          if (pose === 'walk') moved ||= actual.distanceTo(worldByPose.get(`${motion}/sit`)) > 0.01
          assert.deepEqual(parts.map(part => transform(part).slice(0, -1)), local)
          assert.equal(batchStaticMeshes(cat.group), 0)
          assert.equal(outfits.group.parent, cat.rig.torso)
          assert.equal(meshesOf(outfits.group).length, 5)
        }
      }
    }
    assert.equal(moved, true, 'the outfit really moves with the animated torso')
  } finally {
    resources.dispose()
    outfits.dispose()
  }
})

test('switches only bounded visibility state, rejects unsafe ids to none and never accumulates transforms', () => {
  const cat = buildCat()
  const outfits = createCatOutfits(cat)
  const resources = new TrackedResources()
  resources.track(cat.group)
  try {
    const meshes = meshesOf(outfits.group)
    const original = new Map(meshes.map(mesh => [mesh, transform(mesh)]))
    const childCount = []
    outfits.group.traverse(() => childCount.push(1))
    const faceAndNavigation = [cat.group, cat.head, cat.paw, cat.tail, ...cat.eyes, ...cat.ears]
    const originalCatState = faceAndNavigation.map(transform)

    for (let frame = 0; frame < 600; frame++) {
      const outfit = CAT_OUTFITS[frame % CAT_OUTFITS.length]
      assert.equal(outfits.setSelected(outfit), true)
      assert.equal(outfits.selected, outfit)
      assert.equal(outfits.group.visible, outfit !== 'none')
      assert.equal(outfits.group.getObjectByName('nest-cat-outfit-bow').visible, outfit === 'bow')
      assert.equal(outfits.group.getObjectByName('nest-cat-outfit-scarf').visible, outfit === 'scarf')
      assert.deepEqual(meshes.map(transform), meshes.map(mesh => original.get(mesh)))
      assert.equal(meshesOf(outfits.group).length, meshes.length)
    }
    assert.equal(outfits.setSelected('crown'), false)
    assert.equal(outfits.selected, 'none')
    assert.equal(outfits.group.visible, false)
    assert.deepEqual(faceAndNavigation.map(transform), originalCatState)
    assert.equal(childCount.length, 8, 'no meshes/groups are allocated during switching')
  } finally {
    outfits.dispose()
    resources.dispose()
  }
})

test('dispose detaches once and TrackedResources owns exactly-once GPU release', () => {
  const cat = buildCat()
  const resources = new TrackedResources()
  resources.track(cat.group)
  const outfits = createCatOutfits(cat)
  resources.track(outfits.group)
  const owned = new Set()
  outfits.group.traverse(object => {
    if (object.isMesh) {
      owned.add(object.geometry)
      if (Array.isArray(object.material)) object.material.forEach(material => owned.add(material))
      else owned.add(object.material)
    }
  })
  const disposed = new Map([...owned].map(resource => [resource, 0]))
  for (const resource of owned) resource.addEventListener('dispose', () => disposed.set(resource, disposed.get(resource) + 1))

  outfits.setSelected('scarf')
  outfits.dispose()
  outfits.dispose()
  assert.equal(outfits.group.parent, null)
  assert.equal(outfits.group.visible, false)
  assert.equal(outfits.setSelected('bow'), false)
  assert.equal(outfits.selected, 'scarf', 'disposed controller is inert and preserves last explicit state')
  assert.ok([...disposed.values()].every(count => count === 0), 'detach does not race scene resource ownership')
  resources.dispose()
  resources.dispose()
  assert.ok([...disposed.values()].every(count => count === 1))
  assert.deepEqual(resources.getStats(), { geometries: 0, materials: 0, textures: 0 })
})

const Component = outfitComponent()

test('actual Vue component compiles and exposes native, labeled single-choice buttons', async () => {
  const compiled = compileTemplate({
    source: descriptor.template.content,
    filename: componentPath.pathname,
    id: 'cat-outfits-test',
    compilerOptions: { bindingMetadata: componentScript.bindings },
  })
  assert.deepEqual(compiled.errors, [])
  const component = mount(Component)
  const buttons = component.buttons()
  assert.equal(buttons.length, 3)
  assert.ok(buttons.every(button => button.props.type === 'button'))
  assert.deepEqual(buttons.map(button => button.props['aria-pressed']), [true, false, false])
  assert.ok(buttons.every(button => button.props['aria-label'] && button.props.onClick))
  assert.ok(component.all().filter(value => value.type === 'svg').every(svg => svg.props['aria-hidden'] === 'true'))
  assert.match(buttons.find(button => button.props['aria-label'].startsWith('小领结')).props['aria-label'], /胸前一枚珊瑚粉小领结/)
  component.unmount()
})

test('actual Vue component emits only changed choices and reflects parent-selected state', async () => {
  const component = mount(Component, 'none')
  for (const [index, expected] of [[0, []], [1, ['bow']], [1, ['bow']],
    [2, ['bow', 'scarf']], [0, ['bow', 'scarf', 'none']]]) {
    component.buttons()[index].props.onClick({})
    await vue.nextTick()
    component.render()
    assert.deepEqual(component.events, expected)
    assert.deepEqual(component.buttons().map(button => button.props['aria-pressed']),
      [0, 1, 2].map(candidate => candidate === index),
      'selection appearance follows the parent prop after the emitted update')
  }
  component.unmount()
})

test('native keyboard activation is not intercepted and controls have no motion to reduce', () => {
  const component = mount(Component)
  try {
    for (const button of component.buttons()) {
      assert.equal(button.props.role, undefined, 'native button semantics are preserved')
      assert.equal(button.props.tabindex, undefined, 'native Tab ordering is preserved')
      assert.deepEqual(Object.keys(button.props).filter(key => /^on[A-Z]/.test(key)), ['onClick'],
        'Enter/Space remain browser-native clicks, without duplicate keyboard handlers')
    }
    assert.ok(component.all().some(value => value.props.role === 'group'
      && value.props['aria-label'] === '选择麦麦的装扮'))
    assert.match(descriptor.styles.map(style => style.content).join('\n'), /\.option:focus-visible\s*\{[^}]*outline:/)
    assert.doesNotMatch(descriptor.styles.map(style => style.content).join('\n'),
      /\b(?:animation|transition|transform|translate|rotate|scale)\s*:/,
      'these controls are already static for reduced-motion visitors')
  } finally {
    component.unmount()
  }
})

test('component provides unique section labels for simultaneous instances and no storage/network hooks', async () => {
  const renderer = vue.createRenderer({
    createElement: type => ({ type, props: {}, children: [], parent: null }),
    createText: text => ({ type: '#text', text, children: [], parent: null }),
    createComment: text => ({ type: '#comment', text, children: [], parent: null }),
    setText(value, text) { value.text = text },
    setElementText(value, text) { value.text = text; value.children = [] },
    parentNode: value => value.parent,
    nextSibling(value) { const siblings = value.parent?.children ?? []; return siblings[siblings.indexOf(value) + 1] ?? null },
    patchProp(value, key, previous, next) { value.props[key] = next },
    insert(value, parent, anchor = null) {
      if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1)
      value.parent = parent
      const index = anchor ? parent.children.indexOf(anchor) : -1
      if (index < 0) parent.children.push(value); else parent.children.splice(index, 0, value)
    },
    remove(value) { if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1); value.parent = null },
  })
  const root = { type: 'root', children: [], parent: null }
  const app = renderer.createApp({
    render: () => vue.h('div', [vue.h(Component, { selected: 'none' }), vue.h(Component, { selected: 'bow' })]),
  })
  app.mount(root)
  const sections = root.children[0].children.filter(value => value.type === 'section')
  assert.equal(sections.length, 2)
  assert.notEqual(sections[0].props['aria-labelledby'], sections[1].props['aria-labelledby'])
  const outfitSource = readFileSync(new URL('../src/nest/cat-outfits.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(`${componentSource}\n${outfitSource}`, /localStorage|sessionStorage|fetch\(|sendBeacon|https?:\/\//)
  assert.match(componentSource, /<svg/)
  assert.doesNotMatch(componentSource, /[\u{1F300}-\u{1FAFF}]/u)
  app.unmount()
})
