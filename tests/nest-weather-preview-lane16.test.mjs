import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as weather from '../src/nest/offline-weather-preview.ts'

const filename = new URL('../src/components/NestWeatherPreview.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor, errors } = parse(source, { filename: filename.pathname })
assert.deepEqual(errors, [])
// Compile the actual SFC template and script together, then mount with Vue's
// renderer. Trusted events below are explicit Node stand-ins, not browser proof.
const script = compileScript(descriptor, { id: 'weather-lane16', inlineTemplate: true })
const compiled = ts.transpileModule(script.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

class TestMouseEvent extends Event {
  constructor(type = 'click', trusted = true) {
    super(type, { cancelable: true })
    if (trusted) Object.defineProperty(this, 'isTrusted', { value: true })
  }
}
const click = () => new TestMouseEvent()
const node = (type, text = '') => ({ type, text, children: [], props: {}, parent: null })
const renderer = vue.createRenderer({
  createElement: type => node(type), createText: text => node('#text', text), createComment: text => node('#comment', text),
  setText: (target, text) => { target.text = text },
  setElementText: (target, text) => { target.children = []; target.text = text },
  patchProp: (target, key, _previous, value) => { target.props[key] = value },
  parentNode: target => target.parent,
  nextSibling: target => target.parent?.children[target.parent.children.indexOf(target) + 1] ?? null,
  remove(target) {
    if (target.parent) target.parent.children.splice(target.parent.children.indexOf(target), 1)
    target.parent = null
  },
  insert(target, parent, anchor = null) {
    if (target.parent) target.parent.children.splice(target.parent.children.indexOf(target), 1)
    const index = anchor ? parent.children.indexOf(anchor) : -1
    parent.children.splice(index < 0 ? parent.children.length : index, 0, target)
    target.parent = parent
  },
})

function panel(t, initial = {}) {
  const listeners = new Map()
  const document = {
    hidden: false,
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener(name, fn) { if (listeners.get(name) === fn) listeners.delete(name) },
  }
  const module = { exports: {} }
  const forbidden = () => { throw new Error('unexpected weather UI side effect') }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, MouseEvent: TestMouseEvent, document,
    Date: forbidden, fetch: forbidden, setTimeout: forbidden, setInterval: forbidden,
    requestAnimationFrame: forbidden,
    get localStorage() { return forbidden() }, get sessionStorage() { return forbidden() },
    require(name) {
      if (name === 'vue') return vue
      if (name === '@/nest/offline-weather-preview') return weather
      throw new Error(`Unexpected import: ${name}`)
    },
  })
  let props = { selected: 'auto', disabled: false, visible: true, ...initial }
  const events = []
  const root = node('root')
  const render = () => renderer.render(vue.h(module.exports.default, {
    ...props, onSelect: mode => events.push(mode),
  }), root)
  render()
  let disposed = false
  const unmount = () => { if (!disposed) { renderer.render(null, root); disposed = true } }
  t.after(unmount)
  const walk = target => [target, ...target.children.flatMap(walk)]
  const find = attr => walk(root).find(target => Object.hasOwn(target.props, attr))
  const option = mode => walk(root).find(target => target.props['data-weather-mode'] === mode)
  return {
    root, events, document, listeners, unmount, find, option,
    nodesById(id) { return walk(root).filter(target => target.props.id === id) },
    update(change) { props = { ...props, ...change }; render() },
    preview(mode, event = click()) { option(mode).props.onClick(event) },
    apply(event = click()) { find('data-weather-apply')?.props.onClick(event) },
    hide() { document.hidden = true; listeners.get('visibilitychange')() },
    catalogOptions() { const catalog = find('data-weather-catalog'); return catalog ? walk(catalog).filter(target => Object.hasOwn(target.props, 'data-weather-catalog-mode')) : [] },
    text(target = root) { return walk(target).map(target => target.text).join(' ') },
  }
}
const flush = () => vue.nextTick()

test('current illustration has an atomic live status owned only by parent selection', async t => {
  const component = panel(t)
  const status = () => component.find('data-weather-current')
  for (const { mode, label, description } of weather.OFFLINE_WEATHER_PREVIEW_GUIDE) {
    component.update({ selected: mode })
    await flush()
    assert.equal(status().props.role, 'status')
    assert.equal(status().props['aria-live'], 'polite')
    assert.equal(status().props['aria-atomic'], 'true')
    assert.equal(component.text(status()).trim(), `当前：${label}。${description}`)
    const candidate = weather.OFFLINE_WEATHER_PREVIEW_GUIDE.find(option => option.mode !== mode)
    component.preview(candidate.mode)
    await flush()
    assert.equal(component.text(status()).trim(), `当前：${label}。${description}`)
    component.apply()
    await flush()
    assert.equal(component.text(status()).trim(), `当前：${label}。${description}`, 'a request cannot announce the candidate as applied')
  }
  component.update({ selected: 'invalid' })
  await flush()
  assert.equal(component.text(status()).trim(), '当前：未知插画模式。')
  component.update({ selected: 'rain', visible: false })
  assert.equal(status(), undefined)
  component.update({ visible: true })
  assert.match(component.text(status()), /当前：细雨/)
})
function key(key, extra = {}) {
  return { key, type: 'keydown', keyCode: 0, isComposing: false, stopped: false, prevented: false,
    stopPropagation() { this.stopped = true }, preventDefault() { this.prevented = true }, ...extra }
}

// Each test below exercises this assignment's code only, without launching the app.
test('preview choice group retains its local text-only and separate-confirmation description across state changes', async t => {
  const component = panel(t)
  const walk = target => [target, ...target.children.flatMap(walk)]
  const verify = () => {
    const nodes = walk(component.root)
    const group = nodes.find(target => target.props.class === 'weather-options')
    assert.equal(group.props.role, 'group')
    assert.equal(group.props['aria-label'], '选择窗外插画的文字预演')
    const id = group.props['aria-describedby']
    assert.ok(id)
    const descriptions = nodes.filter(target => target.props.id === id)
    assert.equal(descriptions.length, 1)
    assert.match(component.text(descriptions[0]), /不是天气观测或预报/)
    assert.match(component.text(descriptions[0]), /选择按钮仅建立文字预演，应用仍需另一次可信点击确认/)
    return id
  }
  const id = verify()
  for (const selected of ['auto', 'rain', 'snow', 'cloud', 'invalid']) {
    component.update({ selected })
    await flush()
    assert.equal(verify(), id)
  }
  component.update({ selected: 'auto' })
  component.preview('rain')
  await flush()
  verify()
  component.find('data-weather-cancel').props.onClick(click())
  await flush()
  verify()
  component.update({ disabled: true })
  await flush()
  verify()
  component.update({ visible: false })
  assert.equal(walk(component.root).find(target => target.props.class === 'weather-options'), undefined)
  component.update({ visible: true, disabled: false })
  await flush()
  assert.equal(verify(), id)
  assert.equal(component.find('data-weather-apply'), undefined)
  assert.deepEqual(component.events, [], 'description updates never request application')
})

test('four immutable authored meanings and all current-to-proposed pairs are finite', () => {
  assert.deepEqual(weather.OFFLINE_WEATHER_PREVIEW_GUIDE.map(option => option.mode), ['auto', 'rain', 'cloud', 'snow'])
  assert.ok(Object.isFrozen(weather.OFFLINE_WEATHER_PREVIEW_GUIDE))
  for (const current of weather.OFFLINE_WEATHER_PREVIEW_GUIDE) {
    assert.ok(Object.isFrozen(current))
    assert.ok(current.label && current.description)
    assert.equal(weather.offlineWeatherPreviewGuide(current.mode), current)
    for (const proposed of weather.OFFLINE_WEATHER_PREVIEW_GUIDE) {
      const comparison = weather.offlineWeatherPreviewComparison(current.mode, proposed.mode)
      assert.equal(comparison.current, current)
      assert.equal(comparison.proposed, proposed)
      assert.equal(comparison.changed, current !== proposed)
    }
  }
  for (const invalid of ['storm', '', null, undefined, {}, '__proto__']) {
    assert.equal(weather.offlineWeatherPreviewGuide(invalid), null)
    assert.equal(weather.offlineWeatherPreviewComparison('auto', invalid), null)
    assert.equal(weather.offlineWeatherPreviewComparison(invalid, 'rain'), null)
  }
})

test('existing controller contract and supplied-date sampling remain unchanged', () => {
  const date = new Date(2026, 0, 15, 18, 30)
  const controller = weather.createOfflineWeatherPreviewController()
  assert.deepEqual(Object.keys(controller), ['getMode', 'setMode', 'reset', 'sample'])
  const out = controller.sample(date)
  const before = { ...out, cycle: { ...out.cycle } }
  const dateTime = date.getTime()
  for (const mode of ['rain', 'cloud', 'snow']) {
    controller.setMode(mode)
    assert.equal(controller.sample(date, out), out)
    assert.equal(out.kind, mode)
    assert.equal(out.previewMode, mode)
    assert.equal(out.season, before.season)
    assert.deepEqual(out.cycle, before.cycle)
    assert.equal(date.getTime(), dateTime)
  }
  controller.reset()
  assert.deepEqual(controller.sample(date, out), before)
})

test('native preselection disclosure lists all authored modes against current parent selection without actions', async t => {
  for (const guide of weather.OFFLINE_WEATHER_PREVIEW_GUIDE) {
    const component = panel(t, { selected: guide.mode })
    const catalog = component.find('data-weather-catalog')
    const section = component.find('data-weather-preview')
    const summary = catalog.children.find(child => child.type === 'summary')
    assert.ok(summary)
    assert.equal(catalog.props.open, undefined, 'native disclosure starts collapsed')
    assert.equal(catalog.props.onToggle, undefined)
    assert.equal(catalog.props.onClick, undefined)
    assert.equal(summary.props.onClick, undefined)
    assert.equal(summary.props.onKeydown, undefined)
    assert.ok(section.children.indexOf(catalog) < section.children.findIndex(child => child.props.class === 'weather-options'))
    assert.match(component.text(catalog), new RegExp(`当前：${guide.label}`))
    const rows = component.catalogOptions()
    assert.deepEqual(rows.map(row => row.props['data-weather-catalog-mode']), ['auto', 'rain', 'cloud', 'snow'])
    for (const [index, row] of rows.entries()) {
      const option = weather.OFFLINE_WEATHER_PREVIEW_GUIDE[index]
      const comparison = weather.offlineWeatherPreviewComparison(guide.mode, option.mode)
      const application = weather.offlineWeatherPreviewApplication(guide.mode, option.mode, false, {
        available: true, unavailableReason: '',
      })
      assert.ok(component.text(row).includes(option.description))
      assert.equal(component.text(row).includes('（当前）'), !comparison.changed)
      assert.equal(row.props['data-weather-catalog-changed'], comparison.changed)
      assert.equal(row.props['data-weather-catalog-eligible'], true)
      assert.ok(component.text(row).includes(`当前 → 候选：${guide.label} → ${option.label}`))
      const summary = row.children.find(child => Object.hasOwn(child.props, 'data-weather-catalog-summary'))
      assert.ok(summary)
      assert.match(component.text(summary), comparison.changed
        ? /候选与当前不同.*尚未创建预演，也未确认或应用/
        : /候选与当前相同；无需预演或应用/)
      const unmetList = row.children.find(child => Object.hasOwn(child.props, 'data-weather-catalog-unmet'))
      assert.ok(unmetList, 'catalog always lacks its own trusted preview/confirmation')
      assert.deepEqual(unmetList.children.filter(item => item.type === 'li').map(item => item.props['data-unmet-condition']),
        application.conditions.filter(condition => !condition.satisfied).map(condition => condition.key))
      const effects = row.children.find(child => child.type === 'ul' && child !== unmetList).children.filter(child => child.type === 'li')
      assert.deepEqual(effects.map(effect => [effect.props['data-weather-catalog-effect'], component.text(effect)]),
        application.effects.map(effect => [effect.key, effect.text]))
      assert.deepEqual(unmetList.children.filter(condition => condition.type === 'li').map(condition => component.text(condition)),
        application.conditions.filter(condition => !condition.satisfied).map(condition => `尚未满足：${condition.text}`))
      assert.match(component.text(row), comparison.changed ? /面板具备资格/ : /无需预演或应用/)
      assert.equal(row.props.onClick, undefined)
      assert.ok(row.children.every(child => child.props.onClick === undefined))
    }
    assert.match(component.text(catalog), /可信点击选择后再单独确认.*原父级校验/)
    // Host-renderer stand-in for native open/close; no browser behavior claimed.
    for (const open of [true, false, true]) {
      catalog.props.open = open
      section.props.onClick({ stopPropagation() {} })
      await flush()
      assert.equal(component.find('data-weather-comparison'), undefined)
      assert.equal(component.find('data-weather-apply'), undefined)
      assert.deepEqual(component.events, [])
    }
  }
})

// The host renderer does not implement browser disclosure layout. This projection
// follows native closed-details semantics to inspect the initially visible copy.
function disclosedText(target) {
  const children = target.type === 'details' && !target.props.open
    ? target.children.filter(child => child.type === 'summary') : target.children
  return [target.text, ...children.map(disclosedText)].join(' ')
}
function candidateLabel(component, row) {
  return component.text(row.children.find(child => child.type === 'summary'))
}
function assertCandidateLabel(component, row, model) {
  assert.equal(candidateLabel(component, row),
    `${model.label}${model.changed ? '' : '（当前）'} · ${model.changed ? '候选不同' : '无需切换'} · ${model.panelEligible ? '面板具备资格' : '面板暂无资格'} · 目录待满足 ${model.unmetConditions.length} 项`)
}
function assertCatalogOverview(component, selected, eligible, reason = '') {
  const model = weather.offlineWeatherPreviewCatalog(selected, eligible, reason)
  const overview = component.find('data-weather-catalog-count-summary')
  assert.ok(overview, 'count summary remains visible beside the collapsed directory')
  assert.equal(overview.props.role, 'status')
  assert.equal(overview.props['aria-live'], 'polite')
  assert.equal(overview.props['aria-atomic'], 'true')
  assert.equal(component.find('data-weather-preview').children.indexOf(overview)
    < component.find('data-weather-preview').children.indexOf(component.find('data-weather-catalog')), true)
  assert.equal(component.text(component.find('data-weather-catalog-current')),
    model?.current.label ?? '未知插画模式')
  const candidates = model?.options.filter(option => option.changed) ?? []
  assert.equal(component.text(component.find('data-weather-catalog-changed-count')), String(candidates.length))
  assert.equal(component.text(component.find('data-weather-catalog-eligible-count')),
    String(candidates.filter(option => option.panelEligible).length))
  assert.match(component.text(overview), /仅为目录资格计数，不创建预演、不确认或应用/)
  assert.match(component.text(overview), /真实申请仍须可信选择，再由另一次可信点击确认/)
  assert.equal(overview.props.onClick, undefined)
  assert.equal(overview.props.onKeydown, undefined)
  assert.equal(component.find('data-weather-catalog').props.open, undefined)
  assert.equal(component.find('data-weather-comparison'), undefined)
  assert.equal(component.find('data-weather-apply'), undefined)
  assert.deepEqual(component.events, [])
}

for (const selected of weather.OFFLINE_WEATHER_PREVIEW_MODES) {
  test(`${selected}: nested native candidate disclosures stay closed, reactive and read-only across panel states`, async t => {
    const component = panel(t, { selected })
    const assertRows = (eligible, reason = '') => {
      const model = weather.offlineWeatherPreviewCatalog(selected, eligible, reason)
      const catalog = component.find('data-weather-catalog')
      const rows = component.catalogOptions()
      assert.equal(rows.length, 4)
      for (const [index, row] of rows.entries()) {
        const option = model.options[index]
        assert.equal(row.type, 'details')
        assert.equal(row.props.open, undefined, 'each candidate starts closed without a binding')
        assert.equal(row.props.onToggle, undefined)
        assert.equal(row.props.onClick, undefined)
        const summary = row.children.find(child => child.type === 'summary')
        assert.ok(summary)
        assert.equal(summary.props.onClick, undefined)
        assert.equal(summary.props.onKeydown, undefined)
        assertCandidateLabel(component, row, option)
        const lists = row.children.filter(child => child.type === 'ul')
        assert.deepEqual(lists.map(list => list.props['aria-label']), [
          `「${option.label}」待满足条件`, `「${option.label}」插画影响范围`,
        ])
        assert.ok(Object.hasOwn(lists[0].props, 'data-weather-catalog-unmet'))
        assert.equal(lists[1].children.filter(child => child.type === 'li').length, option.effects.length)
        const compact = disclosedText(row)
        assert.ok(compact.includes(option.label))
        assert.ok(!compact.includes(option.description))
        assert.ok(!compact.includes('当前 → 候选'))
        assert.ok(!compact.includes(option.summary))
        assert.ok(!compact.includes('尚未满足：'))
        assert.ok(!compact.includes(option.effects[0].text))
        assert.ok(component.text(row).includes(option.summary))
        for (const unmet of option.unmetConditions) assert.ok(component.text(row).includes(unmet.text))
        for (const effect of option.effects) assert.ok(component.text(row).includes(effect.text))
        const pressed = weather.OFFLINE_WEATHER_PREVIEW_MODES.map(mode => component.option(mode).props['aria-pressed'])
        for (const open of [true, false, true]) {
          row.props.open = open // host stand-in for a native toggle, not a Vue handler
          catalog.props.open = true
          component.find('data-weather-preview').props.onClick({ stopPropagation() {} })
          assertCandidateLabel(component, row, option)
          assert.equal(component.find('data-weather-comparison'), undefined)
          assert.equal(component.find('data-weather-apply'), undefined)
          assert.deepEqual(component.events, [])
          assert.deepEqual(weather.OFFLINE_WEATHER_PREVIEW_MODES.map(mode => component.option(mode).props['aria-pressed']), pressed)
          if (open) assert.ok(disclosedText(row).includes(option.description))
        }
        delete row.props.open
      }
      delete catalog.props.open
    }
    assert.equal(component.find('data-weather-catalog').props.open, undefined)
    assertRows(true)
    component.update({ disabled: true })
    await flush()
    assertRows(false, '面板禁用')
    component.update({ disabled: false })
    await flush()
    component.find('data-weather-preview').props.onCompositionstart({ stopPropagation() {} })
    await flush()
    assertRows(false, '输入法组合中')
    component.preview(selected === 'rain' ? 'snow' : 'rain')
    await flush()
    assert.equal(component.find('data-weather-comparison'), undefined)
    component.find('data-weather-preview').props.onCompositionend({ stopPropagation() {} })
    await flush()
    assertRows(true)
    component.hide()
    await flush()
    assertRows(false, '页面后台')
    component.document.hidden = false
    component.listeners.get('visibilitychange')()
    await flush()
    assertRows(true)
    component.update({ visible: false })
    await flush()
    assert.equal(component.find('data-weather-catalog'), undefined)
    assert.deepEqual(component.catalogOptions(), [])
    component.update({ visible: true })
    await flush()
    assert.equal(component.find('data-weather-catalog').props.open, undefined)
    assertRows(true)
  })
}

test('closed catalog summary derives current mode and preview eligibility without creating a preview', async t => {
  const component = panel(t)
  const assertSummary = (selected, eligible, reason = '') => {
    const catalog = component.find('data-weather-catalog')
    const summary = catalog.children.find(child => child.type === 'summary')
    const model = weather.offlineWeatherPreviewCatalog(selected, eligible, reason)
    assertCatalogOverview(component, selected, eligible, reason)
    assert.equal(component.text(summary), `选择前查看四种插画对照 · 当前：${model.current.label} · ${model.options.some(option => option.changed && option.panelEligible) ? '可选择其他插画预演' : `${reason}，暂不可预演`}（展开仅阅读）`)
    assert.ok(disclosedText(catalog).includes(component.text(summary)), 'context is readable while the catalog is closed')
    assert.equal(catalog.props.open, undefined)
    assert.equal(catalog.props.onToggle, undefined)
    assert.equal(summary.props.onClick, undefined)
    assert.equal(summary.props.onKeydown, undefined)
    assert.equal(component.find('data-weather-comparison'), undefined)
    assert.equal(component.find('data-weather-confirmation-summary'), undefined)
    assert.equal(component.find('data-weather-apply'), undefined)
    assert.deepEqual(component.events, [])
  }
  for (const selected of weather.OFFLINE_WEATHER_PREVIEW_MODES) {
    component.update({ selected })
    await flush()
    assertSummary(selected, true)
    component.update({ disabled: true })
    await flush()
    assertSummary(selected, false, '面板禁用')
    component.update({ disabled: false })
    await flush()
    assertSummary(selected, true)
  }
  component.find('data-weather-preview').props.onCompositionstart({ stopPropagation() {} })
  await flush()
  assertSummary('snow', false, '输入法组合中')
  component.find('data-weather-preview').props.onCompositionend({ stopPropagation() {} })
  await flush()
  assertSummary('snow', true)
  component.hide()
  await flush()
  assertSummary('snow', false, '页面后台')
  component.document.hidden = false
  component.listeners.get('visibilitychange')()
  await flush()
  assertSummary('snow', true)
  component.update({ visible: false })
  await flush()
  assert.equal(component.find('data-weather-catalog'), undefined)
  component.update({ visible: true })
  await flush()
  assertSummary('snow', true)
})

test('closed catalog lists concurrent blockers and clears each reason without reviving the old preview', async t => {
  const component = panel(t, { selected: 'rain' })
  const summary = () => disclosedText(component.find('data-weather-catalog'))
  component.preview('snow')
  await flush()
  assert.ok(component.find('data-weather-comparison'))
  component.update({ disabled: true })
  await flush()
  component.hide()
  await flush()
  assert.match(summary(), /面板禁用、页面后台，暂不可预演/)
  component.update({ disabled: false })
  await flush()
  assert.match(summary(), /页面后台，暂不可预演/)
  assert.doesNotMatch(summary(), /面板禁用/)
  component.document.hidden = false
  component.listeners.get('visibilitychange')()
  await flush()
  assert.match(summary(), /可选择其他插画预演/)
  assert.doesNotMatch(summary(), /页面后台|面板禁用/)
  assertCatalogOverview(component, 'rain', true)
})

test('catalog summary fails closed for invalid parents and ignores a pending proposal until the parent changes', async t => {
  const component = panel(t)
  const summary = () => component.find('data-weather-catalog').children.find(child => child.type === 'summary')
  for (const selected of ['storm', null, { toString() { throw new Error('must not coerce mode') } }]) {
    component.update({ selected })
    await flush()
    assert.equal(component.text(summary()), '选择前查看四种插画对照 · 当前模式无效（展开仅阅读）')
    assertCatalogOverview(component, selected, true)
    assert.deepEqual(component.catalogOptions(), [])
    assert.deepEqual(component.events, [])
  }
  component.update({ selected: 'rain' })
  const first = click()
  component.preview('auto', first)
  await flush()
  assert.equal(component.text(summary()), '选择前查看四种插画对照 · 当前：细雨 · 可选择其他插画预演（展开仅阅读）')
  assert.match(component.text(component.find('data-weather-comparison')), /当前 → 拟议：细雨 → 自动/)
  for (const open of [true, false]) {
    component.find('data-weather-catalog').props.open = open // native-disclosure stand-in
    component.find('data-weather-preview').props.onClick({ stopPropagation() {} })
    component.apply(first)
    await flush()
    assert.deepEqual(component.events, [], 'reading does not supply the distinct confirmation')
  }
  component.apply()
  await flush()
  assert.deepEqual(component.events, ['auto'])
  assert.match(component.text(summary()), /当前：细雨/, 'a request does not claim parent acceptance')
  assert.equal(component.find('data-weather-comparison'), undefined)
  component.update({ selected: 'auto' })
  await flush()
  assert.match(component.text(summary()), /当前：自动/)
  assert.deepEqual(component.events, ['auto'])
})

test('opening individual candidate details never changes a pending preview or supplies a second confirmation', async t => {
  const component = panel(t, { selected: 'cloud' })
  const first = click()
  component.preview('rain', first)
  await flush()
  const pending = component.text(component.find('data-weather-comparison'))
  const apply = component.find('data-weather-apply').props.onClick
  for (const row of component.catalogOptions()) {
    for (const open of [true, false]) {
      row.props.open = open
      component.find('data-weather-preview').props.onClick({ stopPropagation() {} })
      await flush()
      assert.equal(component.text(component.find('data-weather-comparison')), pending)
      assert.equal(component.find('data-weather-apply').props.onClick, apply)
      assert.equal(component.option('cloud').props['aria-pressed'], true)
      assert.deepEqual(component.events, [])
    }
  }
  component.apply(first)
  assert.deepEqual(component.events, [], 'native browsing cannot replace the original selection event')
  component.find('data-weather-preview').props.onCompositionstart({ stopPropagation() {} })
  await flush()
  apply(click())
  assert.equal(component.find('data-weather-comparison'), undefined)
  component.find('data-weather-preview').props.onCompositionend({ stopPropagation() {} })
  await flush()
  apply(click())
  assert.equal(component.find('data-weather-comparison'), undefined)
  assert.deepEqual(component.events, [], 'ending composition cannot replay the old preview')
})

test('catalog renderer derives unmet explanations reactively and browsing remains read-only', async t => {
  const component = panel(t, { selected: 'auto' })
  const rows = () => component.catalogOptions()
  const row = mode => rows().find(item => item.props['data-weather-catalog-mode'] === mode)
  assert.match(component.text(row('rain')), /面板具备资格；目录尚未创建预演，也未确认或应用/)
  assert.deepEqual(row('rain').children.find(child => Object.hasOwn(child.props, 'data-weather-catalog-unmet'))
    .children.filter(item => item.type === 'li').map(item => item.props['data-unmet-condition']), ['available'])
  assert.deepEqual(component.events, [])

  component.update({ disabled: true })
  await flush()
  assert.equal(row('rain').props['data-weather-catalog-eligible'], false)
  assert.match(component.text(row('rain')), /面板当前不具备选择与确认资格/)
  const unmet = row('rain').children.find(child => Object.hasOwn(child.props, 'data-weather-catalog-unmet'))
  assert.deepEqual(unmet.children.filter(item => item.type === 'li').map(item => item.props['data-unmet-condition']), ['panel-eligible', 'available'])
  assert.match(component.text(unmet), /面板禁用/)

  component.update({ disabled: false })
  await flush()
  assert.equal(row('rain').props['data-weather-catalog-eligible'], true)
  assert.deepEqual(row('rain').children.find(child => Object.hasOwn(child.props, 'data-weather-catalog-unmet'))
    .children.filter(item => item.type === 'li').map(item => item.props['data-unmet-condition']), ['available'])
  assert.equal(component.find('data-weather-comparison'), undefined, 'restored eligibility does not create a preview')
  assert.deepEqual(component.events, [])
})

test('IME catalog eligibility explains blocked choices without creating a preview and clears on composition end', async t => {
  const component = panel(t)
  const section = component.find('data-weather-preview')
  section.props.onCompositionstart({ stopPropagation() {} })
  await flush()
  const row = component.catalogOptions().find(item => item.props['data-weather-catalog-mode'] === 'rain')
  assert.equal(row.props['data-weather-catalog-eligible'], false)
  assert.match(component.text(row), /面板当前不具备选择与确认资格/)
  assert.deepEqual(row.children.find(child => Object.hasOwn(child.props, 'data-weather-catalog-unmet')).children
    .filter(item => item.type === 'li').map(item => item.props['data-unmet-condition']), ['panel-eligible', 'available'])
  component.preview('rain')
  await flush()
  assert.equal(component.find('data-weather-comparison'), undefined)
  assert.deepEqual(component.events, [])
  section.props.onCompositionend({ stopPropagation() {} })
  await flush()
  const restored = component.catalogOptions().find(item => item.props['data-weather-catalog-mode'] === 'rain')
  assert.equal(restored.props['data-weather-catalog-eligible'], true)
  assert.deepEqual(restored.children.find(child => Object.hasOwn(child.props, 'data-weather-catalog-unmet'))
    .children.filter(item => item.type === 'li').map(item => item.props['data-unmet-condition']), ['available'])
  assert.equal(component.find('data-weather-comparison'), undefined, 'IME completion never replays a choice')
  assert.deepEqual(component.events, [])
})

test('catalog tracks only parent modes, fails closed for invalid input, and never replaces a pending selection', async t => {
  const component = panel(t, { selected: 'rain' })
  const first = click()
  component.preview('snow', first)
  await flush()
  assert.match(component.text(component.find('data-weather-catalog')), /当前：细雨/)
  component.find('data-weather-catalog').props.open = true
  component.find('data-weather-preview').props.onClick({ stopPropagation() {} })
  component.apply(first)
  assert.deepEqual(component.events, [], 'disclosure cannot replace selectionEvent or supply confirmation')
  component.apply()
  assert.deepEqual(component.events, ['snow'])
  component.update({ selected: 'cloud' })
  assert.match(component.text(component.find('data-weather-catalog')), /当前：云影/)
  for (const selected of ['storm', null, undefined, {}]) {
    component.update({ selected })
    assert.deepEqual(component.catalogOptions(), [])
    assert.match(component.text(component.find('data-weather-catalog')), /模式无效/)
    component.preview('rain')
    await flush()
    assert.equal(component.find('data-weather-comparison'), undefined)
    assert.equal(component.find('data-weather-apply'), undefined)
  }
  assert.deepEqual(component.events, ['snow'])
})

test('catalog reacts to all parent modes without selecting and retains the original pending-preview boundary', async t => {
  const component = panel(t)
  for (const selected of ['rain', 'snow', 'auto', 'cloud', 'rain']) {
    component.update({ selected })
    await flush()
    const model = weather.offlineWeatherPreviewCatalog(selected)
    const rows = component.catalogOptions()
    assert.deepEqual(rows.map(row => row.props['data-weather-catalog-changed']), model.options.map(option => option.changed))
    for (const [index, row] of rows.entries()) assertCandidateLabel(component, row, model.options[index])
    assert.equal(component.option(selected).props['aria-pressed'], true)
    assert.equal(component.find('data-weather-comparison'), undefined)
    assert.equal(component.find('data-weather-apply'), undefined)
    assert.deepEqual(component.events, [])
  }
  component.preview('snow')
  await flush()
  const staleApply = component.find('data-weather-apply').props.onClick
  component.find('data-weather-catalog').props.open = true
  component.update({ selected: 'snow' })
  staleApply(click())
  await flush()
  assert.equal(component.catalogOptions().find(row => row.props['data-weather-catalog-mode'] === 'snow').props['data-weather-catalog-changed'], false)
  assert.equal(component.find('data-weather-comparison'), undefined)
  assert.deepEqual(component.events, [])
})

test('malformed catalog parents never coerce, expose candidates or create confirmation; valid modes recover', async t => {
  const component = panel(t)
  const uncoercible = { toString() { throw new Error('must not coerce mode') } }
  for (const selected of ['AUTO', '', '__proto__', 0, false, [], uncoercible]) {
    component.update({ selected })
    await flush()
    assert.deepEqual(component.catalogOptions(), [])
    assert.match(component.text(component.find('data-weather-catalog')), /模式无效/)
    component.preview('rain')
    await flush()
    assert.equal(component.find('data-weather-comparison'), undefined)
    assert.equal(component.find('data-weather-apply'), undefined)
    assert.deepEqual(component.events, [])
  }
  component.update({ selected: 'cloud' })
  await flush()
  assert.equal(component.catalogOptions().length, 4)
  assert.equal(component.option('cloud').props['aria-pressed'], true)
  assert.deepEqual(component.events, [])
})

test('catalog summary preserves native keyboard and IME defaults without creating a preview', async t => {
  const component = panel(t)
  const section = component.find('data-weather-preview')
  section.props.onCompositionstart({ stopPropagation() {} })
  for (const type of ['keydown', 'keyup']) {
    for (const value of ['Enter', ' ', 'ArrowDown', 'Escape', 'Tab']) {
      for (const extra of [{}, { isComposing: true }, { keyCode: 229 }]) {
        const event = key(value, { ...extra, type, target: { closest: selector => selector.includes('summary') } })
        section.props[type === 'keydown' ? 'onKeydown' : 'onKeyup'](event)
        assert.equal(event.stopped, true, 'summary keys cannot drive parent menu or scene')
        assert.equal(event.prevented, false, 'native summary owns keyboard and IME defaults')
      }
    }
  }
  component.preview('rain')
  await flush()
  assert.equal(component.find('data-weather-apply'), undefined)
  assert.deepEqual(component.events, [])
  section.props.onCompositionend({ stopPropagation() {} })
})

function assertApplicationSummary(component, selected, proposed) {
  const model = weather.offlineWeatherPreviewApplication(selected, proposed, true, {
    available: true, unavailableReason: '',
  })
  const confirmation = component.find('data-weather-confirmation-summary')
  assert.ok(confirmation, 'only an actual text preview exposes the confirmation boundary summary')
  const satisfied = model.conditions.filter(condition => condition.satisfied).length
  const label = selected === proposed ? `已是「${model.current.label}」，无需切换` : `确认应用插画「${model.proposed.label}」`
  const applyButton = component.find('data-weather-apply')
  assert.equal(applyButton.text, label)
  assert.equal(confirmation.props.id, `${component.find('data-weather-preview').props['aria-labelledby'].replace(/-weather-heading$/, '')}-confirmation`)
  assert.equal(applyButton.props['aria-describedby'], confirmation.props.id, 'the confirmation action directly references the current preview conditions')
  assert.equal(component.text(confirmation), model.canApply
    ? `确认前条件已满足 ${satisfied}/${model.conditions.length} 项；仍需另一次可信点击“${label}”才会向原父级请求切换。此摘要不代表场景已接受、已确认或已应用。`
    : `确认前条件已满足 ${satisfied}/${model.conditions.length} 项；当前不可确认，需先重新建立有效且与当前不同的文字预演。此摘要不代表场景已接受、已确认或已应用。`)
  assert.equal(confirmation.props.onClick, undefined)
  assert.equal(confirmation.props.onKeydown, undefined)
  const application = component.find('data-weather-application')
  assert.ok(application, 'only an actual text preview exposes the application checklist')
  const summary = application.children.find(child => child.type === 'summary')
  const illustrationEffects = model.effects.filter(effect => effect.key === 'illustration').length
  const unchangedEffects = model.effects.length - illustrationEffects
  assert.equal(component.text(summary),
    `查看应用条件与影响范围 · 已满足 ${satisfied}/${model.conditions.length} 项 · 影响 ${model.effects.length} 项（插画 ${illustrationEffects} · 其余 ${unchangedEffects} 项保持不变）（摘要不代表场景已接受或已应用）`)
  for (const [listName, headingSuffix] of [['data-weather-conditions', 'application-conditions'], ['data-weather-effects', 'application-effects']]) {
    const list = component.find(listName)
    const headingId = list.props['aria-labelledby']
    assert.ok(headingId)
    assert.equal(headingId, `${confirmation.props.id.replace(/-confirmation$/, '')}-${headingSuffix}`)
    const headings = component.nodesById(headingId)
    assert.equal(headings.length, 1)
    const [heading] = headings
    assert.ok(application.children.includes(heading))
    assert.equal(heading.type, 'h4')
    assert.equal(component.text(heading), listName === 'data-weather-conditions' ? '应用条件' : '影响范围')
  }
  const rows = component.find('data-weather-conditions').children.filter(child => child.type === 'li')
  assert.deepEqual(rows.map(row => [row.props['data-condition'], row.props['data-satisfied'], component.text(row)]),
    model.conditions.map(condition => [condition.key, condition.satisfied, condition.text]))
  assert.ok(component.text(summary).includes(`已满足 ${rows.filter(row => row.props['data-satisfied']).length}/${rows.length} 项`))
  const effects = component.find('data-weather-effects').children.filter(child => child.type === 'li')
  assert.deepEqual(effects.map(row => [row.props['data-effect'], component.text(row)]),
    model.effects.map(effect => [effect.key, effect.text]))
  assert.equal(component.find('data-weather-apply').props.disabled, !model.canApply)
  assert.match(component.text(application), /不代表场景已接受/)
  assert.match(component.text(application), model.canApply ? /确认仅向原父级请求切换/ : /模式未改变，不可确认/)
  assert.equal(summary.props.onClick, undefined)
  assert.equal(summary.props.onKeydown, undefined)
  assert.equal(application.props.onToggle, undefined)
  return { application, summary }
}

for (const selected of weather.OFFLINE_WEATHER_PREVIEW_MODES) {
  test(`${selected}: actual application summary counts changed and unchanged previews, not catalog prerequisites`, async t => {
    const component = panel(t, { selected })
    assert.equal(component.find('data-weather-application'), undefined)
    for (const proposed of weather.OFFLINE_WEATHER_PREVIEW_MODES) {
      component.preview(proposed)
      await flush()
      const { application } = assertApplicationSummary(component, selected, proposed)
      assert.equal(application.props.open, undefined)
      assert.ok(disclosedText(application).includes(selected === proposed ? '已满足 2/4 项' : '已满足 4/4 项'))
      assert.ok(!disclosedText(application).includes('不改变猫作息。'), 'effects remain inside collapsed details')
      if (selected !== proposed) {
        const catalog = component.catalogOptions().find(row => row.props['data-weather-catalog-mode'] === proposed)
        assert.match(candidateLabel(component, catalog), /目录待满足 1 项/)
        assert.match(component.text(application), /已满足 4\/4 项/, 'actual preview satisfies the condition missing from the catalog')
      }
      const before = component.text(application)
      for (const open of [true, false, true]) {
        application.props.open = open // native-disclosure stand-in, not browser proof
        component.find('data-weather-preview').props.onClick({ stopPropagation() {} })
        await flush()
        assert.equal(component.text(application), before)
        assert.deepEqual(component.events, [], 'reading the count never confirms the preview')
        assert.equal(component.option(selected).props['aria-pressed'], true)
      }
      component.find('data-weather-cancel').props.onClick(click())
      await flush()
      assert.equal(component.find('data-weather-application'), undefined)
    }
  })
}

for (const [name, change, restore] of [
  ['disabled', { disabled: true }, { disabled: false }],
  ['visible', { visible: false }, { visible: true }],
  ['selected', { selected: 'cloud' }, { selected: 'auto' }],
]) {
  test(`${name}: eligibility changes discard counted application details and recovery never replays them`, async t => {
    const component = panel(t)
    component.preview('rain')
    await flush()
    assertApplicationSummary(component, 'auto', 'rain')
    const staleApply = component.find('data-weather-apply').props.onClick
    component.update(change)
    staleApply(click()) // invalidation must be synchronous, before a render tick
    await flush()
    assert.equal(component.find('data-weather-application'), undefined)
    assert.equal(component.find('data-weather-apply'), undefined)
    component.update(restore)
    staleApply(click())
    await flush()
    assert.equal(component.find('data-weather-application'), undefined)
    assert.deepEqual(component.events, [])
    component.preview('snow')
    await flush()
    assertApplicationSummary(component, 'auto', 'snow')
    component.apply()
    await flush()
    assert.deepEqual(component.events, ['snow'])
    assert.equal(component.find('data-weather-application'), undefined)
    assert.equal(component.option('auto').props['aria-pressed'], true, 'summary never owns the parent setter')
  })
}

for (const invalidation of ['IME', 'document hidden']) {
  test(`${invalidation}: counted preview is invalidated immediately and cannot replay after recovery`, async t => {
    const component = panel(t)
    component.preview('rain')
    await flush()
    assertApplicationSummary(component, 'auto', 'rain')
    const staleApply = component.find('data-weather-apply').props.onClick
    if (invalidation === 'IME') {
      component.find('data-weather-preview').props.onCompositionstart({ stopPropagation() {} })
    } else {
      component.hide()
    }
    staleApply(click())
    component.preview('snow')
    await flush()
    assert.equal(component.find('data-weather-application'), undefined)
    assert.equal(component.find('data-weather-apply'), undefined)
    assert.deepEqual(component.events, [])
    if (invalidation === 'IME') {
      component.find('data-weather-preview').props.onCompositionend({ stopPropagation() {} })
    } else {
      component.document.hidden = false
      component.listeners.get('visibilitychange')()
    }
    staleApply(click())
    await flush()
    assert.equal(component.find('data-weather-application'), undefined)
    assert.deepEqual(component.events, [])
    component.preview('cloud')
    await flush()
    assertApplicationSummary(component, 'auto', 'cloud')
    component.apply()
    await flush()
    staleApply(click())
    assert.deepEqual(component.events, ['cloud'], 'only a fresh trusted selection and confirmation emits once')
    assert.equal(component.find('data-weather-application'), undefined)
  })
}

test('a fully satisfied application summary is not acceptance, application or a substitute for distinct trusted clicks', async t => {
  const component = panel(t)
  component.preview('rain', new TestMouseEvent('click', false))
  await flush()
  assert.equal(component.find('data-weather-application'), undefined)
  const first = click()
  component.preview('rain', first)
  await flush()
  const { application } = assertApplicationSummary(component, 'auto', 'rain')
  assert.match(component.text(component.find('data-weather-comparison')), /仅文字预演，尚未应用/)
  application.props.open = true
  component.find('data-weather-preview').props.onClick({ stopPropagation() {} })
  component.apply(first)
  component.apply(new TestMouseEvent('click', false))
  component.apply(new TestMouseEvent('mousedown'))
  const prevented = click()
  prevented.preventDefault()
  component.apply(prevented)
  await flush()
  assertApplicationSummary(component, 'auto', 'rain')
  assert.deepEqual(component.events, [], '4/4 conditions and disclosure do not accept or apply the scene')
  component.apply()
  await flush()
  assert.deepEqual(component.events, ['rain'])
  assert.equal(component.find('data-weather-application'), undefined)
  assert.equal(component.option('auto').props['aria-pressed'], true, 'emission does not claim the parent accepted the request')
})

test('compiled Vue renders four modes and requires a distinct trusted second click to emit only a mode', async t => {
  const component = panel(t)
  assert.equal(component.option('auto').props['aria-pressed'], true)
  assert.match(component.text(), /非实时天气/)
  assert.match(component.text(), /真实猫作息、庭院时段或窗光采样/)
  const first = click()
  component.preview('rain', first)
  await flush()
  assert.deepEqual(component.events, [])
  assert.match(component.text(), /当前 → 拟议：自动 → 细雨/)
  assert.match(component.text(), /访客本地月份/)
  assert.match(component.text(), /不改变猫作息/)
  assert.match(component.text(), /不改变庭院昼夜时段/)
  assert.match(component.text(), /天气周期采样.*不是实时天气/)
  assert.equal(component.find('data-weather-application').props.open, undefined, 'native details disclosure starts collapsed')
  assert.ok(component.find('data-weather-application').children.some(child => child.type === 'summary'))
  assert.equal(component.find('data-weather-conditions').children.filter(child => child.type === 'li').length, 4)
  assert.equal(component.find('data-weather-effects').children.filter(child => child.type === 'li').length, 5)
  const disclosureKey = key('ArrowDown', { target: { closest: selector => selector.includes('summary') } })
  component.find('data-weather-preview').props.onKeydown(disclosureKey)
  assert.equal(disclosureKey.stopped, true)
  assert.equal(disclosureKey.prevented, false, 'native summary keeps its keyboard default')
  component.apply(first)
  component.apply(new TestMouseEvent('click', false))
  component.apply(new TestMouseEvent('mousedown'))
  assert.deepEqual(component.events, [])
  const prevented = click()
  prevented.preventDefault()
  component.apply(prevented)
  assert.deepEqual(component.events, [])
  const apply = component.find('data-weather-apply').props.onClick
  apply(click())
  apply(click())
  assert.deepEqual(component.events, ['rain'])
  await flush()
  assert.equal(component.find('data-weather-comparison'), undefined)
  assert.equal(component.option('auto').props['aria-pressed'], true, 'parent still owns selection')
})

test('weather buttons distinguish current illustration from a text preview until the parent updates', async t => {
  const component = panel(t)
  const verify = (current, preview) => {
    for (const { mode, label } of weather.OFFLINE_WEATHER_PREVIEW_GUIDE) {
      const button = component.option(mode)
      const marker = mode === current ? '（当前）' : mode === preview ? '（预演中）' : ''
      assert.equal(button.text, label + marker)
      assert.equal(button.props['aria-pressed'], mode === current)
    }
  }
  for (const current of weather.OFFLINE_WEATHER_PREVIEW_MODES) {
    component.update({ selected: current })
    verify(current)
    for (const candidate of weather.OFFLINE_WEATHER_PREVIEW_MODES) {
      component.preview(candidate)
      await flush()
      verify(current, candidate)
      const target = weather.offlineWeatherPreviewGuide(candidate)
      assert.equal(component.text(component.find('data-weather-cancel')).trim(), `取消插画「${target.label}」预演`)
    }
    component.find('data-weather-cancel').props.onClick(click())
    await flush()
    verify(current)
  }
  assert.deepEqual(component.events, [])
  component.preview('auto')
  await flush()
  verify('snow', 'auto')
  component.apply()
  await flush()
  assert.deepEqual(component.events, ['auto'])
  verify('snow')
  component.update({ selected: 'auto' })
  verify('auto')
  component.preview('rain')
  await flush()
  component.hide()
  await flush()
  verify('auto')
  component.document.hidden = false
  component.listeners.get('visibilitychange')()
  await flush()
  verify('auto')
  component.update({ selected: 'storm' })
  verify(null)
  assert.deepEqual(component.events, ['auto'])
})

test('confirmation follows a replaced weather preview and drops the target when cancelled', async t => {
  const component = panel(t, { selected: 'rain' })
  const button = () => component.find('data-weather-apply')
  for (const [mode, label] of [['cloud', '云影'], ['auto', '自动'], ['snow', '小雪']]) {
    component.preview(mode)
    await flush()
    assert.equal(button().text, `确认应用插画「${label}」`)
    assert.ok(component.text(component.find('data-weather-confirmation-summary')).includes(`“${button().text}”`))
    assert.equal(component.option('rain').props['aria-pressed'], true)
  }
  component.find('data-weather-cancel').props.onClick(click())
  await flush()
  assert.equal(button(), undefined)
  assert.equal(component.find('data-weather-confirmation-summary'), undefined)
  assert.deepEqual(component.events, [])
})

test('all modes including return to auto use parent-controlled selection and text-only comparison', async t => {
  for (const mode of ['auto', 'rain', 'cloud', 'snow']) {
    const component = panel(t, { selected: mode === 'auto' ? 'snow' : 'auto' })
    component.preview(mode)
    await flush()
    assert.match(component.text(), /当前 → 拟议/)
    component.apply()
    assert.deepEqual(component.events, [mode])
    component.update({ selected: mode })
    assert.equal(component.option(mode).props['aria-pressed'], true)
  }
})

test('untrusted selection and unchanged/invalid modes never produce an application', async t => {
  const component = panel(t)
  component.preview('rain', new TestMouseEvent('click', false))
  await flush()
  assert.equal(component.find('data-weather-apply'), undefined)
  component.preview('auto')
  await flush()
  assert.equal(component.find('data-weather-apply').props.disabled, true)
  component.apply()
  assert.deepEqual(component.events, [])
  component.update({ selected: 'storm' })
  component.preview('rain')
  await flush()
  assert.equal(component.find('data-weather-apply'), undefined)
  assert.match(component.text(), /未知插画模式/)
})

test('explicit cancellation discards preview without emitting and requires a trusted click', async t => {
  const component = panel(t)
  component.preview('snow')
  await flush()
  const cancel = component.find('data-weather-cancel').props.onClick
  cancel(new TestMouseEvent('click', false))
  await flush()
  assert.ok(component.find('data-weather-comparison'))
  cancel(click())
  await flush()
  assert.equal(component.find('data-weather-comparison'), undefined)
  assert.deepEqual(component.events, [])
})

for (const [name, change, restore] of [
  ['selected', { selected: 'cloud' }, { selected: 'auto' }],
  ['disabled', { disabled: true }, { disabled: false }],
  ['visible', { visible: false }, { visible: true }],
]) {
  test(`${name} prop changes synchronously invalidate pending confirmation and do not revive it`, async t => {
    const component = panel(t)
    component.preview('rain')
    await flush()
    const staleApply = component.find('data-weather-apply').props.onClick
    component.update(change)
    staleApply(click())
    component.update(restore)
    staleApply(click())
    await flush()
    assert.equal(component.find('data-weather-comparison'), undefined)
    assert.deepEqual(component.events, [])
    component.preview('snow')
    await flush()
    component.apply()
    assert.deepEqual(component.events, ['snow'])
  })
}

test('document hiding clears preview, blocks hidden clicks, and resuming does not revive a proposal', async t => {
  const component = panel(t)
  component.preview('rain')
  await flush()
  const staleApply = component.find('data-weather-apply').props.onClick
  component.hide()
  staleApply(click())
  component.preview('snow')
  await flush()
  assert.equal(component.find('data-weather-comparison'), undefined)
  component.document.hidden = false
  component.listeners.get('visibilitychange')()
  staleApply(click())
  assert.deepEqual(component.events, [])
})

test('unmount removes listener and rejects retained selection/application callbacks', async t => {
  const component = panel(t)
  const select = component.option('snow').props.onClick
  component.preview('rain')
  await flush()
  const apply = component.find('data-weather-apply').props.onClick
  assert.equal(component.listeners.size, 1)
  component.unmount()
  assert.equal(component.listeners.size, 0)
  select(click())
  apply(click())
  assert.deepEqual(component.events, [])
  assert.equal(component.root.children.length, 0)
})

test('IME state and keyCode 229 block activation without hijacking native keys or Tab', async t => {
  const component = panel(t)
  const section = component.find('data-weather-preview')
  section.props.onCompositionstart({ stopPropagation() {} })
  component.preview('rain')
  await flush()
  assert.equal(component.find('data-weather-apply'), undefined)
  for (const extra of [{ isComposing: true }, { keyCode: 229 }]) {
    const event = key('Enter', extra)
    section.props.onKeydown(event)
    assert.equal(event.stopped, true)
    assert.equal(event.prevented, true)
  }
  section.props.onCompositionend({ stopPropagation() {} })
  component.preview('rain')
  await flush()
  for (const tag of ['input', 'textarea', 'select', 'summary', '[contenteditable]']) {
    const event = key('ArrowDown', { target: { closest: selector => selector.includes(tag) } })
    section.props.onKeydown(event)
    assert.equal(event.stopped, true, 'parent menu/scene cannot consume native control keys')
    assert.equal(event.prevented, false, 'native control keeps its default action')
  }
  for (const value of ['Enter', ' ', 'ArrowDown', 'w']) {
    const event = key(value)
    section.props.onKeydown(event)
    assert.equal(event.stopped, true)
    assert.equal(event.prevented, false, 'button activation is left to native click synthesis')
  }
  const tab = key('Tab')
  section.props.onKeydown(tab)
  assert.equal(tab.stopped, false)
  assert.equal(tab.prevented, false)
  assert.deepEqual(component.events, [])
})

test('Escape cancels one pending preview, consumes paired keyup, then reaches the parent', async t => {
  const component = panel(t)
  const section = component.find('data-weather-preview')
  const initialEscape = key('Escape')
  section.props.onKeydown(initialEscape)
  assert.equal(initialEscape.stopped, false)
  component.preview('cloud')
  await flush()
  const escape = key('Escape')
  section.props.onKeydown(escape)
  assert.equal(escape.stopped, true)
  assert.equal(escape.prevented, true)
  const keyup = key('Escape', { type: 'keyup' })
  section.props.onKeyup(keyup)
  assert.equal(keyup.stopped, true)
  const nextEscape = key('Escape')
  section.props.onKeydown(nextEscape)
  assert.equal(nextEscape.stopped, false)
  await flush()
  assert.equal(component.find('data-weather-comparison'), undefined)
  assert.deepEqual(component.events, [])
})

test('hiding during composition resets transient IME state and initially disabled/invisible panels reject clicks', async t => {
  const component = panel(t)
  component.find('data-weather-preview').props.onCompositionstart({ stopPropagation() {} })
  component.preview('rain')
  component.hide()
  component.document.hidden = false
  component.listeners.get('visibilitychange')()
  assert.equal(component.catalogOptions().find(row => row.props['data-weather-catalog-mode'] === 'rain')
    .props['data-weather-catalog-eligible'], true, 'resuming restores panel qualification without replaying a preview')
  assert.equal(component.find('data-weather-comparison'), undefined)
  component.preview('rain')
  await flush()
  component.apply()
  assert.deepEqual(component.events, ['rain'])
  const disabled = panel(t, { disabled: true })
  disabled.preview('rain')
  await flush()
  assert.equal(disabled.find('data-weather-apply'), undefined)
  const invisible = panel(t, { visible: false })
  assert.equal(invisible.find('data-weather-preview'), undefined)
})

test('SFC stays text-only, has no scene dependencies or new resources, clocks, network or storage', () => {
  assert.ok(descriptor.styles.every(style => style.scoped))
  assert.equal(descriptor.styles.length, 1)
  assert.doesNotMatch(source, /<img|<svg|<canvas|<video|v-html|localStorage|sessionStorage|fetch\(|sendBeacon|https?:\/\/|new Date|Date\.now|setInterval|setTimeout|requestAnimationFrame|from ['"].*(?:scene|three)/)
  assert.match(source, /emit\('select', mode\)/)
  assert.match(source, /@click="applyPreview\(\$event\)"/)
})
