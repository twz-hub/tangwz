import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { CAT_STATUS_UNKNOWN, sampleCatStatus } from '../src/nest/cat-status.ts'
import * as routine from '../src/nest/cat-routine.ts'

const componentFile = new URL('../src/components/NestCatStatus.vue', import.meta.url)
const componentSource = readFileSync(componentFile, 'utf8')
const { descriptor, errors } = parse(componentSource, { filename: componentFile.pathname })
assert.deepEqual(errors, [])
const compiled = ts.transpileModule(
  compileScript(descriptor, { id: 'cat-status-test', inlineTemplate: true }).content,
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText

function component(snapshot) {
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
    patchProp(value, key, previous, next) { value.props[key] = next },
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
    require(id) {
      if (id === 'vue') return vue
      if (id === '@/nest/cat-routine') return routine
      throw new Error(`Unexpected dependency: ${id}`)
    },
  })
  const app = renderer.createApp({ render: () => vue.h(module.exports.default, { snapshot }) })
  app.mount(root)
  const all = (value = root) => [value, ...value.children.flatMap(child => all(child))]
  return { app, all, text: () => all().map(value => value.text).join(' ') }
}

test('samples only fixed labels, preserves state honesty and does not infer a missing routine', () => {
  const snapshot = sampleCatStatus({
    available: true,
    behavior: 'sleep',
    mood: 'sleepy',
    // Missing scene snapshots must stay unknown even if behavior suggests sleep.
    seasonalTitle: '给尾巴暖一暖',
    care: ['cat', 'feed', 'wand', 'yarn'],
  })
  assert.deepEqual(snapshot, {
    available: true,
    availabilityLabel: '场景可用',
    behaviorLabel: '睡觉',
    moodLabel: '困倦',
    routineLabel: CAT_STATUS_UNKNOWN,
    seasonalLabel: '给尾巴暖一暖',
    careLabels: ['摸摸麦麦', '喂食体验', '逗猫棒', '毛线球'],
  })
  assert.ok(Object.isFrozen(snapshot))
  assert.ok(Object.isFrozen(snapshot.careLabels))
})

test('status renders an actual allowlisted sampled routine but never derives it from behavior', () => {
  const status = sampleCatStatus({ available: true, behavior: 'sleep', mood: 'sleepy', routine: 'feed' })
  assert.equal(status.behaviorLabel, '睡觉')
  assert.equal(status.moodLabel, '困倦')
  assert.equal(status.routineLabel, '进食姿态')
  assert.match(component(status).text(), /日常节律 进食姿态/)
})

test('unknown values and untrusted text fail closed without leaking into labels', () => {
  const secret = 'do-not-render-this'
  const snapshot = sampleCatStatus({
    available: false,
    behavior: secret,
    mood: secret,
    routine: secret,
    seasonalTitle: secret,
    care: [secret, '__proto__', 'constructor'],
  })
  assert.equal(snapshot.available, false)
  assert.equal(snapshot.availabilityLabel, '场景暂不可用')
  assert.equal(snapshot.behaviorLabel, CAT_STATUS_UNKNOWN)
  assert.equal(snapshot.moodLabel, CAT_STATUS_UNKNOWN)
  assert.equal(snapshot.routineLabel, CAT_STATUS_UNKNOWN)
  assert.equal(snapshot.seasonalLabel, CAT_STATUS_UNKNOWN)
  assert.deepEqual(snapshot.careLabels, [CAT_STATUS_UNKNOWN])
  assert.doesNotMatch(JSON.stringify(snapshot), /do-not-render-this|__proto__|constructor/)
})

test('care labels are fixed, deduplicated, and unavailable snapshots remain immutable', () => {
  const care = ['yarn', 'cat', 'yarn', 'unknown']
  const snapshot = sampleCatStatus({ available: false, care })
  care.push('feed')
  assert.deepEqual(snapshot.careLabels, ['毛线球', '摸摸麦麦'])
  assert.throws(() => snapshot.careLabels.push('secret'), TypeError)
  assert.deepEqual(sampleCatStatus({ available: true, behavior: 'idle', mood: 'calm', routine: 'wake', seasonalTitle: '安静待一会儿', care: [] }).careLabels, [CAT_STATUS_UNKNOWN])
})

test('component renders a read-only text panel and never renders caller strings as markup', () => {
  const secret = 'private caller text'
  const snapshot = sampleCatStatus({ available: true, behavior: 'idle', mood: 'calm', seasonalTitle: secret, care: [secret] })
  const mounted = component(snapshot)
  const text = mounted.text()
  assert.match(text, /麦麦现在的状态/)
  assert.match(text, /日常节律\s*未知/)
  assert.match(text, /场景状态，不是真实动物健康监测。/)
  assert.match(text, /安静待着/)
  assert.match(text, /平静/)
  assert.match(text, /未知/)
  assert.doesNotMatch(text, /private caller text/)
  const slots = mounted.all().filter(value => value.props['data-routine-start'] !== undefined)
  assert.equal(slots.length, routine.CAT_ROUTINE_SCHEDULE.length)
  assert.deepEqual(slots.map(value => value.props['data-routine-start']), routine.CAT_ROUTINE_SCHEDULE.map(slot => slot.startMinute))
  for (const slot of routine.CAT_ROUTINE_SCHEDULE) {
    assert.ok(text.includes(slot.timeLabel) && text.includes(slot.label))
  }
  assert.equal(Object.hasOwn(mounted.all().find(value => value.type === 'details').props, 'open'), false)
  assert.match(text, /进食只是姿态/)
  assert.match(text, /不打断走动、跳跃或当前互动/)
  assert.equal(mounted.all().filter(value => value.type === 'button').length, 0)
  assert.equal(mounted.all().filter(value => value.type === 'input' || value.type === 'textarea').length, 0)
  assert.doesNotMatch(componentSource, /v-html|fetch\s*\(|localStorage|sessionStorage|setTimeout|setInterval|requestAnimationFrame|<progress\b/)
  mounted.app.unmount()
})
