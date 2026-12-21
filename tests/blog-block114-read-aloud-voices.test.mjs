import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { extractRenderedProse } from '../src/lib/blog-read-aloud.ts'

const source = readFileSync(new URL('../src/components/BlogReadAloud.vue', import.meta.url), 'utf8')
const compiled = ts.transpileModule(compileScript(parse(source).descriptor, {
  id: 'block114-real-speech', inlineTemplate: true,
  templateOptions: { compilerOptions: { hoistStatic: false } },
}).content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
const settle = () => vue.nextTick()
const walk = node => [node, ...node.children.flatMap(walk)]
const text = node => node.type === '#comment' ? '' : node.text + node.children.map(text).join('')
const voice = (name, localService = true, extra = {}) => ({ voiceURI: `urn:${name}`, name, lang: 'zh-CN', localService, default: false, ...extra })
const local = voice('Local Chinese'), online = voice('Online Chinese', false)

// Actual component script and template, with deterministic speech APIs and a Vue
// memory host. Input DOM directives are stubs, not real-browser speech acceptance.
function mount(initial = [local, online]) {
  let list = initial, enumerationFails = false, disposed = false
  const utterances = [], errors = [], warnings = [], listeners = new Map()
  const calls = { speak: 0, cancel: 0, pause: 0, resume: 0, remove: 0 }
  class Utterance { constructor(value) { this.text = value; this.rate = 1; this.lang = ''; this.voice = null } }
  const synth = {
    getVoices() { if (enumerationFails) throw Error('Voice enumeration failed'); return list },
    speak(item) { calls.speak++; utterances.push(item) }, cancel() { calls.cancel++ },
    pause() { calls.pause++ }, resume() { calls.resume++ },
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener(name, fn) { calls.remove++; if (listeners.get(name) === fn) listeners.delete(name) },
  }
  const window = { speechSynthesis: synth, SpeechSynthesisUtterance: Utterance }
  const imports = { vue: { ...vue, vModelSelect: {} }, '@/lib/blog-read-aloud': { extractRenderedProse } }
  const module = { exports: {} }
  vm.runInNewContext(compiled, { module, exports: module.exports, window, require(id) {
    assert.ok(Object.hasOwn(imports, id), `Unexpected dependency ${id}`); return imports[id]
  } })
  const host = (type, content = '') => vue.markRaw({ type, text: content, props: {}, children: [], parent: null, focus() {} })
  const detach = node => { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null }
  const renderer = vue.createRenderer({
    createElement: type => host(type), createText: value => host('#text', value), createComment: value => host('#comment', value),
    insert(node, parent, anchor) { detach(node); node.parent = parent; const i = anchor ? parent.children.indexOf(anchor) : -1; parent.children.splice(i < 0 ? parent.children.length : i, 0, node) },
    remove: detach, setText: (node, value) => { node.text = value },
    setElementText(node, value) { node.text = value; for (const child of node.children) child.parent = null; node.children = [] },
    parentNode: node => node.parent, nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    patchProp: (node, key, _old, value) => { node.props[key] = value },
    insertStaticContent(value, parent, anchor) { const node = host('#static', value); this.insert(node, parent, anchor); return [node, node] },
  })
  const leaf = { nodeType: 3, textContent: '第一句。第二句。第三句。', nextSibling: null }
  const paragraph = { nodeType: 1, tagName: 'P', firstChild: leaf, nextSibling: null, matches: () => false }
  const article = { nodeType: 1, tagName: 'ARTICLE', firstChild: paragraph, isConnected: true, matches: () => false }
  paragraph.parentNode = article; leaf.parentNode = paragraph
  const props = vue.shallowReactive({ slug: 'essay', body: article, content: 'initial' })
  const root = host('root')
  const app = renderer.createApp({ render: () => vue.h(module.exports.default, props) })
  app.config.errorHandler = error => errors.push(error)
  app.config.warnHandler = warning => warnings.push(warning)
  app.mount(root)
  const select = suffix => walk(root).find(n => n.type === 'select' && n.props.id.endsWith(suffix))
  const button = label => walk(root).find(n => n.type === 'button' && text(n) === label)
  return { root, props, utterances, calls, listeners, select, button,
    options: () => walk(select('-voice')).filter(n => n.type === 'option'),
    choose(name) {
      const el = select('-voice'), option = walk(el).find(n => n.type === 'option' && text(n).includes(name))
      assert.ok(option, name)
      // The baseline used v-model; current behavior must exercise its actual
      // guarded native change handler, never private setup refs.
      if (el.props.onChange) el.props.onChange({ target: { value: option.props.value } })
      else el.props['onUpdate:modelValue'](option.props.value)
    },
    rate(value) { select('-rate').props['onUpdate:modelValue'](value) },
    refresh(next) { list = next; listeners.get('voiceschanged')?.() },
    silent(next) { list = next },
    broken(value = true) { enumerationFails = value; listeners.get('voiceschanged')?.() },
    play: () => button('开始朗读').props.onClick(),
    pause: () => button('暂停朗读').props.onClick(),
    resume: () => button('继续朗读').props.onClick(),
    seek(value) { walk(root).find(n => n.type === 'input' && n.props.type === 'range').props.onInput({ target: { value: String(value) } }) },
    status: () => walk(root).filter(n => n.props.role === 'status').map(text).join(''),
    assertClean() { assert.deepEqual(errors, []); assert.deepEqual(warnings, []) },
    stop() { if (!disposed) { disposed = true; app.unmount() }; assert.equal(listeners.size, 0) },
  }
}

for (const when of ['before playback', 'between segments']) test(`Block114 chosen voice survives a refreshed/reordered catalog ${when}`, async () => {
  const h = mount()
  try {
    await settle(); h.choose('Local Chinese'); await settle()
    if (when === 'before playback') { h.refresh([online, { ...local }]); await settle() }
    h.play(); await settle()
    assert.equal(h.utterances[0].voice?.voiceURI, local.voiceURI)
    const replacement = { ...local, default: true }
    h.refresh([voice('New Voice'), online, replacement]); await settle()
    h.utterances[0].onend(); await settle()
    assert.equal(h.utterances[1].voice, replacement)
    assert.equal(h.utterances[1].voice.localService, true)
    assert.match(text(h.select('-voice')).toString(), /Local Chinese/)
    h.assertClean()
  } finally { h.stop() }
})

test('Block114 one playback run keeps its chosen voice and rate through seek, pause and resume', async () => {
  const h = mount()
  try {
    await settle(); h.choose('Local Chinese'); h.rate(1.25); h.play(); await settle()
    const stale = h.utterances[0]
    const voiceChange = h.select('-voice').props.onChange
    assert.equal(typeof voiceChange, 'function', 'actual selector has a guarded native change handler')
    const onlineOption = h.options().find(n => text(n).includes('Online Chinese'))
    voiceChange({ target: { value: onlineOption.props.value } }); h.rate(1.5)
    h.refresh([online, { ...local }]); await settle()
    h.seek(1); await settle()
    stale.onend(); stale.onerror?.()
    h.pause(); await settle()
    h.utterances.at(-1).onend(); await settle()
    const pausedCount = h.calls.speak
    h.seek(0); await settle(); assert.equal(h.calls.speak, pausedCount)
    h.resume(); await settle()
    for (const utterance of h.utterances) {
      assert.equal(utterance.voice.voiceURI, local.voiceURI)
      assert.equal(utterance.rate, 1.25)
    }
    assert.match(h.status(), /正在朗读/)
    h.assertClean()
  } finally { h.stop() }
})

for (const state of ['idle', 'playing', 'paused']) test(`Block114 lost explicit voice requires reselection without substitution from ${state}`, async () => {
  const h = mount()
  try {
    await settle(); h.choose('Local Chinese'); await settle()
    if (state !== 'idle') { h.play(); await settle() }
    if (state === 'paused') { h.pause(); await settle() }
    const stale = h.utterances.at(-1), cancelled = h.calls.cancel
    h.refresh([online]); await settle()
    assert.match(h.status(), /重新选择/)
    assert.equal(h.button('开始朗读').props.disabled, true)
    assert.equal(h.calls.cancel, cancelled + (state === 'idle' ? 0 : 1), 'only owned speech is cancelled')
    const spoken = h.calls.speak
    stale?.onend(); stale?.onerror?.(); h.play(); await settle()
    h.refresh([local, online]); await settle(); h.play(); await settle()
    assert.equal(h.calls.speak, spoken, 'restored catalog never silently resumes or selects the old voice')
    h.choose('Local Chinese'); await settle(); h.play(); await settle()
    assert.equal(h.utterances.at(-1).voice.voiceURI, local.voiceURI)
    h.assertClean()
  } finally { h.stop() }
})

for (const change of [{ voiceURI: 'urn:replacement' }, { name: 'Renamed' }, { lang: 'en-US' }, { localService: false }]) test(`Block114 identity metadata change fails closed ${JSON.stringify(change)}`, async () => {
  const h = mount()
  try {
    await settle(); h.choose('Local Chinese'); h.play(); await settle()
    const stale = h.utterances[0]
    h.refresh([{ ...local, ...change }, online]); await settle()
    assert.match(h.status(), /重新选择/)
    stale.onend(); h.play(); await settle()
    assert.equal(h.calls.speak, 1)
    h.assertClean()
  } finally { h.stop() }
})

test('Block114 duplicate identities and enumeration failure cannot fall back to another service', async () => {
  for (const failure of ['duplicate', 'throw']) {
    const h = mount()
    try {
      await settle(); h.choose('Local Chinese'); h.play(); await settle()
      if (failure === 'duplicate') h.refresh([local, { ...local }, online]); else h.broken()
      await settle()
      h.utterances[0].onend(); h.play(); await settle()
      assert.match(h.status(), /重新选择/)
      assert.equal(h.calls.speak, 1)
      if (failure === 'duplicate') assert.equal(h.options().filter(n => text(n).includes('Local Chinese')).length, 0)
      h.assertClean()
    } finally { h.stop() }
  }
})

for (const action of ['play', 'next', 'pause', 'resume', 'seek']) test(`Block114 revalidates voice availability without a voiceschanged event at ${action}`, async () => {
  const h = mount()
  try {
    await settle(); h.choose('Local Chinese'); await settle()
    if (action !== 'play') { h.play(); await settle() }
    if (action === 'resume') { h.pause(); await settle() }
    const spoken = h.calls.speak, resumed = h.calls.resume
    h.silent([online])
    if (action === 'play') h.play()
    else if (action === 'next') h.utterances.at(-1).onend()
    else if (action === 'resume') h.resume()
    else if (action === 'pause') h.pause()
    else h.seek(1)
    await settle()
    assert.equal(h.calls.speak, spoken)
    assert.equal(h.calls.resume, resumed, 'lost paused voice is not resumed before revalidation')
    assert.match(h.status(), /重新选择/)
    h.assertClean()
  } finally { h.stop() }
})

test('Block114 engine-reported voice loss stays unavailable until an explicit reselection', async () => {
  const h = mount()
  try {
    await settle(); h.choose('Local Chinese'); h.play(); await settle()
    const stale = h.utterances[0], cancelled = h.calls.cancel
    stale.onerror({ error: 'voice-unavailable' }); await settle()
    assert.match(h.status(), /重新选择/)
    assert.equal(h.button('开始朗读').props.disabled, true)
    assert.equal(h.calls.cancel, cancelled + 1)
    h.refresh([online, { ...local }]); await settle()
    stale.onend(); stale.onerror({ error: 'voice-unavailable' }); h.play(); await settle()
    assert.equal(h.calls.speak, 1, 'a visible/restored voice cannot clear engine-reported loss')
    h.choose('Local Chinese'); h.play(); await settle()
    assert.equal(h.calls.speak, 2)
    assert.equal(h.utterances[1].voice.voiceURI, local.voiceURI)
    h.utterances[1].onerror({ error: 'network' }); await settle()
    assert.match(h.status(), /未能朗读/)
    assert.equal(h.button('开始朗读').props.disabled, false, 'unrelated engine errors preserve ordinary retry')
    h.play(); await settle(); assert.equal(h.calls.speak, 3)
    h.assertClean()
  } finally { h.stop() }
})

test('Block114 default voice engine errors retain the explicit-play retry path', async () => {
  const h = mount()
  try {
    await settle(); h.play(); await settle()
    h.utterances[0].onerror({ error: 'voice-unavailable' }); await settle()
    assert.match(h.status(), /未能朗读/)
    assert.equal(h.button('开始朗读').props.disabled, false)
    h.play(); await settle(); assert.equal(h.calls.speak, 2)
    assert.equal(h.utterances[1].voice, null)
    h.assertClean()
  } finally { h.stop() }
})

test('Block114 system default stays a deliberate, warned choice after explicit voice loss', async () => {
  const h = mount()
  try {
    await settle()
    assert.equal(h.calls.speak, 0); assert.equal(h.calls.cancel, 0)
    assert.match(text(h.root), /系统语音可能使用在线服务/)
    h.choose('Local Chinese'); h.refresh([]); await settle()
    h.broken(); await settle()
    h.choose('系统默认'); await settle(); h.play(); await settle()
    assert.equal(h.calls.speak, 1)
    assert.equal(h.utterances[0].voice, null)
    assert.equal(h.utterances[0].lang, 'zh-CN')
    h.assertClean()
  } finally { h.stop() }
})

test('Block114 voice catalog remains bounded and a selection leaving its window is not replaced', async () => {
  const many = Array.from({ length: 150 }, (_, i) => voice(`Voice ${i}`))
  const h = mount(many)
  try {
    await settle()
    assert.equal(h.options().length, 101, 'at most 100 platform voices plus explicit system default')
    h.choose('Voice 0 ·'); await settle(); h.play(); await settle()
    h.refresh([...many.slice(1), many[0]]); await settle()
    h.utterances[0].onend()
    assert.match(h.status(), /重新选择/)
    assert.equal(h.calls.speak, 1)
    assert.ok(h.options().length <= 102, 'unavailable placeholder is separate from bounded voice choices')
    h.assertClean()
  } finally { h.stop() }
})

test('Block114 stale voice and utterance callbacks are inert after body replacement and unmount', async () => {
  const h = mount()
  await settle(); h.choose('Local Chinese'); h.play(); await settle()
  const stale = h.utterances[0], voiceChange = h.select('-voice').props.onChange, refresh = h.listeners.get('voiceschanged')
  h.props.content = 'replaced'; await settle()
  stale.onend(); stale.onerror?.(); assert.equal(h.calls.speak, 1)
  h.stop(); const calls = { ...h.calls }
  refresh(); voiceChange({ target: { value: '' } }); stale.onend(); stale.onerror?.()
  assert.deepEqual(h.calls, calls)
  h.assertClean()
})
