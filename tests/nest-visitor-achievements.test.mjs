import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import { renderToString } from '@vue/server-renderer'
import ts from 'typescript'
import * as vue from 'vue'
import * as achievements from '../src/nest/visitor-achievements.ts'

const {
  VISITOR_ACHIEVEMENTS_KEY: KEY, VISITOR_ACHIEVEMENTS_MAX_BYTES: MAX,
  VISITOR_ACHIEVEMENT_OBJECTS: OBJECTS, createVisitorAchievementState: empty,
  applyVisitorAchievementEvent: apply, visitorAchievementBadges: badges,
  parseVisitorAchievements: parseState, serializeVisitorAchievements: serialize,
  loadVisitorAchievements: load, saveVisitorAchievements: save,
} = achievements
const interact = object => ({ type: 'interaction', object })
const win = { type: 'game-won', game: 'memory' }
const photo = { type: 'photo-captured' }
const all = () => [...OBJECTS.map(interact), win, photo].reduce(apply, empty())
const earned = state => badges(state).filter(badge => badge.unlocked).map(badge => badge.id)

function storage(initial = null) {
  const calls = []
  let raw = initial
  return { calls, getItem(key) { calls.push(['get', key]); return raw },
    setItem(key, value) { calls.push(['set', key, value]); raw = value }, get raw() { return raw } }
}

test('new state has exactly finite v1 fields, no earned badges and no shared mutable arrays', () => {
  assert.deepEqual(empty(), { version: 1, interactions: [], memoryWon: false, photoCaptured: false })
  assert.deepEqual(earned(empty()), [])
  assert.notEqual(empty().interactions, empty().interactions)
  assert.equal(KEY, 'tangwz:nest-achievements')
  assert.equal(MAX, 2048)
  assert.deepEqual(OBJECTS, ['cat', 'tea', 'curtain', 'fire', 'art', 'yarn'])
})

test('actual cat completion earns first pet; four distinct supported completions earn explorer', () => {
  let state = empty()
  for (const object of ['cat', 'tea', 'curtain']) state = apply(state, interact(object))
  assert.deepEqual(earned(state), ['first-pet'])
  for (let i = 0; i < 1000; i++) state = apply(state, interact('tea'))
  assert.equal(state.interactions.length, 3)
  state = apply(state, interact('art'))
  assert.deepEqual(earned(state), ['first-pet', 'room-explorer'])
  assert.deepEqual(state.interactions, ['cat', 'tea', 'curtain', 'art'])
  assert.deepEqual(earned(['tea', 'curtain', 'art', 'fire'].map(interact).reduce(apply, empty())), ['room-explorer'])
})

test('all six distinct real object interactions and the real visit trifecta unlock derived badges', () => {
  const ids = badges(empty()).map(badge => badge.id)
  assert.deepEqual(ids.slice(0, 4), ['first-pet', 'room-explorer', 'memory-winner', 'first-photo'])
  let state = empty()
  for (const object of ['cat', 'tea', 'curtain', 'fire', 'art']) state = apply(state, interact(object))
  assert.equal(badges(state).find(badge => badge.id === 'object-collector').unlocked, false)
  assert.match(badges(state).find(badge => badge.id === 'object-collector').progressText, /5 种互动，共 6 种/)
  assert.equal(badges(state).find(badge => badge.id === 'visit-trifecta').unlocked, false)
  state = apply(state, interact('yarn'))
  assert.equal(badges(state).find(badge => badge.id === 'object-collector').unlocked, true)
  for (const event of [{ type: 'photo-opened' }, { type: 'game-started', game: 'memory' }]) state = apply(state, event)
  assert.equal(badges(state).find(badge => badge.id === 'visit-trifecta').unlocked, false)
  state = apply(state, win)
  assert.equal(badges(state).find(badge => badge.id === 'visit-trifecta').unlocked, false)
  state = apply(state, photo)
  assert.equal(badges(state).find(badge => badge.id === 'visit-trifecta').unlocked, true)
  assert.deepEqual(Object.keys(state), ['version', 'interactions', 'memoryWon', 'photoCaptured'])
  assert.equal(Buffer.byteLength(serialize(state)) <= MAX, true)
})

test('only memory win and actual photo completion event types unlock their respective badges', () => {
  const state = empty()
  for (const event of [
    { type: 'game-started', game: 'memory' }, { type: 'game-won', game: 'other' },
    { type: 'photo-opened' }, { type: 'photo-failed' }, { type: 'weather-viewed' },
    { type: 'discovery', object: 'cat' }, { type: 'interaction', revision: 30 },
  ]) assert.equal(apply(state, event), state)
  assert.deepEqual(earned(apply(state, win)), ['memory-winner'])
  assert.deepEqual(earned(apply(state, photo)), ['first-photo'])
})

test('events dedupe immutably with monotonic state and ignore unknown or private input', () => {
  const initial = Object.freeze({ ...empty(), interactions: Object.freeze([]) })
  const state = apply(initial, interact('cat'))
  assert.deepEqual(initial, empty())
  assert.notEqual(state, initial)
  assert.equal(apply(state, interact('cat')), state)
  assert.equal(apply(apply(state, win), win).memoryWon, true)
  assert.equal(apply(apply(state, photo), photo).photoCaptured, true)
  for (const event of [null, undefined, 1, 'cat', [], {}, { type: 'interaction', object: '__proto__' },
    { type: 'interaction', object: 'diary' }, { type: 'interaction', object: 'book' },
    { type: 'interaction', object: { toString() { throw Error('never coerce') } } }]) {
    assert.equal(apply(state, event), state)
  }
  let current = state
  for (const event of [...OBJECTS.map(interact), win, photo]) {
    const next = apply(current, event)
    assert.ok(current.interactions.every(object => next.interactions.includes(object)))
    assert.ok(!current.memoryWon || next.memoryWon)
    assert.ok(!current.photoCaptured || next.photoCaptured)
    current = next
  }
  assert.equal(earned(current).length, 6)
})

test('serialization is canonical, whitelisted, bounded and never includes caller extras', () => {
  const state = { ...all(), interactions: [...OBJECTS].reverse().concat('cat', 'private-book'),
    revision: 99, timestamp: 'private', text: 'secret', photos: ['data:image/png;base64,private'], token: 'secret' }
  const encoded = serialize(state)
  assert.deepEqual(JSON.parse(encoded), all())
  assert.ok(Buffer.byteLength(encoded) < 200)
  assert.ok(Buffer.byteLength(encoded) <= MAX)
  assert.doesNotMatch(encoded, /private|secret|revision|timestamp|text|photos|token/)
  assert.equal(serialize(parseState(encoded)), encoded)
  assert.deepEqual(parseState(serialize(empty())), empty())
  assert.deepEqual(parseState(serialize(all())), all())
})

test('corrupt, oversized, unsupported versions and wrong field types reset safely', () => {
  const base = empty()
  for (const raw of [null, undefined, '', '{', 'null', '[]', 'true', '1',
    JSON.stringify({ ...base, version: 0 }), JSON.stringify({ ...base, version: 2 }),
    JSON.stringify({ ...base, version: '1' }), JSON.stringify({ ...base, interactions: {} }),
    JSON.stringify({ ...base, interactions: Array(7).fill('cat') }),
    JSON.stringify({ ...base, memoryWon: 'true' }), JSON.stringify({ ...base, photoCaptured: 1 }),
    JSON.stringify({ version: 1, interactions: [] }), ' '.repeat(MAX + 1),
    `${serialize(all())}${' '.repeat(MAX)}`,
  ]) assert.deepEqual(parseState(raw), empty(), `invalid ${String(raw).slice(0, 100)}`)
})

test('parse checks UTF-8 bytes not just code units and tolerates an exact 2KB valid envelope', () => {
  const encoded = serialize(all())
  assert.deepEqual(parseState(encoded + ' '.repeat(MAX - Buffer.byteLength(encoded))), all())
  const unicode = JSON.stringify({ ...all(), unknown: '界'.repeat(700) })
  assert.ok(unicode.length < MAX)
  assert.ok(Buffer.byteLength(unicode) > MAX)
  assert.deepEqual(parseState(unicode), empty())
})

test('parse drops unknown object values and fields, dedupes and orders only the whitelist', () => {
  const state = parseState(JSON.stringify({ ...empty(), interactions: ['tea', 'cat', 'cat', 'private', null],
    memoryWon: true, revision: 20, diary: { title: 'secret' }, __proto__: { photoCaptured: true } }))
  assert.deepEqual(state, { version: 1, interactions: ['cat', 'tea'], memoryWon: true, photoCaptured: false })
  assert.deepEqual(Object.keys(state), ['version', 'interactions', 'memoryWon', 'photoCaptured'])
  assert.deepEqual(parseState('{"version":1,"interactions":[],"memoryWon":false,"photoCaptured":false,"__proto__":{"memoryWon":true}}'), empty())
})

test('storage uses only the achievement key and round-trips bounded progress', () => {
  const store = storage()
  assert.deepEqual(load(store), { state: empty(), storageAvailable: true })
  assert.equal(store.calls.length, 1, 'reading must not write or migrate progress')
  assert.equal(save(store, all()), true)
  assert.deepEqual(load(store), { state: all(), storageAvailable: true })
  assert.ok(store.calls.every(call => call[1] === KEY))
  assert.ok(Buffer.byteLength(store.raw) <= MAX)
  assert.equal(save(store, empty()), true, 'only the owner explicitly supplies reset state')
  assert.deepEqual(load(store).state, empty())
})

test('corrupt storage does not earn progress and does not overwrite during load', () => {
  const store = storage('{broken')
  assert.deepEqual(load(store), { state: empty(), storageAvailable: true })
  assert.equal(store.raw, '{broken')
  assert.equal(store.calls.length, 1)
})

test('denied access, missing storage and write quota failures preserve in-memory experience', () => {
  assert.deepEqual(load(null), { state: empty(), storageAvailable: false })
  assert.equal(save(null, all()), false)
  const denied = { getItem() { throw Error('denied') }, setItem() { throw Error('quota') } }
  assert.deepEqual(load(denied), { state: empty(), storageAvailable: false })
  let state = apply(load(denied).state, interact('cat'))
  assert.equal(save(denied, state), false)
  assert.deepEqual(earned(state), ['first-pet'])
  state = apply(state, win)
  assert.equal(save(denied, state), false)
  assert.deepEqual(earned(state), ['first-pet', 'memory-winner'])
  const readOnly = { getItem() { return serialize(all()) }, setItem() { throw Error('quota') } }
  const loaded = load(readOnly)
  assert.equal(loaded.storageAvailable, true)
  assert.equal(save(readOnly, loaded.state), false)
  assert.deepEqual(loaded.state, all())
})

const filename = new URL('../src/components/NestAchievements.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor, errors } = parse(source)
assert.deepEqual(errors, [])
const script = compileScript(descriptor, { id: 'achievements-test', inlineTemplate: true })
const compiled = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const module = { exports: {} }
vm.runInNewContext(compiled, {
  module, exports: module.exports,
  require(id) {
    if (id === 'vue') return vue
    if (id === '@/nest/visitor-achievements') return achievements
    assert.fail(`Unexpected achievements dependency ${id}`)
  },
})
const CompiledVue = module.exports.default

function mountCard(initial = empty(), storageAvailable = true) {
  const element = (type, text = '') => ({ type, text, children: [], props: {}, parent: null })
  const renderer = vue.createRenderer({
    createElement: element, createText: text => element('#text', text), createComment: text => element('#comment', text),
    setText(node, text) { node.text = text },
    setElementText(node, text) { node.text = text; node.children = [] },
    patchProp(node, key, _previous, next) { node.props[key] = next },
    parentNode: node => node.parent,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    insert(node, parent, anchor = null) {
      if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, node)
      node.parent = parent
    },
    remove(node) { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null },
  })
  const state = vue.shallowRef(initial)
  const available = vue.ref(storageAvailable)
  const events = []
  const root = element('root')
  const app = renderer.createApp({ render: () => vue.h(CompiledVue, { state: state.value, storageAvailable: available.value, onReset: () => events.push('reset') }) })
  app.mount(root)
  function findAll(type, node = root) { return [...(node.type === type ? [node] : []), ...node.children.flatMap(child => findAll(type, child))] }
  const text = (node = root) => node.text + node.children.map(text).join('')
  const click = label => {
    const button = findAll('button').find(node => text(node) === label)
    assert.ok(button, `Missing button ${label}`)
    button.props.onClick()
  }
  return { app, state, available, events, findAll, text, click }
}

test('compiledVue renders fixed accessible badge conditions and truthful storage notices', async () => {
  const card = mountCard()
  try {
    assert.equal(card.findAll('li').length, 6)
    assert.equal(card.findAll('svg').length, 6)
    assert.ok(card.findAll('svg').every(svg => svg.props['aria-hidden'] === 'true' && svg.props.fill === 'currentColor'))
    assert.match(card.text(), /未获得/)
    assert.equal(card.text().match(/未获得/g).length, 6)
    assert.match(card.text(), /不记录姓名、文字、私密书页、照片内容或时间/)
    assert.match(card.text(), /不跨设备同步/)
    assert.equal(card.findAll('button').find(button => card.text(button) === '清空本机徽章进度…').props.disabled, true)
    card.state.value = all()
    card.available.value = false
    await vue.nextTick()
    assert.equal(card.text().match(/已获得/g).length, 7)
    assert.doesNotMatch(card.text(), /未获得/)
    assert.match(card.text(), /已获得 6 \/ 6 枚本机徽章/)
    assert.match(card.text(), /浏览器存储不可用/)
    assert.match(card.text(), /当前页面内存/)
    assert.equal(card.findAll('button').find(button => card.text(button) === '清空本机徽章进度…').props.disabled, false)
    assert.deepEqual(card.events, [])
  } finally { card.app.unmount() }
})

test('compiledVue category filters are accessible and plain-text progress is truthful', async () => {
  const card = mountCard()
  try {
    assert.equal(card.findAll('li').length, 6)
    assert.equal(card.findAll('button').filter(button => button.props['aria-pressed'] === true).length, 1)
    assert.match(card.text(), /已获得 0 \/ 6 枚本机徽章/)
    card.click('物件互动')
    await vue.nextTick()
    assert.equal(card.findAll('li').length, 3)
    assert.equal(card.findAll('button').filter(button => button.props['aria-pressed'] === true).length, 1)
    card.click('游戏与拍照')
    await vue.nextTick()
    assert.equal(card.findAll('li').length, 3)
    card.click('全部')
    await vue.nextTick()
    assert.equal(card.findAll('li').length, 6)
  } finally { card.app.unmount() }
})

test('compiledVue explicit two-step reset can cancel; confirmed emit never mutates caller state', async () => {
  const initial = all()
  const card = mountCard(initial)
  try {
    card.click('清空本机徽章进度…')
    await vue.nextTick()
    assert.deepEqual(card.events, [])
    assert.match(card.text(), /清空后不能撤销/)
    card.click('取消清空')
    await vue.nextTick()
    assert.deepEqual(card.events, [])
    card.click('清空本机徽章进度…')
    await vue.nextTick()
    card.click('确定清空本机徽章')
    await vue.nextTick()
    assert.deepEqual(card.events, ['reset'])
    assert.equal(card.state.value, initial)
    assert.equal(earned(card.state.value).length, 6)
    card.state.value = empty()
    await vue.nextTick()
    assert.equal(card.findAll('button').find(button => card.text(button) === '清空本机徽章进度…').props.disabled, true)
  } finally { card.app.unmount() }
})

test('compiledVue isolates room keyboard shortcuts without blocking native buttons', () => {
  const card = mountCard()
  try {
    for (const handler of ['onKeydown', 'onKeyup']) {
      let stopped = false, prevented = false
      card.findAll('section')[0].props[handler]({ key: ' ', stopPropagation() { stopped = true }, preventDefault() { prevented = true } })
      assert.equal(stopped, true)
      assert.equal(prevented, false)
    }
  } finally { card.app.unmount() }
})

test('compiledVue unique labels work for two instances, with no storage, private or network APIs', async () => {
  const html = await renderToString(vue.createSSRApp({ render: () => vue.h('div', [
    vue.h(CompiledVue, { state: empty(), storageAvailable: true }),
    vue.h(CompiledVue, { state: all(), storageAvailable: false }),
  ]) }))
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1])
  assert.equal(ids.length, 4)
  assert.equal(new Set(ids).size, 4)
  const labels = [...html.matchAll(/aria-(?:labelledby|describedby)="([^"]+)"/g)].map(match => match[1])
  assert.deepEqual(labels.sort(), ids.sort())
  assert.doesNotMatch(source, /localStorage|sessionStorage|fetch\(|sendBeacon|v-html|Date\(|setInterval|setTimeout/)
  assert.match(descriptor.styles[0].content, /min-height: 44px/)
  assert.match(descriptor.styles[0].content, /button:focus-visible/)
  assert.match(descriptor.styles[0].content, /color: #fff/)
})
