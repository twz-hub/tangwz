import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileStyle, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as cards from '../src/nest/cat-interaction-cards.ts'

const filename = new URL('../src/components/NestCatInteractionCards.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor, errors } = parse(source, { filename: filename.pathname })
assert.deepEqual(errors, [])
const script = compileScript(descriptor, { id: 'cat-interaction-cards-test', inlineTemplate: true })
const compiled = ts.transpileModule(script.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  reportDiagnostics: true,
})
assert.deepEqual(compiled.diagnostics, [])

// Trusted branches are simulated here; this is not browser gesture acceptance.
class TestMouseEvent extends Event {
  constructor(type = 'click', { trusted = false, detail = 1 } = {}) {
    super(type)
    this.detail = detail
    if (trusted) Object.defineProperty(this, 'isTrusted', { value: true })
  }
}
const click = (detail = 1) => new TestMouseEvent('click', { trusted: true, detail })
const eligiblePanel = Object.freeze({ visible: true, disabled: false, documentHidden: false, composing: false })
const panelBlockers = Object.freeze({
  visible: ['面板未显示。', '面板显示状态未知。'],
  disabled: ['面板已停用。', '面板停用状态未知。'],
  documentHidden: ['页面已隐藏。', '页面可见状态未知。'],
  composing: ['输入法正在组合输入。', '输入法组合状态未知。'],
})

function panel(initialProps = {}, { hidden = false } = {}) {
  // Host elements must stay raw, as browser DOM elements do when held in a Vue template ref.
  const node = (type, text = '') => vue.markRaw({ type, text, children: [], props: {}, parent: null })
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
  const listeners = new Map()
  const document = {
    hidden,
    addEventListener(name, handler) {
      assert.equal(listeners.has(name), false, 'register a single visibility listener')
      listeners.set(name, handler)
    },
    removeEventListener(name, handler) { if (listeners.get(name) === handler) listeners.delete(name) },
  }
  const module = { exports: {} }
  const imports = { vue, '@/nest/cat-interaction-cards': cards }
  const sideEffectCalls = []
  const context = {
    module, exports: module.exports, document, MouseEvent: TestMouseEvent,
    require(name) {
      assert.ok(Object.hasOwn(imports, name), `Unexpected interaction card dependency: ${name}`)
      return imports[name]
    },
  }
  for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'localStorage', 'sessionStorage', 'indexedDB', 'navigator',
    'setTimeout', 'setInterval', 'requestAnimationFrame']) {
    Object.defineProperty(context, name, { get() {
      sideEffectCalls.push(name)
      throw new Error(`Unexpected interaction card external API access: ${name}`)
    } })
  }
  context.window = context
  context.self = context
  vm.runInNewContext(compiled.outputText, context)
  const props = vue.reactive({ sessionToken: 7, sceneGeneration: 12, ...initialProps })
  const events = []
  const app = renderer.createApp({ render: () => vue.h(module.exports.default, {
    ...props, onPerform: (event, action, sessionToken, sceneGeneration) => events.push(['perform', event, action, sessionToken, sceneGeneration]),
  }) })
  app.mount(root)
  const all = (value = root) => [value, ...value.children.flatMap(child => all(child))]
  const choices = () => all().filter(value => value.props['data-cat-interaction-card'])
  const perform = () => all().find(value => Object.hasOwn(value.props, 'data-cat-interaction-perform'))
  const section = () => all().find(value => value.type === 'section')
  return { app, props, events, listeners, document, all, choices, perform, section, sideEffectCalls,
    text: () => all().map(value => value.text).join(' '),
    async select(index = 0, ...events) { choices()[index].props.onClick(events.length ? events[0] : click()); await vue.nextTick() },
    async visibility(value) { document.hidden = value; listeners.get('visibilitychange')(); await vue.nextTick() },
  }
}

function keyEvent(key, overrides = {}) {
  return { key, isComposing: false, keyCode: 0, stopped: false, prevented: false,
    stopPropagation() { this.stopped = true }, preventDefault() { this.prevented = true }, ...overrides }
}

function assertCleared(panel) {
  assert.equal(panel.perform(), undefined)
  assert.equal(panel.all().some(node => Object.hasOwn(node.props, 'data-cat-interaction-cancel')), false)
  assert.equal(panel.all().some(node => Object.hasOwn(node.props, 'data-cat-interaction-guide')), false)
  assert.equal(panel.all().some(node => Object.hasOwn(node.props, 'data-cat-interaction-readiness')), false)
  assert.ok(panel.choices().every(choice => choice.props['aria-pressed'] === false))
}

function expectedCatalogSummary(state) {
  const guide = cards.getCatInteractionRequestGuide('pet', state)
  const count = cards.CAT_INTERACTION_CARDS.filter(card => cards.getCatInteractionRequestGuide(card.id, state)?.canRequest).length
  const status = guide.blockers.length
    ? `暂不可请求：${guide.blockers.map(blocker => blocker.replace(/。$/, '')).join('、')}`
    : '请求条件满足'
  return `三种互动 · 选择前对照 · 本面板允许请求 ${count} / ${cards.CAT_INTERACTION_CARDS.length} 种 · ${status}`
}

function assertSelectedGuideSummary(c, action, state = eligiblePanel) {
  const guide = cards.getCatInteractionRequestGuide(action, state)
  const details = c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-guide'))
  assert.ok(details, 'selected guide is rendered from the real SFC')
  const summary = details.children.find(node => node.type === 'summary')
  const label = guide.canRequest
    ? '本面板可请求 · 不代表场景接受或完成'
    : '本面板暂不可请求 · 查看原因'
  assert.equal(summary.text, `${guide.label} · ${label} · 请求步骤与确认边界 · 展开仅阅读，不会请求互动`)
  assert.equal(details.children[0], summary)
  assert.equal(details.children.filter(node => node.type === 'summary').length, 1)
  assert.equal(summary.children.some(node => node.type === 'button'), false)
  for (const element of [details, summary]) {
    assert.ok(!Object.keys(element.props).some(key => key.startsWith('on')), 'native disclosure has no action handlers')
  }
  assert.equal(c.perform().props.disabled, !guide.canRequest, 'compact eligibility and button share the canonical guide')
  assert.equal(c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-readiness')).text, guide.readiness)
  const compact = c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-request-receipt-summary'))
  const condition = guide.canRequest ? '本面板无阻塞项' : `本面板有 ${guide.blockers.length} 项阻塞`
  const relation = cards.getCatInteractionReceiptRelation(action, c.props.receipt)
  assert.equal(compact.text, `请求条件：${condition}；回执关系：${relation} 请求路径：选卡后可信点击“请求：${cards.CAT_INTERACTION_CARDS.find(item => item.id === action).performLabel}”发起请求；只有当前有效场景新的真实互动 revision 才确认。`)
  assert.match(compact.text, /回执关系：/)
  assert.match(compact.text, /请求路径：选卡后可信点击“请求：/)
  assert.match(compact.text, /当前有效场景新的真实互动 revision/)
  assert.ok(!compact.text.includes('场景接受') && !compact.text.includes('完成进度'), 'compact summary does not reinterpret panel eligibility as scene acceptance/completion')
  assert.ok(!Object.keys(compact.props).some(key => key.startsWith('on')), 'request path is read-only explanatory content')
  const ordered = details.children.find(node => node.type === 'ol')
  assert.ok(summary.props.id?.endsWith(`-steps-${action}`))
  assert.equal(ordered.props['aria-labelledby'], summary.props.id)
  assert.equal(c.all().filter(node => node.props.id === summary.props.id).length, 1)
  assert.deepEqual(ordered.children.filter(node => node.type === 'li').map(node => node.text), guide.steps)
  assert.equal(c.all(details).find(node => Object.hasOwn(node.props, 'data-cat-interaction-explanation')).text,
    cards.getCatInteractionRequestExplanation(action))
  assert.equal(c.all(details).find(node => Object.hasOwn(node.props, 'data-cat-interaction-receipt-relation')).text,
    cards.getCatInteractionReceiptRelation(action, c.props.receipt))
  assert.deepEqual(c.sideEffectCalls, [])
  return { details, summary }
}

test('three immutable authored cards expose only pet/wand/yarn and reject non-ID values', () => {
  assert.deepEqual(cards.CAT_INTERACTION_CARDS.map(card => card.id), ['pet', 'wand', 'yarn'])
  assert.ok(Object.isFrozen(cards.CAT_INTERACTION_CARDS))
  assert.equal(new Set(cards.CAT_INTERACTION_CARDS.map(card => card.description)).size, 3)
  for (const card of cards.CAT_INTERACTION_CARDS) {
    assert.ok(Object.isFrozen(card))
    assert.equal(cards.isCatInteractionAction(card.id), true)
    assert.match(card.description, /选择卡片还不会/)
    assert.ok(card.label && card.performLabel)
  }
  for (const invalid of [undefined, null, '', 'cat', 'feed', 'PET', 'pet ', '__proto__', 'constructor', 1, ['pet'], { id: 'pet' }]) {
    assert.equal(cards.isCatInteractionAction(invalid), false)
  }
})

test('fixed helper explanations distinguish requests from matching and unrelated real-scene receipts', () => {
  assert.equal(cards.getCatInteractionRequestExplanation(null), '')
  assert.equal(cards.getCatInteractionReceiptRelation(null, 'pet'), '')
  assert.match(cards.getCatInteractionReceiptRelation('pet', null), /没有可对应的场景回执/)
  assert.match(cards.getCatInteractionReceiptRelation('pet', 'invalid'), /没有可对应的场景回执/)
  for (const card of cards.CAT_INTERACTION_CARDS) {
    const request = cards.getCatInteractionRequestExplanation(card.id)
    assert.match(request, new RegExp(card.performLabel))
    assert.match(request, /只会请求/)
    assert.match(request, /不代表请求成功或互动完成/)
    const related = cards.getCatInteractionReceiptRelation(card.id, card.id)
    assert.match(related, new RegExp(card.label))
    assert.match(related, /不代表本次选择或请求已成功/)
    const other = cards.CAT_INTERACTION_CARDS.find(item => item.id !== card.id)
    const unrelated = cards.getCatInteractionReceiptRelation(card.id, other.id)
    assert.match(unrelated, new RegExp(other.label))
    assert.match(unrelated, new RegExp(card.label))
    assert.match(unrelated, /不是所选/)
    assert.match(unrelated, /选择或请求不会改变回执/)
  }
})

test('request guide derives immutable fixed steps and strict panel eligibility for every allowed card', () => {
  for (const card of cards.CAT_INTERACTION_CARDS) {
    const guide = cards.getCatInteractionRequestGuide(card.id, eligiblePanel)
    assert.equal(guide.action, card.id)
    assert.equal(guide.label, card.label)
    assert.equal(guide.canRequest, true)
    assert.match(guide.readiness, /本面板当前允许请求/)
    assert.match(guide.readiness, /不保证开始或完成/)
    assert.equal(guide.steps.length, 3)
    assert.match(guide.steps[0], new RegExp(card.label))
    assert.match(guide.steps[0], /选择或展开步骤不会开始互动/)
    assert.match(guide.steps[1], new RegExp(card.performLabel))
    assert.match(guide.steps[1], /可信点击/)
    assert.match(guide.steps[1], /发送请求不代表成功或完成/)
    assert.match(guide.steps[2], /当前有效场景新的真实互动 revision/)
    assert.match(guide.steps[2], /已有回执不能证明下一次请求已完成/)
    assert.deepEqual(guide.blockers, [])
    assert.ok(Object.isFrozen(guide) && Object.isFrozen(guide.steps) && Object.isFrozen(guide.blockers))
    assert.throws(() => { guide.steps[0] = 'changed' }, TypeError)
    assert.throws(() => { guide.blockers.push('changed') }, TypeError)
    for (const blocked of [true, false, undefined, null, 1, 'true', {}, [], Symbol('state')]) {
      const unavailable = cards.getCatInteractionRequestGuide(card.id, blocked)
      assert.equal(unavailable.canRequest, false)
      assert.deepEqual(unavailable.blockers, Object.values(panelBlockers).map(([, unknown]) => unknown))
      assert.match(unavailable.readiness, /本面板当前不允许请求/)
      assert.match(unavailable.readiness, /仍须由你明确点击开始/)
      assert.match(unavailable.readiness, /场景仍会复核是否可用，不保证开始或完成/)
      assert.deepEqual(unavailable.steps, guide.steps)
    }
    assert.deepEqual(cards.getCatInteractionRequestGuide(card.id, eligiblePanel), guide, 'no hidden request/history state')
  }
})

test('all sixteen boolean panel combinations list every blocker for each card without inferring scene readiness', () => {
  const fields = Object.keys(eligiblePanel)
  for (let mask = 0; mask < 16; mask++) {
    const state = Object.fromEntries(fields.map((field, index) => [field, Boolean(mask & (1 << index))]))
    const original = { ...state }
    const expected = fields.filter(field => state[field] !== eligiblePanel[field]).map(field => panelBlockers[field][0])
    for (const card of cards.CAT_INTERACTION_CARDS) {
      const guide = cards.getCatInteractionRequestGuide(card.id, state)
      assert.equal(guide.canRequest, expected.length === 0)
      assert.deepEqual(guide.blockers, expected)
      for (const blocker of expected) assert.ok(guide.readiness.includes(blocker))
      for (const field of fields) {
        assert.equal(guide.readiness.includes(panelBlockers[field][0]), expected.includes(panelBlockers[field][0]))
        assert.ok(!guide.readiness.includes(panelBlockers[field][1]))
      }
      assert.match(guide.readiness, /场景仍会复核是否可用，不保证开始或完成/)
      assert.match(guide.steps[2], /已有回执不能证明下一次请求已完成/)
      assert.ok(Object.isFrozen(guide.blockers))
    }
    assert.deepEqual(state, original, 'derivation must not mutate panel flags')
  }
})

test('missing and invalid flags fail closed individually and in combinations without coercion or input leakage', () => {
  const hostile = { toString() { throw new Error('must not coerce panel flags') } }
  const invalidFlags = [undefined, null, 0, 1, NaN, '', 'true', 'false', '<script>visitor</script>', [], {}, hostile,
    new Boolean(false), Symbol('flag')]
  const fields = Object.keys(eligiblePanel)
  for (const field of fields) {
    const missing = { ...eligiblePanel }
    delete missing[field]
    assert.deepEqual(cards.getCatInteractionRequestGuide('pet', missing).blockers, [panelBlockers[field][1]])
    for (const invalid of invalidFlags) {
      for (const card of cards.CAT_INTERACTION_CARDS) {
        const state = Object.freeze({ ...eligiblePanel, [field]: invalid })
        const guide = cards.getCatInteractionRequestGuide(card.id, state)
        assert.equal(guide.canRequest, false)
        assert.deepEqual(guide.blockers, [panelBlockers[field][1]])
        assert.ok(guide.readiness.includes(panelBlockers[field][1]))
        assert.ok(!JSON.stringify(guide).includes('<script>visitor</script>'))
        const allUnknown = Object.fromEntries(fields.map(name => [name, invalid]))
        assert.deepEqual(cards.getCatInteractionRequestGuide(card.id, allUnknown).blockers,
          fields.map(name => panelBlockers[name][1]))
        const mixed = { visible: false, disabled: true, documentHidden: true, composing: true, [field]: invalid }
        assert.deepEqual(cards.getCatInteractionRequestGuide(card.id, mixed).blockers,
          fields.map(name => panelBlockers[name][name === field ? 1 : 0]))
      }
    }
  }
})

test('request guide fails closed for unknown and prototype-like actions without visitor text', () => {
  for (const action of [undefined, null, '', 'cat', 'feed', 'PET', 'pet ', '__proto__', 'constructor', 'toString', 1, ['pet'], { id: 'pet' }, '<script>visitor</script>']) {
    for (const state of [eligiblePanel, { ...eligiblePanel, composing: true }, null]) {
      assert.equal(cards.getCatInteractionRequestGuide(action, state), null)
    }
  }
})

test('comparison catalog derives immutable fixed descriptions and request/receipt relations without history', () => {
  for (const receipt of [null, 'pet', 'wand', 'yarn']) {
    const catalog = cards.getCatInteractionCatalog(receipt)
    assert.ok(Object.isFrozen(catalog))
    assert.deepEqual(catalog.map(entry => entry.id), ['pet', 'wand', 'yarn'])
    for (const [index, entry] of catalog.entries()) {
      assert.ok(Object.isFrozen(entry))
      assert.deepEqual(entry, {
        ...cards.CAT_INTERACTION_CARDS[index],
        requestExplanation: cards.getCatInteractionRequestExplanation(entry.id),
        receiptRelation: cards.getCatInteractionReceiptRelation(entry.id, receipt),
        readiness: cards.getCatInteractionRequestGuide(entry.id, undefined).readiness,
        readinessLabel: '本面板暂不允许请求',
      })
      assert.throws(() => { entry.description = 'changed' }, TypeError)
    }
    assert.deepEqual(cards.getCatInteractionCatalog(receipt), catalog, 'comparison stores no selection or request history')
  }
})

test('comparison catalog rejects unknown receipts and helpers reject unknown actions without coercion or text leakage', () => {
  const hostile = { toString() { throw new Error('must not coerce visitor input') } }
  const invalidValues = [undefined, null, '', 'feed', 'PET', 'pet ', '__proto__', 'constructor', 'toString',
    '<script>visitor</script>', 1, true, ['pet'], { id: 'pet' }, hostile, Symbol('pet')]
  const emptyCatalog = cards.getCatInteractionCatalog(null)
  for (const invalid of invalidValues) {
    assert.deepEqual(cards.getCatInteractionCatalog(invalid), emptyCatalog)
    assert.equal(cards.getCatInteractionRequestExplanation(invalid), '')
    assert.equal(cards.getCatInteractionReceiptRelation(invalid, 'pet'), '')
    assert.equal(cards.getCatInteractionRequestGuide(invalid, eligiblePanel), null)
    assert.equal(cards.isCatInteractionAction(invalid), false)
  }
})

test('catalog readiness reuses each card guide for all panel combinations independently of every receipt', () => {
  const fields = Object.keys(eligiblePanel)
  for (let mask = 0; mask < 16; mask++) {
    const state = Object.freeze(Object.fromEntries(fields.map((field, index) => [field, Boolean(mask & (1 << index))])))
    const original = { ...state }
    for (const receipt of [null, 'pet', 'wand', 'yarn']) {
      const catalog = cards.getCatInteractionCatalog(receipt, state)
      assert.ok(Object.isFrozen(catalog))
      assert.deepEqual(catalog.map(entry => entry.id), ['pet', 'wand', 'yarn'])
      for (const entry of catalog) {
        const guide = cards.getCatInteractionRequestGuide(entry.id, state)
        assert.equal(entry.readiness, guide.readiness)
        assert.equal(entry.readinessLabel, guide.canRequest ? '本面板允许请求 · 场景仍须复核' : '本面板暂不允许请求')
        assert.match(entry.readiness, /场景仍会复核是否可用，不保证开始或完成/)
        assert.equal(entry.receiptRelation, cards.getCatInteractionReceiptRelation(entry.id, receipt))
        assert.ok(Object.isFrozen(entry))
        assert.throws(() => { entry.readiness = 'ready' }, TypeError)
      }
      assert.deepEqual(catalog.map(entry => entry.readiness), cards.getCatInteractionCatalog(null, state).map(entry => entry.readiness),
        'receipts cannot grant panel eligibility or predict acceptance')
      assert.deepEqual(state, original)
    }
  }
})

test('catalog readiness fails closed for missing or malformed panel flags without coercion or retaining state', () => {
  const hostile = { toString() { throw new Error('must not coerce catalog state') } }
  const invalids = [undefined, null, 0, 1, '', 'false', [], {}, hostile, Symbol('state'), '<script>visitor</script>']
  for (const invalid of invalids) {
    const states = [invalid, ...Object.keys(eligiblePanel).map(field => ({ ...eligiblePanel, [field]: invalid }))]
    for (const state of states) {
      const catalog = cards.getCatInteractionCatalog('pet', state)
      for (const entry of catalog) {
        assert.equal(entry.readiness, cards.getCatInteractionRequestGuide(entry.id, state).readiness)
        assert.equal(entry.readinessLabel, '本面板暂不允许请求')
        assert.match(entry.readiness, /本面板当前不允许请求/)
        assert.match(entry.readiness, /仍须由你明确点击开始/)
      }
      assert.ok(!JSON.stringify(catalog).includes('<script>visitor</script>'))
    }
  }
  for (const field of Object.keys(eligiblePanel)) {
    const state = { ...eligiblePanel }
    delete state[field]
    assert.ok(cards.getCatInteractionCatalog(null, state).every(entry => entry.readiness.includes(panelBlockers[field][1])))
  }
  assert.deepEqual(cards.getCatInteractionCatalog(null), cards.getCatInteractionCatalog(null, undefined))
  const ready = cards.getCatInteractionCatalog(null, eligiblePanel)
  cards.getCatInteractionCatalog('wand', { ...eligiblePanel, disabled: true })
  assert.deepEqual(cards.getCatInteractionCatalog(null, eligiblePanel), ready, 'no readiness or receipt history')
})

test('rendered comparison catalog precedes selection and lists all fixed cards in one collapsed native disclosure', t => {
  const c = panel({ receipt: 'wand' })
  t.after(() => c.app.unmount())
  const details = c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-catalog'))
  assert.equal(details.type, 'details')
  assert.ok(!details.props.open)
  assert.equal(details.children.filter(node => node.type === 'summary').length, 1)
  const summary = details.children.find(node => node.type === 'summary')
  assert.ok(Object.hasOwn(summary.props, 'data-cat-interaction-count-summary'))
  assert.equal(summary.text, expectedCatalogSummary(eligiblePanel))
  const receipt = details.children.find(node => Object.hasOwn(node.props, 'data-cat-interaction-catalog-receipt'))
  assert.equal(receipt.text, '场景已确认：逗猫棒互动。（不代表本次请求完成）')
  assert.equal(c.all(details).filter(node => node.text?.includes('本面板允许请求 3 / 3 种')).length, 1)
  assert.ok(c.all().indexOf(details) < c.all().indexOf(c.choices()[0]))
  const entries = c.all(details).filter(node => Object.hasOwn(node.props, 'data-cat-interaction-catalog-entry'))
  assert.deepEqual(entries.map(node => node.props['data-cat-interaction-catalog-entry']), ['pet', 'wand', 'yarn'])
  for (const [index, entry] of entries.entries()) {
    const expected = cards.getCatInteractionCatalog('wand', eligiblePanel)[index]
    const texts = c.all(entry).map(node => node.text)
    for (const value of [expected.description, expected.requestExplanation, expected.receiptRelation, expected.readiness]) {
      assert.ok(texts.includes(value), `catalog renders fixed content: ${value}`)
    }
  }
  assert.equal(c.all(details).some(node => ['button', 'input', 'select', 'textarea', 'form'].includes(node.type)), false)
  assertCleared(c)
  assert.deepEqual(c.events, [])
})

test('comparison receipt relations react to parent receipts before any selection and fail closed for invalid input', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  const entries = () => c.all().filter(node => Object.hasOwn(node.props, 'data-cat-interaction-catalog-entry'))
  const summary = () => c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-count-summary'))
  const receiptSummary = () => c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-catalog-receipt'))
  const invalid = '<script>untrusted-receipt</script>'
  assert.equal(summary().text, expectedCatalogSummary(eligiblePanel))
  assert.equal(receiptSummary().text, '暂无场景回执（不代表本次请求完成）')
  for (const [receipt, expected] of [['pet', '场景已确认：摸摸麦麦。'], ['wand', '场景已确认：逗猫棒互动。'],
    ['yarn', '场景已确认：毛线球互动。'], [null, '暂无场景回执'], [invalid, '暂无场景回执'], [{ id: 'pet' }, '暂无场景回执']]) {
    c.props.receipt = receipt
    await vue.nextTick()
    assert.equal(summary().text, expectedCatalogSummary(eligiblePanel))
    assert.equal(receiptSummary().text, `${expected}（不代表本次请求完成）`)
    for (const entry of entries()) {
      const relation = c.all(entry).find(node => node.props.class === 'receipt-relation')
      assert.equal(relation.text, cards.getCatInteractionReceiptRelation(entry.props['data-cat-interaction-catalog-entry'], receipt))
    }
    assert.ok(!c.text().includes(invalid))
    assertCleared(c)
    assert.deepEqual(c.events, [])
  }
  c.props.receipt = 'pet'
  c.props.disabled = true
  await vue.nextTick()
  assert.equal(summary().text, expectedCatalogSummary({ ...eligiblePanel, disabled: true }))
  assert.equal(receiptSummary().text, '暂无场景回执（不代表本次请求完成）',
    'an ineligible panel cannot expose prior receipt in its compact comparison summary')
  for (const entry of entries()) {
    const relation = c.all(entry).find(node => node.props.class === 'receipt-relation')
    assert.equal(relation.text, cards.getCatInteractionReceiptRelation(entry.props['data-cat-interaction-catalog-entry'], null),
      'ineligible panel must not expose a stale parent receipt through comparison')
  }
  c.props.disabled = false
  await vue.nextTick()
  assert.match(c.all(entries()[0]).map(node => node.text).join(' '), /同类/)
  await c.visibility(true)
  assert.equal(entries().length, 0)
  await c.visibility(false)
  assertCleared(c)
  assert.deepEqual(c.events, [])
})

test('collapsed catalog names every concurrent request blocker and clears each one independently', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  const summary = () => c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-count-summary')).text
  assert.equal(summary(), expectedCatalogSummary(eligiblePanel))
  c.props.disabled = true
  await vue.nextTick()
  assert.equal(summary(), expectedCatalogSummary({ ...eligiblePanel, disabled: true }))
  c.section().props.onCompositionstart(keyEvent(''))
  await vue.nextTick()
  assert.equal(summary(), '三种互动 · 选择前对照 · 本面板允许请求 0 / 3 种 · 暂不可请求：面板已停用、输入法正在组合输入')
  c.props.disabled = false
  await vue.nextTick()
  assert.equal(summary(), expectedCatalogSummary({ ...eligiblePanel, composing: true }))
  c.section().props.onCompositionend(keyEvent(''))
  await vue.nextTick()
  assert.equal(summary(), expectedCatalogSummary(eligiblePanel))
  assert.deepEqual(c.events, [])
  assert.deepEqual(c.sideEffectCalls, [])
})

test('native catalog disclosure has no handlers or selection/request side effects and preserves native summary keys', async t => {
  const c = panel({ receipt: 'pet' })
  t.after(() => c.app.unmount())
  const details = c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-catalog'))
  assert.ok(c.all(details).every(node => !Object.keys(node.props).some(key => key.startsWith('on'))))
  const summary = details.children.find(node => node.type === 'summary')
  const originalProps = { ...c.props }
  for (const open of [true, false, true]) {
    // Model the browser-owned open property, not real browser disclosure activation.
    details.props.open = open
    await vue.nextTick()
    assertCleared(c)
    assert.deepEqual(c.events, [])
    assert.deepEqual({ ...c.props }, originalProps)
  }
  for (const handler of [c.section().props.onKeydown, c.section().props.onKeyup]) {
    for (const key of ['Enter', ' ', 'ArrowDown', 'ArrowUp', 'Home', 'End', 'Tab', 'Escape']) {
      const event = keyEvent(key, { target: summary })
      handler(event)
      assert.equal(event.prevented, false, 'native summary activation/navigation is not prevented')
      assert.equal(event.stopped, key !== 'Tab' && key !== 'Escape')
    }
  }
  await c.select(2)
  details.props.open = false
  await vue.nextTick()
  assert.equal(c.choices()[2].props['aria-pressed'], true, 'comparison cannot replace an explicit selection')
  assert.deepEqual(c.events, [])
  assert.equal(c.perform().text, `请求：${cards.CAT_INTERACTION_CARDS[2].performLabel}`)
})

test('all three candidate details start closed with card name and original readiness summaries, enclosing all long prose', t => {
  const c = panel({ receipt: 'wand' })
  t.after(() => c.app.unmount())
  const entries = c.all().filter(node => Object.hasOwn(node.props, 'data-cat-interaction-catalog-entry'))
  for (const [index, entry] of entries.entries()) {
    const expected = cards.getCatInteractionCatalog('wand', eligiblePanel)[index]
    const details = entry.children.find(node => node.props['data-cat-interaction-catalog-details'] === expected.id)
    assert.equal(details.type, 'details')
    assert.ok(!details.props.open, 'each candidate starts closed even when its outer catalog is opened')
    const summary = details.children.find(node => node.type === 'summary')
    assert.equal(summary.props['data-cat-interaction-catalog-summary'], expected.id)
    assert.equal(summary.text, `${expected.label} · ${expected.readinessLabel} · 查看条件与回执说明`)
    assert.equal(details.children.filter(node => node.type === 'summary').length, 1)
    assert.equal(details.children[0], summary, 'native summary is the first child')
    assert.equal(entry.children.filter(node => node.type === 'details').length, 1, 'reuse one disclosure per card')
    assert.ok(!entry.children.some(node => ['strong', 'p'].includes(node.type)),
      'no card name or long description remains outside the candidate disclosure')
    assert.ok(!c.all(entry).some(node => node !== details && node.type === 'details'), 'no extra nested disclosure')
    const descriptions = c.all(entry).filter(node => node.props.class === 'description')
    assert.equal(descriptions.length, 1, 'render the long description only once in each catalog entry')
    assert.equal(descriptions[0].parent, details)
    for (const text of [expected.description, expected.readiness, expected.requestExplanation, expected.receiptRelation]) {
      assert.ok(details.children.some(node => node.text === text), 'full canonical wording remains available on demand')
      assert.ok(!summary.text.includes(text))
    }
  }
  assertCleared(c)
  assert.deepEqual(c.events, [])
})

test('compact candidate summaries and disclosed details react to eligibility and receipts without requests or selection', async t => {
  const c = panel({ receipt: 'pet' })
  t.after(() => c.app.unmount())
  const outer = c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-catalog'))
  outer.props.open = true // Browser-owned state simulated by the custom renderer, not browser acceptance.
  const disclosures = c.all(outer).filter(node => Object.hasOwn(node.props, 'data-cat-interaction-catalog-details'))
  assert.equal(disclosures.length, 3)
  for (const details of disclosures) {
    assert.ok(c.all(details).every(node => !Object.keys(node.props).some(key => key.startsWith('on'))))
    for (const open of [true, false, true]) {
      details.props.open = open
      await vue.nextTick()
      assertCleared(c)
      assert.deepEqual(c.events, [])
    }
    const summary = details.children.find(node => node.type === 'summary')
    for (const guard of [c.section().props.onKeydown, c.section().props.onKeyup]) {
      for (const key of ['Enter', ' ', 'ArrowDown', 'ArrowUp', 'Home', 'End', 'Tab', 'Escape']) {
        const event = keyEvent(key, { target: summary })
        guard(event)
        assert.equal(event.prevented, false, 'browsing retains native summary keyboard behavior outside IME')
      }
    }
  }
  for (const disabled of [true, false]) {
    c.props.disabled = disabled
    await vue.nextTick()
    for (const composing of [true, false]) {
      c.section().props[composing ? 'onCompositionstart' : 'onCompositionend'](keyEvent(''))
      await vue.nextTick()
      for (const receipt of ['pet', 'wand', 'yarn', null, 'invalid']) {
        c.props.receipt = receipt
        await vue.nextTick()
        const expected = cards.getCatInteractionCatalog(disabled ? null : receipt, { ...eligiblePanel, disabled, composing })
        const panelState = { ...eligiblePanel, disabled, composing }
        assert.equal(c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-count-summary')).text,
          expectedCatalogSummary(panelState),
          'collapsed summary reflects canonical eligibility and every current blocker')
        for (const [index, details] of disclosures.entries()) {
          const entry = expected[index]
          assert.equal(c.all().find(node => node.props['data-cat-interaction-catalog-details'] === entry.id), details,
            'reactive updates preserve browser-owned disclosure identity')
          assert.equal(details.props.open, true, 'eligibility and receipt changes do not script disclosure state')
          assert.equal(details.children.find(node => node.type === 'summary').text,
            `${entry.label} · ${entry.readinessLabel} · 查看条件与回执说明`)
          assert.equal(details.children.find(node => node.props.class === 'description').text, entry.description)
          assert.equal(details.children.find(node => node.props.class === 'readiness').text, entry.readiness)
          assert.equal(details.children.find(node => node.props.class === 'receipt-relation').text, entry.receiptRelation)
        }
        assertCleared(c)
        assert.deepEqual(c.events, [], 'browsing, eligibility changes and receipts never dispatch')
        assert.deepEqual(c.sideEffectCalls, [], 'rendering and browsing never access network or storage APIs')
      }
    }
  }
  await c.select(1)
  for (const details of disclosures) details.props.open = false
  await vue.nextTick()
  assert.equal(c.choices()[1].props['aria-pressed'], true, 'closing candidate details does not change an explicit selection')
  assert.deepEqual(c.events, [])
})

test('browsing each named candidate summary retains IME guards without selecting, requesting or external API access', async t => {
  const c = panel({ receipt: 'yarn' })
  t.after(() => c.app.unmount())
  const outer = c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-catalog'))
  outer.props.open = true // Simulate native disclosure state; this is not a browser activation test.
  const originalProps = { ...c.props }
  const details = c.all(outer).filter(node => Object.hasOwn(node.props, 'data-cat-interaction-catalog-details'))
  assert.equal(details.length, 3)
  for (const [index, disclosure] of details.entries()) {
    const summary = disclosure.children.find(node => node.type === 'summary')
    assert.ok(summary.text.startsWith(`${cards.CAT_INTERACTION_CARDS[index].label} · `))
    for (const open of [true, false]) {
      disclosure.props.open = open
      await vue.nextTick()
      for (const handler of [c.section().props.onKeydown, c.section().props.onKeyup]) {
        for (const flags of [{ isComposing: true }, { keyCode: 229 }]) {
          for (const key of ['Enter', ' ', 'Escape', 'Tab']) {
            const event = keyEvent(key, { target: summary, ...flags })
            handler(event)
            assert.equal(event.stopped, true, 'IME keys cannot escape into room/panel controls')
            assert.equal(event.prevented, key !== 'Tab', 'IME cannot activate the disclosure or close the panel')
          }
        }
      }
      c.section().props.onCompositionstart(keyEvent(''))
      await vue.nextTick()
      assertCatalogReadiness(c, { ...eligiblePanel, composing: true })
      assert.ok(summary.text.includes('本面板暂不允许请求'))
      await c.select(index)
      assertCleared(c)
      c.section().props.onCompositionend(keyEvent(''))
      await vue.nextTick()
      assertCatalogReadiness(c, eligiblePanel)
      assert.ok(summary.text.includes(cards.getCatInteractionCatalog('yarn', eligiblePanel)[index].readinessLabel))
      assert.equal(disclosure.props.open, open, 'IME recovery does not control browser-owned open state')
      assertCleared(c)
      assert.deepEqual(c.events, [])
      assert.deepEqual(c.sideEffectCalls, [])
      assert.deepEqual({ ...c.props }, originalProps)
    }
  }
})

function assertCatalogReadiness(c, state) {
  const catalogSummary = c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-count-summary'))
  assert.equal(catalogSummary.text, expectedCatalogSummary(state))
  const list = c.all().find(node => node.type === 'ol' && node.props['aria-label'] === '互动请求条件对照')
  assert.ok(list)
  const descriptionId = list.props['aria-describedby']
  assert.ok(descriptionId)
  const descriptions = c.all().filter(node => node.props.id === descriptionId)
  assert.equal(descriptions.length, 1)
  assert.equal(descriptions[0].parent, list.parent)
  assert.match(descriptions[0].text, /展开不会请求互动/)
  assert.match(descriptions[0].text, /当前回执不证明下一次请求完成/)
  const entries = c.all().filter(node => Object.hasOwn(node.props, 'data-cat-interaction-catalog-entry'))
  assert.deepEqual(entries.map(node => node.props['data-cat-interaction-catalog-entry']), ['pet', 'wand', 'yarn'])
  for (const entry of entries) {
    const action = entry.props['data-cat-interaction-catalog-entry']
    const readiness = c.all(entry).filter(node => Object.hasOwn(node.props, 'data-cat-interaction-catalog-readiness'))
    assert.equal(readiness.length, 1)
    assert.equal(readiness[0].props['data-cat-interaction-catalog-readiness'], action)
    const guide = cards.getCatInteractionRequestGuide(action, state)
    assert.equal(readiness[0].text, guide.readiness)
    const card = cards.CAT_INTERACTION_CARDS.find(card => card.id === action)
    const details = entry.children.find(node => node.props['data-cat-interaction-catalog-details'] === action)
    const summary = details.children.find(node => node.type === 'summary')
    const label = guide.canRequest ? '本面板允许请求 · 场景仍须复核' : '本面板暂不允许请求'
    assert.equal(summary.text, `${card.label} · ${label} · 查看条件与回执说明`)
    const intro = details.children.find(node => node.props.class === 'description')
    const choice = c.choices().find(node => node.props['data-cat-interaction-card'] === action)
    assert.equal(intro.text, card.description)
    assert.ok(intro.props.id)
    assert.equal(choice.props['aria-describedby'], intro.props.id)
    assert.equal(c.all().filter(node => node.props.id === intro.props.id).length, 1)
    assert.equal(entry.children.some(node => node.type === 'p'), false, 'long descriptions stay inside details after state changes')
  }
  assert.deepEqual(c.sideEffectCalls, [])
}

test('preselection readiness reacts to composition, focus recovery and receipts without selecting or dispatching', async t => {
  const c = panel({ receipt: 'pet' })
  t.after(() => c.app.unmount())
  const details = c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-catalog'))
  assertCatalogReadiness(c, eligiblePanel)
  assert.match(c.text(), /三张卡共用面板资格，不表示场景里同样可用/)
  assert.match(c.text(), /允许请求后仍须先选卡，再可信点击“请求”按钮/)
  assert.match(c.text(), /先选卡片阅读说明，再点击“请求”按钮/)
  assert.doesNotMatch(c.text(), /再点击开始|再可信点击开始/)
  for (const recover of ['onCompositionend', 'onFocusout']) {
    c.section().props.onCompositionstart(keyEvent(''))
    await vue.nextTick()
    assertCatalogReadiness(c, { ...eligiblePanel, composing: true })
    for (const receipt of ['pet', 'wand', 'yarn', null]) {
      c.props.receipt = receipt
      await vue.nextTick()
      assertCatalogReadiness(c, { ...eligiblePanel, composing: true })
      assertCleared(c)
      assert.deepEqual(c.events, [])
    }
    await c.select(1)
    assertCleared(c)
    c.section().props[recover](keyEvent(''))
    await vue.nextTick()
    assertCatalogReadiness(c, eligiblePanel)
    assertCleared(c)
    assert.equal(c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-catalog')), details,
      'reactive comparison updates do not replace or script the native disclosure')
    assert.deepEqual(c.events, [], 'recovery is not a request')
  }
  for (let index = 0; index < 3; index++) {
    await c.select(index)
    assertCatalogReadiness(c, eligiblePanel)
    const selected = c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-readiness'))
    const row = c.all().find(node => node.props['data-cat-interaction-catalog-readiness'] === cards.CAT_INTERACTION_CARDS[index].id)
    assert.equal(selected.text, row.text, 'selected and preselection readiness share one eligibility model')
    assert.equal(c.events.length, index, 'catalog readiness and selection do not dispatch')
    const event = click()
    c.perform().props.onClick(event)
    await vue.nextTick()
    assert.deepEqual(c.events.at(-1), ['perform', event, cards.CAT_INTERACTION_CARDS[index].id, 7, 12])
    assertCatalogReadiness(c, eligiblePanel)
    assertCleared(c)
  }
})

test('catalog readiness follows disabled and hidden lifecycles without restoring cleared selections or replaying requests', async t => {
  for (const transition of ['disabled', 'visible', 'documentHidden']) {
    const c = panel({ receipt: 'pet' })
    t.after(() => c.app.unmount())
    const originalDetails = c.all().filter(node => Object.hasOwn(node.props, 'data-cat-interaction-catalog-details'))
    for (const details of originalDetails) details.props.open = true
    await c.select(1)
    const stale = c.perform().props.onClick
    if (transition === 'documentHidden') await c.visibility(true)
    else {
      c.props[transition] = transition === 'disabled'
      await vue.nextTick()
    }
    assertCleared(c)
    if (transition === 'disabled') assertCatalogReadiness(c, { ...eligiblePanel, disabled: true })
    else assert.equal(c.all().filter(node => Object.hasOwn(node.props, 'data-cat-interaction-catalog-readiness')).length, 0)
    stale(click())
    assert.deepEqual(c.events, [])
    if (transition === 'documentHidden') await c.visibility(false)
    else {
      c.props[transition] = transition !== 'disabled'
      await vue.nextTick()
    }
    assertCatalogReadiness(c, eligiblePanel)
    assertCleared(c)
    stale(click())
    assert.deepEqual(c.events, [], 'eligible catalog cannot revive an old confirmation')
    const recoveredDetails = c.all().filter(node => Object.hasOwn(node.props, 'data-cat-interaction-catalog-details'))
    for (const [index, details] of recoveredDetails.entries()) {
      if (transition === 'disabled') {
        assert.equal(details, originalDetails[index], 'disable does not replace the native disclosure')
        assert.equal(details.props.open, true)
      } else {
        assert.notEqual(details, originalDetails[index], 'hidden rows are removed rather than retained')
        assert.ok(!details.props.open, 'remounted candidate details start closed')
      }
    }
    assert.deepEqual(c.sideEffectCalls, [])
  }
})

test('catalog remains read-only across session and scene changes and unmount removes reactive rows and listeners', async () => {
  const c = panel({ receipt: 'yarn' })
  try {
    for (const property of ['sessionToken', 'sceneGeneration']) {
      await c.select(2)
      const stale = c.perform().props.onClick
      c.section().props.onCompositionstart(keyEvent(''))
      await vue.nextTick()
      assertCatalogReadiness(c, { ...eligiblePanel, composing: true })
      c.props[property] += 1
      await vue.nextTick()
      assertCatalogReadiness(c, eligiblePanel)
      assertCleared(c)
      stale(click())
      assert.deepEqual(c.events, [])
    }
    await c.select(0)
    const select = c.choices()[1].props.onClick
    const stale = c.perform().props.onClick
    c.app.unmount()
    assert.equal(c.listeners.size, 0)
    assert.equal(c.all().filter(node => Object.hasOwn(node.props, 'data-cat-interaction-catalog-readiness')).length, 0)
    c.props.disabled = true
    c.props.receipt = 'pet'
    c.props.sessionToken += 1
    c.props.sceneGeneration += 1
    await vue.nextTick()
    select(click())
    stale(click())
    assert.deepEqual(c.events, [])
    assert.equal(c.all().filter(node => node.type === 'section').length, 0)
  } finally { c.app.unmount() }
})

test('selected guide is a collapsed native disclosure with action-specific steps and no automatic dispatch', async t => {
  const c = panel({ receipt: 'pet' })
  t.after(() => c.app.unmount())
  let previousDetails
  for (let index = 0; index < 3; index++) {
    const card = cards.CAT_INTERACTION_CARDS[index]
    await c.select(index)
    const details = c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-guide'))
    assert.equal(details.type, 'details')
    assert.ok(!details.props.open, 'extra text is initially collapsed')
    assertSelectedGuideSummary(c, card.id)
    const ordered = details.children.find(node => node.type === 'ol')
    assert.deepEqual(ordered.children.filter(node => node.type === 'li').map(node => node.text), cards.getCatInteractionRequestGuide(card.id, eligiblePanel).steps)
    assert.ok(!Object.keys(details.props).some(key => key.startsWith('on')), 'disclosure needs no scripted action')
    assert.match(c.text(), /本面板当前允许请求/)
    assert.match(c.text(), /已有回执不能证明下一次请求已完成/)
    assert.equal(c.perform().props.disabled, false)
    if (previousDetails) assert.notEqual(details, previousDetails, 'switching actions resets the native disclosure')
    previousDetails = details
    assert.deepEqual(c.events, [], 'selection and guide rendering never request or confirm')
  }
  c.props.receipt = 'yarn'
  await vue.nextTick()
  assert.match(c.text(), /同类/)
  assert.match(c.text(), /已有回执不能证明下一次请求已完成/)
  assert.deepEqual(c.events, [])
})

test('selected disclosure clarification stays read-only for every card, receipt and IME eligibility state', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  for (const [index, card] of cards.CAT_INTERACTION_CARDS.entries()) {
    await c.select(index)
    const { details, summary } = assertSelectedGuideSummary(c, card.id)
    for (const composing of [false, true, false]) {
      c.section().props[composing ? 'onCompositionstart' : 'onCompositionend'](keyEvent(''))
      await vue.nextTick()
      for (const receipt of [null, 'pet', 'wand', 'yarn']) {
        c.props.receipt = receipt
        await vue.nextTick()
        const current = assertSelectedGuideSummary(c, card.id, { ...eligiblePanel, composing })
        assert.equal(current.summary, summary)
        assert.equal(current.details, details)
        assert.match(summary.text, /展开仅阅读，不会请求互动$/)
        assert.equal(c.all(summary).length, 1, 'clarification adds no nested controls or disclosure')
        for (const open of [true, false]) {
          // Simulate browser-owned open state, not browser gesture acceptance.
          details.props.open = open
          await vue.nextTick()
          assert.equal(c.choices()[index].props['aria-pressed'], true)
          assert.equal(c.props.receipt, receipt, 'reading does not change the parent receipt')
          assert.deepEqual(c.events, [], 'expansion, eligibility and receipt updates never request or confirm')
          assert.deepEqual(c.sideEffectCalls, [])
        }
      }
    }
  }
})

test('selected summary tracks canonical eligibility through IME and recovery without altering steps or confirming receipts', async t => {
  const c = panel({ receipt: null })
  t.after(() => c.app.unmount())
  for (const [index, card] of cards.CAT_INTERACTION_CARDS.entries()) {
    await c.select(index)
    const { details, summary } = assertSelectedGuideSummary(c, card.id)
    assert.ok(!details.props.open, 'selected steps start collapsed')
    // The renderer models an opened native details; no browser gesture is claimed.
    details.props.open = true
    for (const recover of ['onCompositionend', 'onFocusout']) {
      c.section().props.onCompositionstart(keyEvent(''))
      await vue.nextTick()
      for (const receipt of [null, 'pet', 'wand', 'yarn']) {
        c.props.receipt = receipt
        await vue.nextTick()
        const blocked = assertSelectedGuideSummary(c, card.id, { ...eligiblePanel, composing: true })
        assert.equal(blocked.summary, summary, 'eligibility updates preserve native summary identity')
        assert.equal(blocked.details, details)
        assert.equal(details.props.open, true)
        assert.match(c.text(), /输入法正在组合输入/)
        c.perform().props.onClick(click())
        assert.deepEqual(c.events, [], 'trusted click still cannot request during composition')
      }
      for (const guard of ['onKeydown', 'onKeyup']) {
        for (const key of ['Enter', ' ', 'Escape']) {
          const event = keyEvent(key, { target: summary })
          c.section().props[guard](event)
          assert.equal(event.prevented, true)
          assert.equal(event.stopped, true)
        }
      }
      c.section().props[recover](keyEvent(''))
      await vue.nextTick()
      assert.equal(assertSelectedGuideSummary(c, card.id).summary, summary)
      assert.deepEqual(c.events, [], 'recovered eligibility is not acceptance, completion or a request')
    }
  }
})

test('selected summary is removed by disabled visibility session and generation cleanup and never replays confirmation', async t => {
  for (const transition of ['disabled', 'visible', 'documentHidden', 'sessionToken', 'sceneGeneration']) {
    for (const [index, card] of cards.CAT_INTERACTION_CARDS.entries()) {
      const c = panel({ receipt: 'pet' })
      t.after(() => c.app.unmount())
      await c.select(index)
      const { details } = assertSelectedGuideSummary(c, card.id)
      details.props.open = true
      const stale = c.perform().props.onClick
      c.section().props.onCompositionstart(keyEvent(''))
      await vue.nextTick()
      assertSelectedGuideSummary(c, card.id, { ...eligiblePanel, composing: true })
      if (transition === 'documentHidden') await c.visibility(true)
      else {
        c.props[transition] = transition === 'disabled' ? true
          : transition === 'visible' ? false : c.props[transition] + 1
        await vue.nextTick()
      }
      assertCleared(c)
      stale(click())
      assert.deepEqual(c.events, [])
      if (transition === 'documentHidden') await c.visibility(false)
      else if (transition === 'disabled' || transition === 'visible') {
        c.props[transition] = transition === 'visible'
        await vue.nextTick()
      }
      assertCleared(c)
      stale(click())
      assert.deepEqual(c.events, [], 'restored panel or identities cannot revive a cleared guide')
      await c.select(index)
      const recovered = assertSelectedGuideSummary(c, card.id)
      assert.notEqual(recovered.details, details)
      assert.ok(!recovered.details.props.open, 'fresh selection remounts collapsed instructions')
      assert.deepEqual(c.events, [], 'reselection still needs a trusted second click')
      const event = click(0)
      c.perform().props.onClick(event)
      await vue.nextTick()
      assert.deepEqual(c.events, [['perform', event, card.id, c.props.sessionToken, c.props.sceneGeneration]])
      assertCleared(c)
      c.app.unmount()
      assert.equal(c.listeners.size, 0)
      stale(click())
      assert.equal(c.events.length, 1)
      assert.deepEqual(c.sideEffectCalls, [])
    }
  }
})

test('viewing selected summary preserves native keys and needs a trusted second click rather than eligibility or an old receipt', async t => {
  const c = panel({ receipt: 'yarn' })
  t.after(() => c.app.unmount())
  for (const [index, card] of cards.CAT_INTERACTION_CARDS.entries()) {
    await c.select(index, new TestMouseEvent('click'))
    assertCleared(c)
    await c.select(index)
    const { details, summary } = assertSelectedGuideSummary(c, card.id)
    details.props.open = true
    for (const guard of ['onKeydown', 'onKeyup']) {
      for (const key of ['Enter', ' ', 'ArrowDown', 'Tab', 'Escape']) {
        const event = keyEvent(key, { target: summary })
        c.section().props[guard](event)
        assert.equal(event.prevented, false, 'native summary activation and navigation remain available')
      }
    }
    assert.equal(c.events.length, index, 'selection and disclosure never dispatch')
    const handler = c.perform().props.onClick
    for (const event of [new TestMouseEvent('click'), new TestMouseEvent('pointerdown', { trusted: true })]) {
      handler(event)
      assertSelectedGuideSummary(c, card.id)
      assert.equal(c.events.length, index)
    }
    const event = click()
    handler(event)
    handler(click())
    await vue.nextTick()
    assert.deepEqual(c.events.at(-1), ['perform', event, card.id, 7, 12])
    assert.equal(c.events.length, index + 1, 'one explicit second click consumes the selection')
    assertCleared(c)
    assert.equal(c.props.receipt, 'yarn', 'request is not a new scene receipt')
  }
  assert.deepEqual(c.sideEffectCalls, [])
})

test('readiness follows composition and focus recovery without claiming scene acceptance or changing receipts', async t => {
  const c = panel({ receipt: 'wand' })
  t.after(() => c.app.unmount())
  await c.select(1)
  const readiness = () => c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-readiness')).text
  const handler = c.perform().props.onClick
  c.section().props.onCompositionstart(keyEvent(''))
  await vue.nextTick()
  assert.equal(readiness(), cards.getCatInteractionRequestGuide('wand', { ...eligiblePanel, composing: true }).readiness)
  assert.match(readiness(), /输入法正在组合输入/)
  assert.equal(c.perform().props.disabled, true)
  handler(click())
  assert.deepEqual(c.events, [])
  assert.match(c.text(), /已有回执不能证明下一次请求已完成/)
  c.section().props.onCompositionend(keyEvent(''))
  await vue.nextTick()
  assert.match(readiness(), /本面板当前允许请求/)
  assert.equal(c.perform().props.disabled, false)
  c.section().props.onCompositionstart(keyEvent(''))
  await vue.nextTick()
  c.section().props.onFocusout()
  await vue.nextTick()
  assert.match(readiness(), /本面板当前允许请求/)
  assert.deepEqual(c.events, [], 'recovery does not auto-request')
  handler(click())
  await vue.nextTick()
  assertCleared(c)
  assert.equal(c.events.length, 1)
  assert.match(c.text(), /场景已确认：逗猫棒互动。/, 'existing receipt stays unchanged, not a next-request result')
  await c.select(1)
  assert.match(c.text(), /已有回执不能证明下一次请求已完成/)
  assert.equal(c.events.length, 1)
})

test('rendered readiness and request button share reactive panel eligibility across cards, composition and receipts', async t => {
  const c = panel({ receipt: null })
  t.after(() => c.app.unmount())
  const readiness = () => c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-readiness'))
  for (let index = 0; index < cards.CAT_INTERACTION_CARDS.length; index++) {
    const card = cards.CAT_INTERACTION_CARDS[index]
    await c.select(index)
    const details = c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-guide'))
    for (const composing of [true, false, true, false]) {
      c.section().props[composing ? 'onCompositionstart' : 'onCompositionend'](keyEvent(''))
      await vue.nextTick()
      for (const receipt of [null, card.id, 'yarn']) {
        c.props.receipt = receipt
        await vue.nextTick()
        const expected = cards.getCatInteractionRequestGuide(card.id, { ...eligiblePanel, composing })
        assert.equal(readiness().text, expected.readiness)
        assert.equal(c.perform().props.disabled, !expected.canRequest)
        assert.equal(c.choices()[index].props['aria-pressed'], true)
        assert.equal(c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-guide')), details,
          'eligibility or receipt updates do not replace the selected guide')
        assert.match(c.text(), /已有回执不能证明下一次请求已完成/)
        assert.match(c.text(), /场景仍会复核是否可用，不保证开始或完成/)
        if (receipt === card.id) assert.match(c.text(), /不代表本次选择或请求已成功/)
        assert.deepEqual(c.events, [], 'eligibility and parent receipts cannot send requests or infer success')
      }
    }
  }
  assert.equal(c.all().filter(node => node.type === 'section').length, 1, 'no new panel')
})

test('disabled and hidden transitions remove selected readiness and require reselection after recovery, even during composition', async t => {
  for (const transition of ['disabled', 'visible', 'documentHidden']) {
    const c = panel({ receipt: 'pet' })
    t.after(() => c.app.unmount())
    await c.select()
    const stale = c.perform().props.onClick
    c.section().props.onCompositionstart(keyEvent(''))
    await vue.nextTick()
    assert.match(c.text(), /输入法正在组合输入/)
    assert.equal(c.perform().props.disabled, true)
    if (transition === 'documentHidden') await c.visibility(true)
    else {
      c.props[transition] = transition === 'disabled'
      await vue.nextTick()
    }
    assertCleared(c)
    stale(click())
    assert.deepEqual(c.events, [])
    if (transition === 'disabled') {
      assert.ok(c.choices().every(button => button.props.disabled === true))
      assert.ok(!c.text().includes('场景已确认：'))
    } else assert.equal(c.section(), undefined)
    if (transition === 'documentHidden') await c.visibility(false)
    else {
      c.props[transition] = transition !== 'disabled'
      await vue.nextTick()
    }
    assertCleared(c)
    assert.ok(!c.text().includes('输入法正在组合输入'))
    stale(click())
    assert.deepEqual(c.events, [], 'recovery cannot replay a cleared request')
    await c.select(2)
    const expected = cards.getCatInteractionRequestGuide('yarn', eligiblePanel)
    const readiness = c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-readiness'))
    assert.equal(readiness.text, expected.readiness)
    assert.equal(c.perform().props.disabled, !expected.canRequest)
    assert.match(c.text(), /不是所选“毛线球”的完成确认/)
    assert.deepEqual(c.events, [], 'reselection only restores the guide, not an action or completion')
  }
})

test('compiled component selects and explains without dispatch; explicit perform emits only one fixed ID', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  assertCleared(c)
  for (let index = 0; index < 3; index++) {
    const card = cards.CAT_INTERACTION_CARDS[index]
    await c.select(index, click(index % 2))
    assert.equal(c.events.length, index, 'selecting is never performing or completing')
    assert.match(c.text(), new RegExp(card.description))
    assert.equal(c.choices()[index].props['aria-pressed'], true)
    assert.equal(c.perform().text, `请求：${card.performLabel}`)
    const handler = c.perform().props.onClick
    const event = click(0) // Native keyboard activation has no pointer detail.
    handler(event)
    handler(click()) // A stale/double click cannot reuse the consumed selection.
    await vue.nextTick()
    assert.deepEqual(c.events.at(-1), ['perform', event, card.id, 7, 12])
    assert.equal(c.events.at(-1)[1], event, 'preserve original MouseEvent for parent revalidation')
    assertCleared(c)
  }
  assert.deepEqual(c.events.map(([name, , action]) => [name, action]), [['perform', 'pet'], ['perform', 'wand'], ['perform', 'yarn']])
})

test('only the chosen card is marked, independently of receipts and cleared on invalidation or dispatch', async t => {
  const c = panel({ receipt: 'pet' })
  t.after(() => c.app.unmount())
  const verify = selected => {
    assert.equal(c.choices().length, cards.CAT_INTERACTION_CARDS.length)
    const cancel = c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-cancel'))
    if (selected) assert.equal(cancel.text, `取消选择「${cards.CAT_INTERACTION_CARDS.find(card => card.id === selected).label}」`)
    else assert.equal(cancel, undefined)
    c.choices().forEach((button, index) => {
      const { id, label } = cards.CAT_INTERACTION_CARDS[index]
      assert.equal(button.text, label + (selected === id ? '（已选）' : ''))
      assert.equal(button.props['aria-pressed'], selected === id)
    })
  }
  verify(null)
  await c.select(1)
  verify('wand')
  await c.select(2)
  c.props.receipt = 'yarn'
  await vue.nextTick()
  verify('yarn')
  await c.visibility(true)
  await c.visibility(false)
  verify(null)
  await c.select(0)
  verify('pet')
  c.props.sceneGeneration++
  await vue.nextTick()
  verify(null)
  assert.deepEqual(c.events, [])
  await c.select(2)
  c.perform().props.onClick(click())
  await vue.nextTick()
  verify(null)
  assert.deepEqual(c.events.map(event => event[2]), ['yarn'])
})

test('receipt is a constrained live status and never follows selection or request dispatch', async t => {
  const c = panel({ receipt: null })
  t.after(() => c.app.unmount())
  const receipt = () => c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-receipt'))
  assert.equal(receipt().props['aria-live'], 'polite')
  assert.equal(receipt().props.role, 'status')
  assert.equal(receipt().text, '')
  await c.select(0)
  assert.equal(receipt().text, '', 'selection alone is not a receipt')
  const selectionDescription = () => c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-description'))
  assert.equal(selectionDescription().props.role, 'status')
  assert.equal(selectionDescription().props['aria-live'], 'polite')
  assert.equal(selectionDescription().props['aria-atomic'], 'true')
  const explanation = () => c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-explanation'))
  const relation = () => c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-receipt-relation'))
  assert.match(explanation().text, /只会请求“摸摸麦麦”/)
  assert.match(explanation().text, /不代表请求成功或互动完成/)
  assert.match(relation().text, /没有可对应的场景回执/)
  c.props.receipt = 'pet'
  await vue.nextTick()
  assert.match(relation().text, /同类/)
  assert.match(relation().text, /不代表本次选择或请求已成功/)
  c.props.receipt = 'wand'
  await vue.nextTick()
  assert.match(relation().text, /不是所选“摸摸麦麦”/)
  c.perform().props.onClick(click())
  await vue.nextTick()
  assert.equal(receipt().text, '场景已确认：逗猫棒互动。', 'request dispatch cannot change the parent-provided receipt')
  assert.equal(relation(), undefined, 'selection is consumed after the request')
  for (const [value, expected] of [['pet', '场景已确认：摸摸麦麦。'], ['wand', '场景已确认：逗猫棒互动。'], ['yarn', '场景已确认：毛线球互动。']]) {
    c.props.receipt = value
    await vue.nextTick()
    assert.equal(receipt().text, expected)
  }
  for (const invalid of ['cat', 'feed', 'explore', 'yes']) {
    c.props.receipt = invalid
    await vue.nextTick()
    assert.equal(receipt().text, '', `unknown receipt ${invalid} is rejected`)
  }
  c.props.receipt = 'wand'
  c.props.disabled = true
  await vue.nextTick()
  assert.equal(receipt().text, '', 'ineligible panel does not announce a receipt')
  c.props.disabled = false
  await vue.nextTick()
  assert.equal(receipt().text, '场景已确认：逗猫棒互动。')
  c.props.visible = false
  await vue.nextTick()
  assert.equal(receipt(), undefined, 'hidden panel unmounts its status region')
})

test('explicit cancel requires a trusted click and consumes selection without dispatch', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  await c.select(1)
  const cancel = () => c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-cancel'))
  assert.equal(cancel().text, '取消选择「逗猫棒」')
  const stalePerform = c.perform().props.onClick
  cancel().props.onClick(new TestMouseEvent('click'))
  assert.equal(c.perform() !== undefined, true, 'untrusted cancellation leaves the current selection intact')
  cancel().props.onClick(click())
  await vue.nextTick()
  assertCleared(c)
  assert.deepEqual(c.events, [], 'cancelling never dispatches an action')
  stalePerform(click())
  assert.deepEqual(c.events, [], 'a saved confirmation cannot outlive cancellation')
})

test('both selection and perform require trusted MouseEvent clicks', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  const invalid = [undefined, null, new Event('click'), new TestMouseEvent(),
    new TestMouseEvent('pointerdown', { trusted: true }), { type: 'click', isTrusted: true }]
  for (const event of invalid) {
    await c.select(0, event)
    assertCleared(c)
  }
  await c.select(1)
  const handler = c.perform().props.onClick
  for (const event of invalid) handler(event)
  assert.deepEqual(c.events, [])
  const event = click()
  handler(event)
  assert.deepEqual(c.events, [['perform', event, 'wand', 7, 12]])
})

test('disabled clears selection, disables choices, and invalidates saved confirmation handlers', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  await c.select(2)
  const stale = c.perform().props.onClick
  c.props.disabled = true
  await vue.nextTick()
  assertCleared(c)
  assert.ok(c.choices().every(button => button.props.disabled))
  await c.select()
  stale(click())
  assert.deepEqual(c.events, [])
  c.props.disabled = false
  await vue.nextTick()
  stale(click())
  assertCleared(c)
  assert.deepEqual(c.events, [])
})

test('panel token or scene generation changes invalidate selection and emit exact current identities only after reselection', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  for (const property of ['sessionToken', 'sceneGeneration']) {
    await c.select(1)
    const stale = c.perform().props.onClick
    c.props[property] += 1
    await vue.nextTick()
    assertCleared(c)
    stale(click())
    assert.deepEqual(c.events, [])
  }
  await c.select(2)
  const event = click()
  c.perform().props.onClick(event)
  assert.deepEqual(c.events, [['perform', event, 'yarn', 8, 13]])
})

test('parent hide and document hide clear selection with no automatic resume or action', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  await c.select()
  const stale = c.perform().props.onClick
  c.props.visible = false
  await vue.nextTick()
  assert.equal(c.section(), undefined)
  stale(click())
  c.props.visible = true
  await vue.nextTick()
  assertCleared(c)
  stale(click())
  await c.select(1)
  const beforeHide = c.perform().props.onClick
  // The click guard reads live visibility even before visibilitychange arrives.
  c.document.hidden = true
  beforeHide(click())
  await c.visibility(true)
  assert.equal(c.section(), undefined)
  await c.visibility(false)
  assertCleared(c)
  beforeHide(click())
  assert.deepEqual(c.events, [])
})

test('initially hidden/disabled panels cannot act; unmount clears state and removes its listener', async () => {
  for (const options of [{ props: { visible: false } }, { props: { disabled: true } }, { hidden: true }]) {
    const c = panel(options.props, options)
    await vue.nextTick()
    assert.equal(c.perform(), undefined)
    assert.equal(c.listeners.has('visibilitychange'), true)
    if (c.choices().length) await c.select()
    assert.deepEqual(c.events, [])
    c.app.unmount()
    assert.equal(c.listeners.size, 0)
  }
  const c = panel()
  await c.select()
  const select = c.choices()[0].props.onClick
  const stale = c.perform().props.onClick
  c.app.unmount()
  select(click())
  stale(click())
  assert.deepEqual(c.events, [])
  assert.equal(c.listeners.size, 0)
})

test('keyboard guards isolate room controls and preserve Escape/Tab, including during IME', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  const root = c.section()
  for (const guard of [root.props.onKeydown, root.props.onKeyup]) {
    for (const key of ['Escape', 'Tab']) {
      const plain = keyEvent(key)
      guard(plain)
      assert.equal(plain.stopped, false)
      assert.equal(plain.prevented, false)
      for (const overrides of [{ isComposing: true }, { keyCode: 229 }]) {
        const event = keyEvent(key, overrides)
        guard(event)
        assert.equal(event.stopped, true)
        assert.equal(event.prevented, key === 'Escape')
      }
    }
    for (const key of ['Enter', ' ', 'ArrowUp', 'w']) {
      const event = keyEvent(key)
      guard(event)
      assert.equal(event.stopped, true)
      assert.equal(event.prevented, false, 'native activation/navigation stays available')
    }
    for (const event of [keyEvent('Enter', { isComposing: true }), keyEvent(' ', { keyCode: 229 })]) {
      guard(event)
      assert.equal(event.stopped, true)
      assert.equal(event.prevented, true)
    }
  }
  root.props.onCompositionstart(keyEvent(''))
  await c.select()
  assertCleared(c)
  const enter = keyEvent('Enter')
  root.props.onKeydown(enter)
  assert.equal(enter.prevented, true)
  const escapeDuringComposition = keyEvent('Escape')
  root.props.onKeydown(escapeDuringComposition)
  assert.equal(escapeDuringComposition.stopped, true, 'composition Escape must not close the parent panel')
  assert.equal(escapeDuringComposition.prevented, true, 'composition Escape cancels the IME/menu key action')
  root.props.onCompositionend(keyEvent(''))
  const ordinaryEscape = keyEvent('Escape')
  root.props.onKeydown(ordinaryEscape)
  assert.equal(ordinaryEscape.stopped, false)
  assert.equal(ordinaryEscape.prevented, false)
  await c.select()
  const handler = c.perform().props.onClick
  const cancel = c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-cancel'))
  root.props.onCompositionstart(keyEvent(''))
  cancel.props.onClick(click())
  assert.equal(c.perform() !== undefined, true, 'IME composition blocks explicit cancellation clicks')
  handler(click(0))
  assert.deepEqual(c.events, [])
  root.props.onFocusout()
  const event = click(0)
  handler(event)
  assert.deepEqual(c.events, [['perform', event, 'pet', 7, 12]])
})

test('selection list retains its unique request-boundary description through selection and cleanup', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  const verify = () => {
    const list = c.all().find(node => node.props['aria-label'] === '选择猫咪互动')
    assert.equal(list.type, 'ul')
    const id = list.props['aria-describedby']
    assert.ok(id)
    const descriptions = c.all().filter(node => node.props.id === id)
    assert.equal(descriptions.length, 1)
    assert.match(descriptions[0].text, /先选卡片阅读说明，再点击“请求”按钮/)
    assert.match(descriptions[0].text, /这里只请求互动，是否可用及完成进度以场景为准/)
    assert.equal(id, c.section().props['aria-describedby'])
    assert.deepEqual(c.events, [])
  }
  verify()
  for (let index = 0; index < cards.CAT_INTERACTION_CARDS.length; index++) {
    await c.select(index)
    verify()
  }
  c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-cancel')).props.onClick(click())
  await vue.nextTick()
  assertCleared(c)
  verify()
  c.props.disabled = true
  await vue.nextTick()
  verify()
  c.props.disabled = false
  await c.visibility(true)
  assert.equal(c.section(), undefined)
  await c.visibility(false)
  assertCleared(c)
  verify()
  c.props.visible = false
  await vue.nextTick()
  assert.equal(c.section(), undefined)
  c.props.visible = true
  await vue.nextTick()
  verify()
  assert.deepEqual(c.sideEffectCalls, [])
})

test('goal chooser is a local decision aid and never expands the trusted action set', async t => {
  assert.deepEqual(cards.CAT_INTERACTION_GOALS.map(item => item.id), ['all', 'quiet', 'play'])
  assert.deepEqual(cards.getCatInteractionChoices('all').map(card => card.id), ['pet', 'wand', 'yarn'])
  assert.deepEqual(cards.getCatInteractionChoices('quiet').map(card => card.id), ['pet'])
  assert.deepEqual(cards.getCatInteractionChoices('play').map(card => card.id), ['wand', 'yarn'])
  for (const invalid of [undefined, null, 'pet', 'feed', '<script>']) assert.deepEqual(cards.getCatInteractionChoices(invalid), [])
  assert.ok(Object.isFrozen(cards.getCatInteractionChoices('quiet')))
  const c = panel()
  t.after(() => c.app.unmount())
  const goals = () => c.all().filter(node => Object.hasOwn(node.props, 'data-cat-interaction-goal'))
  const suggestion = () => c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-suggest'))
  assert.deepEqual(c.choices().map(node => node.props['data-cat-interaction-card']), ['pet', 'wand', 'yarn'])
  goals()[1].props.onClick(click())
  await vue.nextTick()
  assert.deepEqual(c.choices().map(node => node.props['data-cat-interaction-card']), ['pet'])
  assert.equal(goals()[1].props['aria-pressed'], true)
  assert.equal(suggestion().text, '帮我选一个')
  suggestion().props.onClick(click())
  await vue.nextTick()
  assert.equal(c.choices()[0].props['aria-pressed'], true)
  assert.equal(c.perform().text, '请求：开始摸摸麦麦')
  assert.deepEqual(c.events, [])
  assert.match(c.text(), /近距离陪伴/)
  goals()[2].props.onClick(click())
  await vue.nextTick()
  assert.deepEqual(c.choices().map(node => node.props['data-cat-interaction-card']), ['wand', 'yarn'])
  assertCleared(c)
  suggestion().props.onClick(click())
  await vue.nextTick()
  assert.equal(c.choices().find(node => node.props['aria-pressed'] === true).props['data-cat-interaction-card'], 'wand')
  suggestion().props.onClick(click())
  await vue.nextTick()
  assert.equal(c.choices().find(node => node.props['aria-pressed'] === true).props['data-cat-interaction-card'], 'yarn')
  assert.deepEqual(c.events, [])
})

test('goal and suggestion controls require trusted clicks and clear on invalidation without replay', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  const goal = () => c.all().find(node => node.props['data-cat-interaction-goal'] === 'play')
  const suggest = () => c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-suggest'))
  goal().props.onClick(new TestMouseEvent('click'))
  suggest().props.onClick(new TestMouseEvent('click'))
  await vue.nextTick()
  assert.deepEqual(c.choices().map(node => node.props['data-cat-interaction-card']), ['pet', 'wand', 'yarn'])
  assertCleared(c)
  goal().props.onClick(click())
  suggest().props.onClick(click())
  await vue.nextTick()
  assert.ok(c.choices().some(node => node.props['aria-pressed'] === true))
  c.props.sceneGeneration++
  await vue.nextTick()
  assertCleared(c)
  c.props.sceneGeneration--
  await c.visibility(true)
  await c.visibility(false)
  assertCleared(c)
  assert.deepEqual(c.events, [])
})

test('accessible fixed content has no text input, completion claim, scene, persistence or network dependency', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  const section = c.section()
  for (const key of ['aria-labelledby', 'aria-describedby']) {
    assert.ok(c.all().some(node => node.props.id === section.props[key]))
  }
  assert.deepEqual(c.choices().map(button => button.text), cards.CAT_INTERACTION_CARDS.map(card => card.label))
  assert.ok(c.choices().every(button => button.props.type === 'button'))
  await c.select()
  for (const id of c.perform().props['aria-describedby'].split(' ')) {
    assert.ok(c.all().some(node => node.props.id === id))
  }
  assert.match(c.text(), /是否可用及完成进度以场景为准/)
  assert.equal(c.all().filter(node => ['input', 'textarea', 'form', 'progress', 'dialog'].includes(node.type)).length, 0)
  const model = readFileSync(new URL('../src/nest/cat-interaction-cards.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(source + model, /localStorage|sessionStorage|indexedDB|fetch\s*\(|sendBeacon|setTimeout|setInterval|requestAnimationFrame|v-html|contenteditable|three|new (?:Date|Audio|Image)|emit\(['"](?:complete|progress|win)/)
  assert.deepEqual(Object.keys(script.bindings).filter(key => ['snapshot', 'status', 'text', 'progress', 'completed'].includes(key)), [])
  assert.equal(descriptor.styles.length, 1)
  assert.equal(descriptor.styles[0].scoped, true)
  assert.match(descriptor.styles[0].content, /min-height: 44px/)
  assert.match(descriptor.styles[0].content, /min-width: 44px/)
  assert.match(descriptor.styles[0].content, /button:focus-visible\s*\{[^}]*outline:/)
  const css = descriptor.styles[0].content
  assert.deepEqual(compileStyle({ source: css, filename: filename.pathname, id: 'cat-interaction-cards-test', scoped: true }).errors, [])
  assert.match(css, /prefers-reduced-motion: reduce/)
  assert.match(css, /\.gesture-card\.is-selected \.gesture-art, \.request-feedback svg\s*\{ animation: none; transform: none;/)
  assert.doesNotMatch(css, /infinite|animation-fill-mode|animation-play-state/)
})

const clueNode = (c, name) => c.all().find(node => Object.hasOwn(node.props, `data-cat-clue-${name}`))
const clueAnswers = c => c.all().filter(node => Object.hasOwn(node.props, 'data-cat-clue-answer'))
async function clueNext(c) {
  clueNode(c, 'next').props.onClick(click(0))
  await vue.nextTick()
}
async function clueGuess(c, action, ...events) {
  clueAnswers(c).find(node => node.props['data-cat-clue-answer'] === action).props.onClick(events.length ? events[0] : click(0))
  await vue.nextTick()
}

test('optional clue game starts collapsed and cycles all fixed riddles with wrong-answer retry and correct feedback', async t => {
  const c = panel({ receipt: 'yarn' })
  t.after(() => c.app.unmount())
  const game = c.all().find(node => Object.hasOwn(node.props, 'data-cat-clue-game'))
  assert.equal(game.type, 'details')
  assert.ok(!game.props.open)
  assert.equal(clueAnswers(c).length, 0)
  assert.equal(clueNode(c, 'next').text, '出一道题')
  const clues = new Set()
  for (let round = 0; round < 6; round++) {
    await clueNext(c)
    const expected = cards.CAT_INTERACTION_CARDS[round % 3].id
    const clue = c.all().find(node => Object.hasOwn(node.props, 'data-cat-clue'))
    clues.add(clue.text)
    assert.match(clue.text, new RegExp(`第 ${round % 3 + 1} / 3 题`))
    assert.equal(clueAnswers(c).length, 3)
    assert.ok(clueAnswers(c).every(node => node.props['aria-pressed'] === false && !node.props.disabled))
    await clueGuess(c, cards.CAT_INTERACTION_CARDS[(round + 1) % 3].id)
    assert.match(clueNode(c, 'feedback').text, /还不符合这条线索/)
    assert.equal(clueAnswers(c).filter(node => node.props['aria-pressed']).length, 1)
    await clueGuess(c, expected)
    assert.match(clueNode(c, 'feedback').text, /猜对了/)
    assert.match(clueNode(c, 'feedback').text, /不是场景响应，也不计互动进度/)
    assert.ok(clueAnswers(c).every(node => node.props.disabled))
    assert.equal(clueNode(c, 'next').text, '下一题，继续玩')
    await clueGuess(c, cards.CAT_INTERACTION_CARDS[(round + 1) % 3].id)
    assert.match(clueNode(c, 'feedback').text, /猜对了/, 'solved feedback cannot be overwritten')
    assertCleared(c)
    assert.deepEqual(c.events, [])
    assert.equal(c.props.receipt, 'yarn')
  }
  assert.equal(clues.size, 3)
  assert.deepEqual(c.sideEffectCalls, [])
})

test('clue game allows skipping and ending; stale round handlers cannot answer, skip or stop a fresh round', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  const oldStart = clueNode(c, 'next').props.onClick
  await clueNext(c)
  const oldAnswer = clueAnswers(c)[0].props.onClick
  const oldNext = clueNode(c, 'next').props.onClick
  const oldStop = clueNode(c, 'stop').props.onClick
  await clueNext(c)
  for (const stale of [oldStart, oldAnswer, oldNext, oldStop]) stale(click())
  await vue.nextTick()
  assert.match(c.all().find(node => Object.hasOwn(node.props, 'data-cat-clue')).text, /第 2 \/ 3 题/)
  assert.match(clueNode(c, 'feedback').text, /选一个答案试试/)
  clueNode(c, 'stop').props.onClick(click())
  await vue.nextTick()
  assert.equal(clueAnswers(c).length, 0)
  await clueNext(c)
  assert.match(c.all().find(node => Object.hasOwn(node.props, 'data-cat-clue')).text, /第 1 \/ 3 题/)
  const feedback = clueNode(c, 'feedback')
  for (const stale of [oldStart, oldAnswer, oldNext, oldStop]) stale(click())
  await vue.nextTick()
  assert.equal(clueNode(c, 'feedback').text, feedback.text)
  assertCleared(c)
  assert.deepEqual(c.events, [])
})

test('clue play stays independent of direct selection, preference suggestions, real receipts and trusted requests', async t => {
  const c = panel({ receipt: 'wand' })
  t.after(() => c.app.unmount())
  await c.select(2)
  await clueNext(c)
  await clueGuess(c, 'pet')
  assert.equal(c.choices()[2].props['aria-pressed'], true)
  assert.equal(c.perform().text, '请求：开始玩毛线球')
  c.props.receipt = 'pet'
  await vue.nextTick()
  assert.match(clueNode(c, 'feedback').text, /猜对了/)
  const event = click()
  c.perform().props.onClick(event)
  await vue.nextTick()
  assert.deepEqual(c.events, [['perform', event, 'yarn', 7, 12]])
  await clueNext(c)
  c.all().find(node => node.props['data-cat-interaction-goal'] === 'quiet').props.onClick(click())
  await vue.nextTick()
  c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-suggest')).props.onClick(click())
  await vue.nextTick()
  assert.equal(c.choices().length, 1)
  assert.equal(c.choices()[0].props['aria-pressed'], true)
  assert.equal(clueAnswers(c).length, 3, 'riddle answers are independent of the preference filter')
  await clueGuess(c, 'wand')
  assert.match(clueNode(c, 'feedback').text, /猜对了/)
  assert.equal(c.choices()[0].props['aria-pressed'], true)
  assert.equal(c.events.length, 1)
  assert.deepEqual(c.sideEffectCalls, [])
})

test('all clue controls require trusted clicks and live visibility, including keyboard-style activation', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  const invalid = [undefined, null, new Event('click'), new TestMouseEvent(),
    new TestMouseEvent('pointerdown', { trusted: true }), { type: 'click', isTrusted: true }]
  for (const event of invalid) clueNode(c, 'next').props.onClick(event)
  await vue.nextTick()
  assert.equal(clueAnswers(c).length, 0)
  await clueNext(c)
  for (const event of invalid) {
    clueNode(c, 'next').props.onClick(event)
    clueNode(c, 'stop').props.onClick(event)
    await clueGuess(c, 'pet', event)
  }
  assert.match(clueNode(c, 'feedback').text, /选一个答案试试/)
  c.document.hidden = true // Before visibilitychange, every game control reads live document visibility.
  clueNode(c, 'next').props.onClick(click())
  clueNode(c, 'stop').props.onClick(click())
  await clueGuess(c, 'pet')
  assert.match(clueNode(c, 'feedback').text, /选一个答案试试/)
  c.document.hidden = false
  await clueGuess(c, 'pet')
  assert.match(clueNode(c, 'feedback').text, /猜对了/)
  assert.deepEqual(c.events, [])
})

test('clue state clears on disable, hiding, scene or session changes and never replays detached handlers', async t => {
  for (const transition of ['disabled', 'visible', 'documentHidden', 'sessionToken', 'sceneGeneration']) {
    const c = panel()
    t.after(() => c.app.unmount())
    await clueNext(c)
    await clueGuess(c, 'wand')
    const stale = [clueNode(c, 'next').props.onClick, clueNode(c, 'stop').props.onClick, clueAnswers(c)[0].props.onClick]
    if (transition === 'documentHidden') await c.visibility(true)
    else {
      c.props[transition] = transition === 'disabled' ? true : transition === 'visible' ? false : c.props[transition] + 1
      await vue.nextTick()
    }
    for (const handler of stale) handler(click())
    if (transition === 'documentHidden') await c.visibility(false)
    else if (transition === 'disabled' || transition === 'visible') {
      c.props[transition] = transition === 'visible'
      await vue.nextTick()
    }
    for (const handler of stale) handler(click())
    await vue.nextTick()
    assert.equal(clueAnswers(c).length, 0)
    assert.equal(clueNode(c, 'feedback'), undefined)
    await clueNext(c)
    for (const handler of stale) handler(click())
    await vue.nextTick()
    assert.match(clueNode(c, 'feedback').text, /选一个答案试试/)
    assert.match(c.all().find(node => Object.hasOwn(node.props, 'data-cat-clue')).text, /第 1 \/ 3 题/)
    assertCleared(c)
    assert.deepEqual(c.events, [])
    assert.deepEqual(c.sideEffectCalls, [])
  }
})

test('IME clears clue rounds, blocks play and preserves direct selection; composition recovery never resumes play', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  await c.select(2)
  for (const recover of ['onCompositionend', 'onFocusout']) {
    await clueNext(c)
    const oldAnswer = clueAnswers(c)[0].props.onClick
    const oldNext = clueNode(c, 'next').props.onClick
    c.section().props.onCompositionstart(keyEvent(''))
    await vue.nextTick()
    assert.equal(clueAnswers(c).length, 0)
    assert.equal(clueNode(c, 'next').props.disabled, true)
    clueNode(c, 'next').props.onClick(click())
    oldAnswer(click())
    oldNext(click())
    await vue.nextTick()
    assert.equal(clueAnswers(c).length, 0)
    assert.equal(c.choices()[2].props['aria-pressed'], true)
    c.section().props[recover](keyEvent(''))
    await vue.nextTick()
    assert.equal(clueAnswers(c).length, 0)
    await clueNext(c)
    oldAnswer(click())
    oldNext(click())
    await vue.nextTick()
    assert.match(clueNode(c, 'feedback').text, /选一个答案试试/)
  }
  assert.deepEqual(c.events, [])
})

test('closing clue disclosure clears game without selection side effects; unmount removes all game state', async () => {
  const c = panel()
  try {
    await c.select(1)
    await clueNext(c)
    const game = c.all().find(node => Object.hasOwn(node.props, 'data-cat-clue-game'))
    const oldAnswer = clueAnswers(c)[0].props.onClick
    game.props.onToggle({ currentTarget: { open: false } })
    await vue.nextTick()
    assert.equal(clueAnswers(c).length, 0)
    assert.equal(c.choices()[1].props['aria-pressed'], true)
    game.props.onToggle({ currentTarget: { open: true } })
    await vue.nextTick()
    assert.equal(clueAnswers(c).length, 0, 'opening is not starting')
    await clueNext(c)
    oldAnswer(click())
    await vue.nextTick()
    assert.match(clueNode(c, 'feedback').text, /选一个答案试试/)
    const handlers = [clueNode(c, 'next').props.onClick, clueNode(c, 'stop').props.onClick, clueAnswers(c)[0].props.onClick]
    c.app.unmount()
    for (const handler of handlers) handler(click())
    await vue.nextTick()
    assert.equal(c.listeners.size, 0)
    assert.equal(clueAnswers(c).length, 0)
    assert.deepEqual(c.events, [])
    assert.deepEqual(c.sideEffectCalls, [])
  } finally { c.app.unmount() }
})

test('clue question, answer group and feedback have unique accessible associations without new inputs or continuous animation', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  await clueNext(c)
  const group = c.all().find(node => node.props['aria-label'] === '猜哪张互动卡')
  for (const id of group.props['aria-describedby'].split(' ')) {
    assert.equal(c.all().filter(node => node.props.id === id).length, 1)
  }
  const feedback = clueNode(c, 'feedback')
  assert.equal(feedback.props.role, 'status')
  assert.equal(feedback.props['aria-live'], 'polite')
  assert.equal(feedback.props['aria-atomic'], 'true')
  assert.ok(clueAnswers(c).every(node => node.props.type === 'button'))
  assert.equal(c.all().filter(node => ['input', 'textarea', 'form', 'progress', 'dialog'].includes(node.type)).length, 0)
  assert.deepEqual(c.sideEffectCalls, [])
})

test('three gesture illustrations animate selection only, not pre-existing or changed receipts', async t => {
  const c = panel({ receipt: 'pet' })
  t.after(() => c.app.unmount())
  const illustrations = () => c.all().filter(node => node.props.class === 'gesture-art')
  assert.equal(illustrations().length, 3)
  assert.equal(new Set(illustrations().map(svg => svg.children[0].props.d)).size, 3)
  for (const svg of illustrations()) {
    assert.equal(svg.props['aria-hidden'], 'true')
    assert.equal(svg.props.focusable, 'false')
    assert.ok(!Object.keys(svg.props).some(key => key.startsWith('on')))
  }
  const selected = () => c.all().filter(node => node.props['data-gesture'] && node.props.class.includes('is-selected'))
  assert.equal(selected().length, 0)
  for (let i = 0; i < 3; i++) {
    await c.select(i)
    assert.deepEqual(selected().map(node => node.props['data-gesture']), [cards.CAT_INTERACTION_CARDS[i].id])
    c.props.receipt = cards.CAT_INTERACTION_CARDS[(i + 1) % 3].id
    await vue.nextTick()
    assert.deepEqual(selected().map(node => node.props['data-gesture']), [cards.CAT_INTERACTION_CARDS[i].id])
  }
  assert.deepEqual(c.events, [])
})

test('request feedback follows trusted dispatch only and is cleared by new selection or lifecycle invalidation', async t => {
  const c = panel({ receipt: 'yarn' })
  t.after(() => c.app.unmount())
  const feedback = () => c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-request-feedback'))
  assert.equal(feedback(), undefined)
  await c.select()
  c.perform().props.onClick(new TestMouseEvent())
  await vue.nextTick()
  assert.equal(feedback(), undefined)
  c.perform().props.onClick(click())
  await vue.nextTick()
  assert.equal(c.events.length, 1)
  assertCleared(c)
  assert.match(c.all(feedback()).map(node => node.text).join(' '), /请求已发出：摸摸麦麦。不代表场景接受或完成/)
  assert.equal(c.props.receipt, 'yarn')
  c.props.receipt = 'wand'
  await vue.nextTick()
  assert.ok(feedback(), 'independent scene receipt does not fabricate a new request')
  await c.select(1)
  assert.equal(feedback(), undefined)
  for (const invalidate of [
    async () => { c.props.sessionToken++; await vue.nextTick() },
    async () => { c.props.sceneGeneration++; await vue.nextTick() },
    async () => { c.props.disabled = true; await vue.nextTick(); c.props.disabled = false; await vue.nextTick() },
    async () => { c.props.visible = false; await vue.nextTick(); c.props.visible = true; await vue.nextTick() },
    async () => { await c.visibility(true); await c.visibility(false) },
  ]) {
    await c.select()
    c.perform().props.onClick(click())
    await vue.nextTick()
    assert.ok(feedback())
    await invalidate()
    assert.equal(feedback(), undefined, 'invalidated request is not replayed')
  }
  assert.deepEqual(c.sideEffectCalls, [])
})

const selectionStory = c => c.all().find(node => Object.hasOwn(node.props, 'data-cat-selection-story'))
const requestFeedback = c => c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-request-feedback'))
const renderedText = (c, node) => c.all(node).map(value => value.text).join(' ')

function assertSelectionStory(c, action) {
  const story = selectionStory(c)
  assert.ok(story, 'actual Vue renderer mounts the selected action illustration')
  assert.equal(story.type, 'figure')
  assert.equal(story.props['data-cat-selection-story'], action)
  const card = cards.CAT_INTERACTION_CARDS.find(card => card.id === action)
  const text = renderedText(c, story)
  assert.ok(text.includes(`${card.label} · 动作小分镜`))
  assert.match(text, /仅选卡 · 未请求/)
  assert.match(text, /固定创作示意，非场景画面/)
  assert.match(text, /不表示互动正在发生或已完成/)
  assert.match(text, /真实回执独立显示在上方/)
  const tiles = c.all(story).filter(node => Object.hasOwn(node.props, 'data-cat-selection-pose'))
  assert.equal(tiles.length, 3)
  assert.equal(new Set(tiles.map(tile => tile.children.find(node => node.type === 'span').text)).size, 3)
  const transforms = new Set()
  for (const tile of tiles) {
    const svg = tile.children.find(node => node.type === 'svg')
    assert.equal(svg.props.viewBox, '0 0 72 64')
    assert.equal(svg.props['aria-hidden'], 'true')
    assert.equal(svg.props.focusable, 'false')
    assert.equal(svg.children.length, 3, 'cat silhouette, pose trail and original gesture are separate visible layers')
    assert.equal(svg.children[0].props.class, 'pose-cat')
    assert.equal(svg.children[1].props.class, 'pose-trail')
    assert.ok(svg.children[1].props.d)
    const gesture = svg.children[2]
    assert.equal(gesture.props.d, c.all().find(node => node.props['data-gesture'] === action).children[0].children[0].props.d)
    transforms.add(gesture.props.transform)
  }
  assert.equal(transforms.size, 3, 'each pose has an authored spatial transformation rather than three repeated icons')
  assert.ok(c.all(story).every(node => !Object.keys(node.props).some(key => key.startsWith('on'))),
    'still poses have no action, completion or animation callbacks')
  assert.equal(c.all(story).some(node => ['button', 'input', 'progress'].includes(node.type)), false)
  assert.deepEqual(c.sideEffectCalls, [])
  return story
}

test('local selection mounts three distinct still poses per card, independently of every real receipt', async t => {
  const c = panel({ receipt: 'pet' })
  t.after(() => c.app.unmount())
  assert.equal(selectionStory(c), undefined, 'a real receipt alone never creates a selected-card story')
  let previous
  const poseSets = new Set()
  for (const [index, card] of cards.CAT_INTERACTION_CARDS.entries()) {
    await c.select(index, click(0))
    const story = assertSelectionStory(c, card.id)
    assert.notEqual(story, previous, 'switching cards replaces the old story')
    previous = story
    poseSets.add(c.all(story).filter(node => node.type === 'path').map(node => `${node.props.d}|${node.props.transform}`).join(';'))
    for (const receipt of [null, 'pet', 'wand', 'yarn', '<script>invalid</script>', { id: 'pet' }]) {
      c.props.receipt = receipt
      await vue.nextTick()
      assert.equal(assertSelectionStory(c, card.id), story, 'parent receipt updates cannot advance or replace panel-only poses')
      assert.equal(requestFeedback(c), undefined)
      assert.deepEqual(c.events, [])
      assert.ok(!renderedText(c, story).includes('<script>'))
    }
  }
  assert.equal(poseSets.size, 3, 'each action has its own authored pose sequence')
})

test('still-pose selection, trusted request and real receipt stay three separate rendered states', async t => {
  const c = panel({ receipt: 'wand' })
  t.after(() => c.app.unmount())
  const receipt = () => c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-receipt')).text
  await c.select(2)
  assertSelectionStory(c, 'yarn')
  assert.equal(receipt(), '场景已确认：逗猫棒互动。')
  const perform = c.perform().props.onClick
  perform(new TestMouseEvent())
  await vue.nextTick()
  assertSelectionStory(c, 'yarn')
  assert.equal(requestFeedback(c), undefined)
  const event = click(0)
  perform(event)
  perform(click())
  await vue.nextTick()
  assert.equal(selectionStory(c), undefined, 'request consumes the local selection story, not a scene interaction')
  assert.match(renderedText(c, requestFeedback(c)), /请求已发出：毛线球。不代表场景接受或完成/)
  assert.deepEqual(c.events, [['perform', event, 'yarn', 7, 12]])
  assert.equal(receipt(), '场景已确认：逗猫棒互动。', 'dispatch cannot overwrite a pre-existing receipt')
  c.props.receipt = 'yarn'
  await vue.nextTick()
  assert.equal(receipt(), '场景已确认：毛线球互动。')
  assert.equal(selectionStory(c), undefined)
  await c.select(0)
  assertSelectionStory(c, 'pet')
  assert.equal(requestFeedback(c), undefined)
  assert.equal(receipt(), '场景已确认：毛线球互动。')
  assert.equal(c.events.length, 1)
  assert.deepEqual(c.sideEffectCalls, [])
})

test('recommendation and cancellation change still poses locally; clue play cannot select or advance them', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  const suggest = () => c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-suggest'))
  suggest().props.onClick(new TestMouseEvent())
  await vue.nextTick()
  assert.equal(selectionStory(c), undefined)
  suggest().props.onClick(click())
  await vue.nextTick()
  const original = assertSelectionStory(c, 'pet')
  await clueNext(c)
  await clueGuess(c, 'pet')
  assert.equal(assertSelectionStory(c, 'pet'), original, 'guessing correctly is not performing the illustrated action')
  suggest().props.onClick(click())
  await vue.nextTick()
  assertSelectionStory(c, 'wand')
  const cancel = c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-cancel'))
  cancel.props.onClick(click())
  await vue.nextTick()
  assert.equal(selectionStory(c), undefined)
  c.all().find(node => node.props['data-cat-interaction-goal'] === 'quiet').props.onClick(click())
  suggest().props.onClick(click())
  await vue.nextTick()
  assertSelectionStory(c, 'pet')
  c.all().find(node => node.props['data-cat-interaction-goal'] === 'play').props.onClick(click())
  await vue.nextTick()
  assert.equal(selectionStory(c), undefined, 'changing the preference removes the old illustration')
  assert.deepEqual(c.events, [])
  assert.deepEqual(c.sideEffectCalls, [])
})

test('IME clears still poses and request feedback without changing selection guards or replaying on recovery', async t => {
  for (const interrupt of ['composition', 'isComposing', 'keyCode']) {
    const c = panel({ receipt: 'yarn' })
    t.after(() => c.app.unmount())
    for (const state of ['selection', 'request']) {
      await c.select(1)
      assertSelectionStory(c, 'wand')
      if (state === 'request') {
        c.perform().props.onClick(click())
        await vue.nextTick()
        assert.ok(requestFeedback(c))
      }
      const eventsBefore = c.events.length
      if (interrupt === 'composition') c.section().props.onCompositionstart(keyEvent(''))
      else c.section().props.onKeydown(keyEvent('Enter', interrupt === 'isComposing' ? { isComposing: true } : { keyCode: 229 }))
      await vue.nextTick()
      assert.equal(selectionStory(c), undefined)
      assert.equal(requestFeedback(c), undefined)
      c.section().props.onCompositionend(keyEvent(''))
      c.section().props.onFocusout()
      await vue.nextTick()
      assert.equal(selectionStory(c), undefined, 'ending composition does not replay the local illustration')
      assert.equal(requestFeedback(c), undefined, 'ending composition does not replay dispatch feedback')
      assert.equal(c.events.length, eventsBefore)
      if (state === 'selection') {
        assert.equal(c.choices()[1].props['aria-pressed'], true, 'existing panel selection semantics are preserved')
        assert.equal(c.perform().props.disabled, false)
      }
      assert.equal(c.props.receipt, 'yarn', 'IME cleanup never mutates the real receipt prop')
    }
    assert.deepEqual(c.sideEffectCalls, [])
  }
})

test('selection story clears across hidden disabled session and scene lifecycle, with no automatic recovery', async t => {
  for (const transition of ['disabled', 'visible', 'documentHidden', 'sessionToken', 'sceneGeneration']) {
    const c = panel({ receipt: 'pet' })
    t.after(() => c.app.unmount())
    await c.select(2)
    const original = assertSelectionStory(c, 'yarn')
    const stalePerform = c.perform().props.onClick
    if (transition === 'documentHidden') await c.visibility(true)
    else {
      c.props[transition] = transition === 'disabled' ? true : transition === 'visible' ? false : c.props[transition] + 1
      await vue.nextTick()
    }
    assert.equal(selectionStory(c), undefined)
    if (transition === 'documentHidden') await c.visibility(false)
    else if (transition === 'disabled' || transition === 'visible') {
      c.props[transition] = transition === 'visible'
      await vue.nextTick()
    }
    stalePerform(click())
    await vue.nextTick()
    assert.equal(selectionStory(c), undefined)
    assert.equal(requestFeedback(c), undefined)
    assertCleared(c)
    assert.deepEqual(c.events, [])
    await c.select(0)
    assert.notEqual(assertSelectionStory(c, 'pet'), original)
    assert.deepEqual(c.sideEffectCalls, [])
  }
})

test('still-pose feedback unmounts without side effects and requires no animation or scheduling API', async () => {
  const c = panel({ receipt: 'pet' })
  await c.select(0)
  assertSelectionStory(c, 'pet')
  const stale = c.perform().props.onClick
  c.app.unmount()
  stale(click())
  c.props.receipt = 'yarn'
  await vue.nextTick()
  assert.equal(selectionStory(c), undefined)
  assert.equal(c.listeners.size, 0)
  assert.deepEqual(c.events, [])
  assert.deepEqual(c.sideEffectCalls, [], 'VM traps network, storage and timer/frame access during all renders and cleanup')
  const css = descriptor.styles[0].content
  assert.match(css, /\.pose-strip\s*\{[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/)
  assert.doesNotMatch(css, /(?:\.selection-story|\.pose-strip|\.pose-tile|\.pose-cat|\.pose-trail)[^{]*\{[^}]*(?:animation|transition):/,
    'the new feedback is equally static with or without reduced motion')
})

const paperGame = c => c.all().find(node => Object.hasOwn(node.props, 'data-cat-paper-chase'))
const paperNode = c => c.all().find(node => Object.hasOwn(node.props, 'data-cat-paper-node'))
const paperControl = (c, command) => c.all().find(node => Object.hasOwn(node.props, `data-cat-paper-${command}`))
const paperChoices = c => c.all().filter(node => Object.hasOwn(node.props, 'data-cat-paper-choice'))
function paperToggle(c, open) {
  const game = paperGame(c)
  game.open = open // Real HTMLDetailsElement.open, not merely an attribute in props.
  game.props.onToggle({ currentTarget: game })
}
async function paperClick(c, command, event = click(0)) {
  paperControl(c, command).props.onClick(event)
  await vue.nextTick()
}
async function paperChoose(c, choice) {
  paperChoices(c).find(node => node.props['data-cat-paper-choice'] === choice).props.onClick(click(0))
  await vue.nextTick()
}
async function paperStart(c) {
  paperToggle(c, true)
  await vue.nextTick()
  await paperClick(c, 'start')
  assert.equal(paperNode(c).props['data-cat-paper-node'], 'start')
}
function assertPaperQuiet(c) {
  assert.equal(paperNode(c), undefined)
  assert.equal(paperControl(c, 'ending'), undefined)
  assert.equal(paperChoices(c).length, 0)
}

// Tests below drive the actual compiled Vue template, never a stand-alone controller.
test('paper chase graph is immutable, bounded, authored and rejects unknown nodes and off-branch choices', () => {
  assert.equal(Object.keys(cards.CAT_PAPER_CHASE).length, 7)
  assert.ok(Object.isFrozen(cards.CAT_PAPER_CHASE))
  const endings = []
  function walk(id, seen = []) {
    assert.ok(!seen.includes(id), 'no cycles or unbounded in-round history')
    const node = cards.getCatPaperChaseNode(id)
    assert.ok(node && Object.isFrozen(node) && Object.isFrozen(node.choices))
    assert.ok(seen.length < 3, 'every route ends within three displayed steps')
    assert.ok(node.story.length < 160)
    assert.equal(new Set(node.choices.map(choice => choice.id)).size, node.choices.length)
    if (node.outcome) {
      assert.equal(node.choices.length, 0)
      endings.push([id, node.outcome])
    } else assert.equal(node.choices.length, 2)
    for (const choice of node.choices) {
      assert.ok(Object.isFrozen(choice))
      assert.equal(cards.getCatPaperChaseChoice(id, choice.id), choice)
      walk(choice.next, [...seen, id])
    }
  }
  walk(cards.CAT_PAPER_CHASE_START)
  assert.deepEqual(endings, [['porch', 'found'], ['basket', 'empty'], ['cushion', 'found'], ['yarn', 'empty']])
  for (const invalid of [null, undefined, {}, [], 0, '__proto__', 'constructor', 'toString', '<script>']) {
    assert.equal(cards.getCatPaperChaseNode(invalid), null)
    assert.equal(cards.getCatPaperChaseChoice('start', invalid), null)
  }
  assert.equal(cards.getCatPaperChaseChoice('start', 'porch'), null)
  assert.equal(cards.getCatPaperChaseChoice('window', 'cushion'), null)
})

test('paper chase starts collapsed and opening disclosure is not starting or requesting', async t => {
  const c = panel({ receipt: 'wand' })
  t.after(() => c.app.unmount())
  const game = paperGame(c)
  assert.equal(game.type, 'details')
  assert.ok(!game.props.open)
  assert.equal(game.children[0].type, 'summary')
  assert.match(game.children[0].text, /纸条寻踪（仅面板）/)
  assertPaperQuiet(c)
  await paperClick(c, 'start') // Even a simulated trusted detached/closed control is rejected.
  assertPaperQuiet(c)
  paperToggle(c, true)
  await vue.nextTick()
  assertPaperQuiet(c)
  assert.match(c.text(), /与真实互动请求／场景回执独立/)
  assert.match(c.text(), /不计陪伴、发现或徽章进度/)
  assert.deepEqual(c.events, [])
  assert.deepEqual(c.sideEffectCalls, [])
})

for (const [branch, ending, outcome] of [
  ['window', 'porch', 'found'], ['window', 'basket', 'empty'],
  ['shelf', 'cushion', 'found'], ['shelf', 'yarn', 'empty'],
]) {
  test(`rendered paper chase route ${branch} → ${ending} gives ${outcome}, restart and exit stay local`, async t => {
    const c = panel({ receipt: 'pet' })
    t.after(() => c.app.unmount())
    await paperStart(c)
    assert.equal(paperChoices(c).length, 2)
    assert.match(paperControl(c, 'step').text, /第 1 \/ 3 步 · 非互动进度/)
    assert.equal(paperControl(c, 'restart'), undefined)
    await paperChoose(c, branch)
    assert.equal(paperNode(c).props['data-cat-paper-node'], branch)
    assert.match(paperControl(c, 'step').text, /第 2 \/ 3 步/)
    assert.equal(paperChoices(c).length, 2)
    assert.equal(paperControl(c, 'ending'), undefined)
    assert.match(paperControl(c, 'story').text, branch === 'window' ? /迎着风/ : /脑袋休息/)
    await paperChoose(c, ending)
    assert.equal(paperNode(c).props['data-cat-paper-node'], ending)
    assert.match(paperControl(c, 'step').text, /第 3 \/ 3 步/)
    assert.equal(paperChoices(c).length, 0)
    assert.match(paperControl(c, 'ending').text, outcome === 'found' ? /找到纸条了/ : /这次没找到/)
    assert.match(paperControl(c, 'ending').text, /不是场景成功或互动完成，也不记录任何进度/)
    assertCleared(c)
    assert.equal(c.props.receipt, 'pet')
    await paperClick(c, 'restart')
    assert.equal(paperNode(c).props['data-cat-paper-node'], 'start')
    assert.equal(paperControl(c, 'ending'), undefined)
    await paperClick(c, 'stop')
    assertPaperQuiet(c)
    assert.deepEqual(c.events, [])
    assert.deepEqual(c.sideEffectCalls, [])
  })
}

test('paper chase detached step, terminal, start, exit and restart handlers cannot replay even before render flush', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  paperToggle(c, true)
  const start = paperControl(c, 'start').props.onClick
  start(click())
  start(click())
  await vue.nextTick()
  const rootChoices = paperChoices(c).map(node => node.props.onClick)
  const rootExit = paperControl(c, 'stop').props.onClick
  rootChoices[0](click())
  rootChoices[1](click()) // Same frame old choice cannot jump branches.
  rootExit(click())
  await vue.nextTick()
  assert.equal(paperNode(c).props['data-cat-paper-node'], 'window')
  const secondChoices = paperChoices(c).map(node => node.props.onClick)
  await paperChoose(c, 'porch')
  const restart = paperControl(c, 'restart').props.onClick
  const terminalExit = paperControl(c, 'stop').props.onClick
  await paperClick(c, 'restart')
  const stale = [start, ...rootChoices, rootExit, ...secondChoices, restart, terminalExit]
  for (const handler of stale) handler(click())
  await vue.nextTick()
  assert.equal(paperNode(c).props['data-cat-paper-node'], 'start')
  await paperChoose(c, 'shelf')
  await paperChoose(c, 'yarn')
  for (const handler of stale) handler(click())
  await vue.nextTick()
  assert.equal(paperNode(c).props['data-cat-paper-node'], 'yarn')
  await paperClick(c, 'stop')
  await paperStart(c)
  for (const handler of stale) handler(click())
  await vue.nextTick()
  assert.equal(paperNode(c).props['data-cat-paper-node'], 'start')
  assert.deepEqual(c.events, [])
  assert.deepEqual(c.sideEffectCalls, [])
})

test('every rendered paper control requires a trusted MouseEvent click and checks live document and disclosure visibility', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  const invalid = [undefined, null, new Event('click'), new TestMouseEvent(),
    new TestMouseEvent('keydown', { trusted: true }), { type: 'click', isTrusted: true }]
  async function reject(handlers, expected) {
    for (const handler of handlers) for (const event of invalid) handler(event)
    c.document.hidden = true // No visibilitychange yet: check live document.hidden.
    for (const handler of handlers) handler(click())
    c.document.hidden = false
    const game = paperGame(c)
    game.open = false // No toggle yet: check the real disclosure property.
    for (const handler of handlers) handler(click())
    game.open = true
    await vue.nextTick()
    assert.equal(paperNode(c)?.props['data-cat-paper-node'] ?? null, expected)
  }
  paperToggle(c, true)
  await reject([paperControl(c, 'start').props.onClick], null)
  await paperClick(c, 'start')
  await reject([...paperChoices(c).map(node => node.props.onClick), paperControl(c, 'stop').props.onClick], 'start')
  await paperChoose(c, 'window')
  await reject([...paperChoices(c).map(node => node.props.onClick), paperControl(c, 'stop').props.onClick], 'window')
  await paperChoose(c, 'porch')
  await reject([paperControl(c, 'restart').props.onClick, paperControl(c, 'stop').props.onClick], 'porch')
  await paperClick(c, 'restart', click(0)) // Browser-style keyboard click remains a click.
  assert.equal(paperNode(c).props['data-cat-paper-node'], 'start')
  assert.deepEqual(c.events, [])
})

test('all paper stages clear on disable, hide, session and scene changes with no stale-handler recovery', async t => {
  for (const stage of ['start', 'window', 'porch', 'basket']) {
    for (const transition of ['disabled', 'visible', 'documentHidden', 'sessionToken', 'sceneGeneration']) {
      const c = panel()
      t.after(() => c.app.unmount())
      await paperStart(c)
      if (stage !== 'start') await paperChoose(c, 'window')
      if (stage === 'porch' || stage === 'basket') await paperChoose(c, stage)
      const stale = [...paperChoices(c).map(node => node.props.onClick), paperControl(c, 'stop').props.onClick,
        paperControl(c, 'restart')?.props.onClick].filter(Boolean)
      if (transition === 'documentHidden') await c.visibility(true)
      else {
        c.props[transition] = transition === 'disabled' ? true : transition === 'visible' ? false : c.props[transition] + 1
        await vue.nextTick()
      }
      for (const handler of stale) handler(click())
      if (transition === 'documentHidden') await c.visibility(false)
      else if (transition === 'disabled' || transition === 'visible') {
        c.props[transition] = transition === 'visible'
        await vue.nextTick()
      }
      for (const handler of stale) handler(click())
      await vue.nextTick()
      assertPaperQuiet(c)
      await paperStart(c)
      for (const handler of stale) handler(click())
      await vue.nextTick()
      assert.equal(paperNode(c).props['data-cat-paper-node'], 'start', `${stage}/${transition}`)
      assert.deepEqual(c.events, [])
      assert.deepEqual(c.sideEffectCalls, [])
      c.app.unmount()
    }
  }
})

test('IME composition and keyCode 229 clear the paper chase without clearing direct request selection', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  await c.select(2)
  for (const recovery of ['onCompositionend', 'onFocusout']) {
    await paperStart(c)
    await paperChoose(c, 'shelf')
    const stale = paperChoices(c)[0].props.onClick
    c.section().props.onCompositionstart(keyEvent(''))
    await vue.nextTick()
    assertPaperQuiet(c)
    assert.equal(paperControl(c, 'start').props.disabled, true)
    await paperClick(c, 'start')
    assertPaperQuiet(c)
    c.section().props[recovery](keyEvent(''))
    await vue.nextTick()
    assertPaperQuiet(c)
    await paperStart(c)
    stale(click())
    await vue.nextTick()
    assert.equal(paperNode(c).props['data-cat-paper-node'], 'start')
    assert.equal(c.choices()[2].props['aria-pressed'], true)
    await paperClick(c, 'stop')
  }
  await paperStart(c)
  for (const overrides of [{ isComposing: true }, { keyCode: 229 }]) {
    await paperChoose(c, 'window')
    const event = keyEvent('Enter', overrides)
    c.section().props.onKeydown(event)
    await vue.nextTick()
    assertPaperQuiet(c)
    assert.ok(event.stopped && event.prevented)
    await paperStart(c)
  }
  assert.deepEqual(c.events, [])
  assert.deepEqual(c.sideEffectCalls, [])
})

test('closing and reopening paper details resets every story stage; detached disclosure events cannot clear a remount', async t => {
  const c = panel()
  t.after(() => c.app.unmount())
  await c.select(1)
  for (const stage of ['start', 'window', 'basket', 'porch']) {
    await paperStart(c)
    if (stage !== 'start') await paperChoose(c, 'window')
    if (stage === 'basket' || stage === 'porch') await paperChoose(c, stage)
    const stale = paperControl(c, 'stop').props.onClick
    paperToggle(c, false)
    await vue.nextTick()
    assertPaperQuiet(c)
    paperToggle(c, true)
    await vue.nextTick()
    assertPaperQuiet(c)
    stale(click())
    assert.equal(c.choices()[1].props['aria-pressed'], true)
  }
  const detached = paperGame(c)
  await c.visibility(true)
  await c.visibility(false)
  await paperStart(c)
  detached.props.onToggle({ currentTarget: detached })
  await vue.nextTick()
  assert.equal(paperNode(c).props['data-cat-paper-node'], 'start')
  assert.deepEqual(c.events, [])
})

test('paper play preserves actual card selection, receipt, clue quiz, preference and request flow independently', async t => {
  const c = panel({ receipt: 'wand' })
  t.after(() => c.app.unmount())
  await c.select(2)
  await clueNext(c)
  await paperStart(c)
  await paperChoose(c, 'shelf')
  await paperChoose(c, 'cushion')
  assert.equal(c.choices()[2].props['aria-pressed'], true)
  assertSelectionStory(c, 'yarn')
  assert.match(clueNode(c, 'feedback').text, /选一个答案试试/)
  assert.equal(c.props.receipt, 'wand')
  assert.deepEqual(c.events, [], 'even a found ending emits nothing')
  const ending = paperControl(c, 'ending').text
  for (const receipt of ['pet', 'yarn', null]) {
    c.props.receipt = receipt
    await vue.nextTick()
    assert.equal(paperControl(c, 'ending').text, ending)
  }
  const event = click()
  c.perform().props.onClick(event)
  await vue.nextTick()
  assert.deepEqual(c.events, [['perform', event, 'yarn', 7, 12]])
  assert.equal(paperControl(c, 'ending').text, ending)
  await paperClick(c, 'restart')
  c.all().find(node => node.props['data-cat-interaction-goal'] === 'quiet').props.onClick(click())
  await vue.nextTick()
  c.all().find(node => Object.hasOwn(node.props, 'data-cat-interaction-suggest')).props.onClick(click())
  await vue.nextTick()
  await clueGuess(c, 'pet')
  await paperChoose(c, 'window')
  await paperChoose(c, 'basket')
  assert.equal(c.choices()[0].props['aria-pressed'], true)
  assert.match(clueNode(c, 'feedback').text, /猜对了/)
  assert.equal(c.events.length, 1)
  assert.deepEqual(c.sideEffectCalls, [])
})

test('initially disabled or hidden panels cannot start paper play; unmount invalidates every paper handler', async () => {
  for (const [props, options] of [[{ disabled: true }, {}], [{ visible: false }, {}], [{}, { hidden: true }]]) {
    const c = panel(props, options)
    await vue.nextTick() // onMounted visibility sync must reach the rendered tree first.
    if (paperGame(c)) {
      paperToggle(c, true)
      await paperClick(c, 'start')
      assertPaperQuiet(c)
      c.props.disabled = false
      await vue.nextTick()
    } else if (options.hidden) await c.visibility(false)
    else { c.props.visible = true; await vue.nextTick() }
    await vue.nextTick()
    assertPaperQuiet(c)
    await paperStart(c)
    const handlers = [...paperChoices(c).map(node => node.props.onClick), paperControl(c, 'stop').props.onClick]
    await paperChoose(c, 'window')
    await paperChoose(c, 'porch')
    handlers.push(paperControl(c, 'restart').props.onClick)
    c.app.unmount()
    for (const handler of handlers) handler(click())
    await vue.nextTick()
    assert.equal(c.listeners.size, 0)
    assertPaperQuiet(c)
    assert.deepEqual(c.events, [])
    assert.deepEqual(c.sideEffectCalls, [])
  }
})

test('paper chase instances keep separate local state and accessible rendered choices with no timed animation', async t => {
  const a = panel()
  const b = panel()
  t.after(() => { a.app.unmount(); b.app.unmount() })
  await paperStart(a)
  await paperStart(b)
  await paperChoose(a, 'window')
  await paperChoose(b, 'shelf')
  assert.equal(paperNode(a).props['data-cat-paper-node'], 'window')
  assert.equal(paperNode(b).props['data-cat-paper-node'], 'shelf')
  for (const c of [a, b]) {
    const group = c.all(paperNode(c)).find(node => node.props.role === 'group')
    for (const attr of ['aria-labelledby', 'aria-describedby']) {
      for (const id of group.props[attr].split(' ')) assert.equal(c.all().filter(node => node.props.id === id).length, 1)
    }
    assert.ok(paperChoices(c).every(node => node.props.type === 'button' && !node.props.disabled && node.text.length > 0))
    assert.deepEqual(c.sideEffectCalls, [])
  }
  await paperChoose(a, 'porch')
  const ending = paperControl(a, 'ending')
  assert.equal(ending.props.role, 'status')
  assert.equal(ending.props['aria-live'], 'polite')
  assert.equal(ending.props['aria-atomic'], 'true')
  paperToggle(a, false)
  await vue.nextTick()
  assertPaperQuiet(a)
  assert.equal(paperNode(b).props['data-cat-paper-node'], 'shelf')
  assert.doesNotMatch(descriptor.styles[0].content, /\.paper[^{}]*\{[^}]*(?:animation|transition):/)
})


test('request handoff art uses the dispatched gesture but never turns parent receipts into a completion marker', async t => {
  const c = panel({ receipt: 'pet' })
  t.after(() => c.app.unmount())
  const paths = new Set()
  for (let i = 0; i < cards.CAT_INTERACTION_CARDS.length; i++) {
    const card = cards.CAT_INTERACTION_CARDS[i]
    await c.select(i)
    assert.equal(requestFeedback(c), undefined)
    c.perform().props.onClick(click())
    await vue.nextTick()
    const feedback = requestFeedback(c)
    const art = c.all(feedback).find(node => Object.hasOwn(node.props, 'data-cat-request-art'))
    assert.equal(art.props['data-cat-request-art'], card.id)
    assert.equal(art.props['aria-hidden'], 'true')
    assert.equal(art.props.viewBox, '0 0 96 32')
    paths.add(art.children[0].props.d)
    const openEnd = art.children.find(node => node.props.class === 'request-open-end')
    assert.ok(openEnd.props.d)
    assert.match(c.all(feedback).map(node => node.text).join(' '), /空框仅标示结果未在此确认/)
    for (const receipt of [card.id, null, 'yarn', 'invalid']) {
      c.props.receipt = receipt
      await vue.nextTick()
      assert.equal(requestFeedback(c), feedback)
      assert.equal(art.children.find(node => node.props.class === 'request-open-end'), openEnd)
      assert.equal(art.children[0].props.d, [...paths].at(-1))
      assert.equal(c.events.length, i + 1)
    }
  }
  assert.equal(paths.size, 3)
  await c.visibility(true)
  await c.visibility(false)
  assert.equal(requestFeedback(c), undefined)
  assert.deepEqual(c.sideEffectCalls, [])
})
