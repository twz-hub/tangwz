import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import { Blob } from 'node:buffer'
import * as vue from 'vue'
import { CAT_ROUTINE_WEEKDAYS, CAT_STATUS_UNKNOWN, sampleCatStatus } from '../src/nest/cat-status.ts'
import * as routine from '../src/nest/cat-routine.ts'
import * as reminders from '../src/nest/routine-reminder.ts'
const { changeRoutineReminder, createRoutineReminderHistory, createRoutineReminderState, recordRoutineReminder, sampleRoutineReminder } = reminders

const componentFile = new URL('../src/components/NestCatStatus.vue', import.meta.url)
const componentSource = readFileSync(componentFile, 'utf8')
const { descriptor, errors } = parse(componentSource, { filename: componentFile.pathname })
assert.deepEqual(errors, [])
const compiled = ts.transpileModule(
  compileScript(descriptor, { id: 'cat-status-test', inlineTemplate: true }).content,
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText

class Click {
  constructor(isTrusted = true, type = 'click') { this.isTrusted = isTrusted; this.type = type }
}

function component(snapshot, reminder, history, uid = 'cat-status-test') {
  let document
  const walk = value => [value, ...value.children.flatMap(walk)]
  const node = (type, text = '') => vue.markRaw({ type, text, children: [], props: {}, parent: null,
    focus() { document.activeElement = this },
    querySelectorAll(selector) {
      assert.equal(selector, '[data-preset-share-history-remove]')
      return walk(this).filter(value => value.props['data-preset-share-history-remove'] !== undefined)
    },
    querySelector(selector) {
      assert.equal(selector, 'summary')
      return this.children.find(value => value.type === 'summary') ?? null
    },
  })
  const root = node('root')
  const body = node('body')
  const rendererOptions = {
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
      if (walk(value).includes(document.activeElement)) document.activeElement = document.body
      value.parent = null
    },
  }
  const renderer = vue.createRenderer(rendererOptions)
  const module = { exports: {} }
  const downloads = [], revoked = []
  const controls = { failCreate: false, failClick: false, compositionstart() { documentListeners.get('compositionstart')?.() }, compositionend() { documentListeners.get('compositionend')?.() } }
  const documentListeners = new Map()
  document = { body, hidden: false, activeElement: null, addEventListener(name, callback) { documentListeners.set(name, callback) }, removeEventListener(name, callback) { if (documentListeners.get(name) === callback) documentListeners.delete(name) }, createElement(type) {
    assert.equal(type, 'a')
    return { href: '', download: '', click() { if (controls.failClick) throw new Error('download failed'); downloads.push({ href: this.href, download: this.download }) } }
  } }
  const URL = { createObjectURL(blob) { if (controls.failCreate) throw new Error('URL failed'); downloads.push(blob); return `blob:weekly-${downloads.length}` }, revokeObjectURL(value) { revoked.push(value) } }
  vm.runInNewContext(compiled, {
    module, document, URL, Blob, MouseEvent: Click,
    exports: module.exports,
    require(id) {
      if (id === 'vue') return { ...vue, useId: () => uid }
      if (id === '@/nest/cat-routine') return routine
      if (id === '@/nest/routine-reminder') return reminders
      if (id === '@/nest/cat-status') return { CAT_ROUTINE_WEEKDAYS }
      throw new Error(`Unexpected dependency: ${id}`)
    },
  })
  const current = vue.shallowRef(snapshot)
  const preference = vue.shallowRef(reminder)
  const recent = vue.shallowRef(history)
  const events = []
  const app = renderer.createApp({ render: () => vue.h(module.exports.default, {
    snapshot: current.value, reminder: preference.value, history: recent.value,
    onReminder: (...args) => events.push(args),
  }) })
  app.mount(root)
  const all = (value = root) => [value, ...value.children.flatMap(child => all(child))]
  return { app, all, document, documentListeners, events, downloads, revoked, controls, text: () => all().map(value => value.text).join(' '),
    update(next, model = preference.value, history = recent.value) { current.value = next; preference.value = model; recent.value = history; return vue.nextTick() } }
}

test('recent reminder history is a collapsed read-only list and follows the visit snapshot', async t => {
  const at = minute => new Date(2026, 11, 15, 0, minute)
  const status = sampleCatStatus({ available: true, routineDate: at(599) })
  const reminder = sampleRoutineReminder(createRoutineReminderState(), at(599), true)
  const empty = createRoutineReminderHistory()
  const mounted = component(status, reminder, empty)
  t.after(() => mounted.app.unmount())
  const list = () => mounted.all().find(value => 'data-routine-reminder-history' in value.props)
  assert.equal(list(), undefined)
  const first = recordRoutineReminder(empty, reminder, at(600))
  const secondPrevious = changeRoutineReminder(sampleRoutineReminder(reminder, at(940), true), 10)
  const history = recordRoutineReminder(first, secondPrevious, at(950))
  await mounted.update(status, reminder, history)
  const details = list()
  assert.equal(details.type, 'details')
  assert.equal(Object.hasOwn(details.props, 'open'), false)
  const nodes = mounted.all(details)
  assert.match(nodes.find(value => value.type === 'summary').text, /本次访问近期提醒 · 2 条/)
  const rows = () => mounted.all(list()).filter(value => value.type === 'li').map(value =>
    mounted.all(value).map(child => child.text).join(' ').trim())
  const early = '2026-12-15 · 16:00–18:00 · 醒来整理 提前 10 分钟'
  const onTime = '2026-12-15 · 10:00–16:00 · 午间小睡 准点'
  assert.deepEqual(rows(), [early, onTime])
  const advanceFilters = () => mounted.all(list()).filter(value => value.props['data-history-activity'] === undefined
    && !('data-history-preset-apply' in value.props) && value.props['aria-pressed'] !== undefined)
  const activityFilters = () => mounted.all(list()).filter(value => value.props['data-history-activity'] !== undefined)
  assert.deepEqual(advanceFilters().map(value => value.text), ['全部', '准点', '提前 5 分钟', '提前 10 分钟'])
  assert.deepEqual(activityFilters().map(value => value.text), ['全部活动', '玩耍', '休息', '进食姿态', '清醒'])
  const exportButton = () => mounted.all(list()).find(value => value.props['data-routine-history-export'] !== undefined)
  assert.equal(exportButton().text, '导出当前筛选历史 CSV')
  for (const [label, expected] of [['提前 10 分钟', [early]], ['提前 5 分钟', []], ['准点', [onTime]], ['全部', [early, onTime]]]) {
    advanceFilters().find(value => value.text === label).props.onClick()
    await vue.nextTick()
    assert.deepEqual(advanceFilters().map(value => [value.text, value.props['aria-pressed']]), [['全部', label === '全部'], ['准点', label === '准点'], ['提前 5 分钟', label === '提前 5 分钟'], ['提前 10 分钟', label === '提前 10 分钟']])
    assert.deepEqual(activityFilters().map(value => [value.text, value.props['aria-pressed']]), [['全部活动', true], ['玩耍', false], ['休息', false], ['进食姿态', false], ['清醒', false]])
    assert.deepEqual(rows(), expected)
    assert.equal(mounted.all(list()).some(value => value.text === '当前筛选没有提醒。'), !expected.length)
    const exportButton = mounted.all(list()).find(value => value.props['data-routine-history-export'] !== undefined)
    assert.equal(exportButton.props.disabled, !expected.length)
    const downloadsBefore = mounted.downloads.length
    const staleExport = exportButton.props.onClick
    staleExport(new Click(false))
    assert.equal(mounted.downloads.length, downloadsBefore, 'untrusted clicks cannot export history')
    staleExport(new Click())
    if (expected.length) {
      assert.equal(mounted.downloads.length, downloadsBefore + 2)
      const blob = mounted.downloads.at(-2)
      assert.ok(blob instanceof Blob)
      assert.equal(mounted.downloads.at(-1).download, 'maimai-reminder-history.csv')
      const csv = await blob.text()
      assert.match(csv, /"本次访问作息提醒历史"/)
      assert.match(csv, /不代表实际活动或整周历史/)
      assert.equal((csv.match(/"2026-12-15"/g) ?? []).length, expected.length)
      assert.match(mounted.text(), new RegExp(`已发起 ${expected.length} 条提醒历史 CSV 下载`))
    } else assert.equal(mounted.downloads.length, downloadsBefore, 'native disabled state prevents exporting an empty filter')
  }
  activityFilters().find(value => value.text === '休息').props.onClick()
  await vue.nextTick()
  assert.deepEqual(rows(), [onTime], 'activity and advance filters combine against canonical schedule entries')
  advanceFilters().find(value => value.text === '提前 10 分钟').props.onClick()
  await vue.nextTick()
  assert.deepEqual(rows(), [], 'combined filters may be empty without changing history')
  activityFilters().find(value => value.text === '玩耍').props.onClick()
  await vue.nextTick()
  assert.deepEqual(rows(), [], 'a play activity filter excludes non-play canonical slots')
  assert.deepEqual(mounted.events, [])
  await mounted.update(sampleCatStatus({ available: false }), reminder, history)
  assert.ok(list(), 'past reminders are not a claim that the current scene is available')
  assert.equal(history.length, 2)
  await mounted.update(status, reminder, empty)
  assert.equal(list(), undefined)
})

function retainedReminders(...windows) {
  let history = createRoutineReminderHistory()
  for (const [date, lead = 0] of windows) {
    const previous = sampleRoutineReminder(createRoutineReminderState(), new Date(date.getTime() - 60_000), true)
    history = recordRoutineReminder(history, changeRoutineReminder(previous, lead), date)
  }
  return history
}

function reportPanel(mounted) {
  const panel = mounted.all().find(value => 'data-routine-weekly-report' in value.props)
  assert.equal(panel.type, 'details')
  assert.equal(Object.hasOwn(panel.props, 'open'), false)
  const nodes = mounted.all(panel)
  assert.equal(nodes.find(value => value.type === 'summary').text, '麦麦的作息周报')
  assert.ok(nodes.every(node => !['input', 'a', 'progress', 'svg'].includes(node.type)
    && !Object.keys(node.props).some(name => name.startsWith('on') && name !== 'onClick')))
  const button = nodes.find(node => 'data-routine-report-export' in node.props)
  if (button) {
    assert.equal(button.text, '导出本周 CSV 周报')
    assert.equal(typeof button.props.onClick, 'function')
  }
  return nodes.map(node => node.text).join(' ').replace(/\s+/g, ' ')
}

test('activity and advance filters intersect only canonical history and export that exact view without changing weekly totals', async t => {
  const at = minute => new Date(2026, 11, 15, 0, minute)
  const snapshot = sampleCatStatus({ available: true, routineDate: at(1200) })
  const history = retainedReminders([at(360)], [at(415), 5], [at(430), 10], [at(595), 5], [at(1095), 5])
  assert.equal(history.length, 5)
  const before = JSON.stringify(history)
  const mounted = component(snapshot, undefined, history)
  t.after(() => mounted.app.unmount())
  const panel = () => mounted.all().find(node => 'data-routine-reminder-history' in node.props)
  const controls = () => mounted.all(panel())
  const rows = () => controls().filter(node => node.type === 'li').map(node => mounted.all(node).map(child => child.text).join(' '))
  const category = activity => controls().find(node => node.props['data-history-activity'] === activity)
  const advance = label => controls().find(node => node.type === 'button' && node.text === label)
  const exportButton = () => controls().find(node => 'data-routine-history-export' in node.props)
  const originalReport = reportPanel(mounted)
  const activityOf = entry => routine.CAT_ROUTINE_SCHEDULE.find(slot => slot.timeLabel === entry.timeLabel && slot.label === entry.label).activity
  for (const activity of ['all', 'play', 'sleep', 'feed', 'wake']) {
    category(activity).props.onClick()
    await vue.nextTick()
    for (const [label, lead] of [['全部', null], ['准点', 0], ['提前 5 分钟', 5], ['提前 10 分钟', 10]]) {
      advance(label).props.onClick()
      await vue.nextTick()
      const expected = history.filter(entry => (activity === 'all' || activityOf(entry) === activity) && (lead === null || entry.advanceMinutes === lead))
      assert.equal(rows().length, expected.length)
      expected.forEach((entry, index) => assert.ok(rows()[index].includes(`${entry.timeLabel} · ${entry.label}`)))
      assert.equal(exportButton().props.disabled, !expected.length)
      assert.equal(reportPanel(mounted), originalReport)
    }
  }
  category('play').props.onClick()
  advance('提前 5 分钟').props.onClick()
  await vue.nextTick()
  const retired = exportButton().props.onClick
  retired(new Click())
  const csv = await mounted.downloads.at(-2).text()
  assert.match(csv, /晚间玩耍/)
  assert.doesNotMatch(csv, /晨间玩耍|午间小睡|早餐姿态|醒来巡视/)
  const url = mounted.downloads.at(-1).href
  category('feed').props.onClick()
  category('play').props.onClick()
  retired(new Click())
  assert.deepEqual(mounted.revoked, [url])
  assert.equal(mounted.downloads.length, 2, 'switching filters away and back still retires captured exports')
  await vue.nextTick()
  const current = exportButton().props.onClick
  for (const event of [new Click(false), new Click(true, 'keydown'), { type: 'click', isTrusted: true }]) current(event)
  mounted.document.hidden = true
  mounted.documentListeners.get('visibilitychange')()
  current(new Click())
  mounted.document.hidden = false
  current(new Click())
  assert.equal(mounted.downloads.length, 2)
  const malformed = Object.freeze([null, { ...history[0], label: 'private-noncanonical' }, { ...history[1], advanceMinutes: 9 }, history[2], history[2], history[4]])
  await mounted.update(snapshot, undefined, malformed)
  category('all').props.onClick()
  advance('全部').props.onClick()
  await vue.nextTick()
  assert.equal(rows().length, 1, 'malformed, duplicate and outside-the-five-window entries stay excluded')
  assert.doesNotMatch(rows().join(' '), /private-noncanonical/)
  assert.equal(JSON.stringify(history), before)
  assert.deepEqual(mounted.events, [])
})

test('shared reminder presets contain only the strict fixed tuple, preview before save, and never auto-apply', async t => {
  const date = new Date(2026, 11, 15, 14, 5)
  const snapshot = sampleCatStatus({ available: true, routineDate: date })
  const history = retainedReminders([new Date(2026, 11, 15, 7, 20)])
  const source = component(snapshot, undefined, history, 'preset-source')
  const target = component(snapshot, undefined, history, 'preset-target')
  t.after(() => { source.app.unmount(); target.app.unmount() })
  const nodes = mounted => mounted.all()
  const click = async (mounted, key) => { nodes(mounted).find(node => key in node.props).props.onClick(new Click()); await vue.nextTick() }
  const enter = async (mounted, value) => {
    const input = nodes(mounted).find(node => node.props['data-preset-import-code'] !== undefined)
    input.props.onInput({ type: 'input', target: { value } })
    await vue.nextTick()
  }
  const share = JSON.stringify({ version: 1, advance: 5, activity: 'play' })
  await click(source, 'data-history-activity')
  const playFilter = nodes(source).find(node => node.props['data-history-activity'] === 'play')
  playFilter.props.onClick(new Click()); await vue.nextTick()
  await click(source, 'data-history-preset-save')
  const saved = nodes(source).find(node => node.props['data-history-preset-share'] !== undefined)
  const firstShareClick = new Click()
  saved.props.onClick(firstShareClick); await vue.nextTick()
  assert.ok(nodes(source).find(node => node.props['data-preset-share-proposal'] !== undefined), 'sharing starts with a read-only preview')
  assert.equal(nodes(source).find(node => node.props['data-preset-share-code'] !== undefined), undefined, 'preview does not generate the share code')
  const shareAdvance = nodes(source).filter(node => node.props['data-preset-share-advance'] !== undefined)
  const shareActivity = nodes(source).filter(node => node.props['data-preset-share-activity'] !== undefined)
  assert.equal(shareAdvance.length, 4)
  assert.equal(shareActivity.length, 5)
  assert.equal(shareAdvance.every(node => node.props['aria-pressed'] === (node.text.startsWith('全部'))), true)
  assert.equal(shareActivity.every(node => node.props['aria-pressed'] === (node.text.startsWith('全部活动'))), true)
  const shareConfirm = nodes(source).find(node => node.props['data-preset-share-confirm'] !== undefined)
  shareConfirm.props.onClick(firstShareClick); await vue.nextTick()
  assert.equal(nodes(source).find(node => node.props['data-preset-share-code'] !== undefined), undefined, 'the preview click cannot also confirm')
  shareConfirm.props.onClick(new Click()); await vue.nextTick()
  assert.equal(nodes(source).find(node => node.props['data-preset-share-proposal'] !== undefined), undefined)
  const shareCancel = nodes(source).find(node => node.props['data-preset-transfer-clear'] !== undefined)
  shareCancel.props.onClick(new Click()); await vue.nextTick()
  assert.equal(nodes(source).find(node => node.props['data-preset-share-code'] !== undefined), undefined, 'clearing invalidates and removes a generated share code')
  saved.props.onClick(new Click()); await vue.nextTick()
  nodes(source).find(node => node.props['data-preset-share-confirm'] !== undefined).props.onClick(new Click()); await vue.nextTick()
  const code = nodes(source).find(node => node.props['data-preset-share-code'] !== undefined)
  assert.ok(Object.hasOwn(code.props, 'readonly'), 'share code is not editable')
  assert.deepEqual(JSON.parse(code.props.value), { version: 1, advance: 'all', activity: 'play' })
  assert.deepEqual(Object.keys(JSON.parse(code.props.value)).sort(), ['activity', 'advance', 'version'])
  assert.doesNotMatch(code.props.value, /2026|午间|晨间|\/|提醒|下载/)

  const before = nodes(target).filter(node => node.props['aria-pressed'] === true && node.props['data-preset-share-filter'] === undefined && node.props['data-preset-share-advance'] === undefined && node.props['data-preset-share-activity'] === undefined).map(node => node.text)
  const reads = [], writes = [...target.downloads]
  const validCode = JSON.stringify({ version: 1, advance: 5, activity: 'play' })
  await enter(target, validCode)
  await click(target, 'data-preset-import-preview')
  assert.match(target.text(), /拟保存：提前 5 分钟 · 玩耍/)
  assert.equal(nodes(target).filter(node => node.props['data-history-preset-apply'] !== undefined).length, 0)
  assert.deepEqual(nodes(target).filter(node => node.props['aria-pressed'] === true && node.props['data-preset-share-filter'] === undefined && node.props['data-preset-share-advance'] === undefined && node.props['data-preset-share-activity'] === undefined).map(node => node.text), before, 'preview does not change active filters')
  const confirm = nodes(target).find(node => node.props['data-preset-import-confirm'] !== undefined)
  assert.ok(confirm)
  confirm.props.onClick(new Click()); await vue.nextTick()
  assert.match(target.text(), /尚未应用筛选/)
  assert.deepEqual(nodes(target).filter(node => node.props['aria-pressed'] === true && node.props['data-preset-share-filter'] === undefined && node.props['data-preset-share-advance'] === undefined && node.props['data-preset-share-activity'] === undefined).map(node => node.text), before, 'confirm saves without applying')
  assert.equal(nodes(target).filter(node => node.props['data-history-preset-apply'] !== undefined).length, 1)
  assert.deepEqual(target.events, [])
  assert.deepEqual(target.downloads, writes)
  assert.deepEqual(reads, [])
})

test('preset sharing rejects noncanonical, extended, oversized and conflicting imports without replacement', async t => {
  const date = new Date(2026, 11, 15, 14, 5)
  const snapshot = sampleCatStatus({ available: true, routineDate: date })
  const history = retainedReminders([new Date(2026, 11, 15, 7, 20)])
  const mounted = component(snapshot, undefined, history)
  t.after(() => mounted.app.unmount())
  const find = key => mounted.all().find(node => key in node.props)
  const input = async value => { find('data-preset-import-code').props.onInput({ type: 'input', target: { value } }); await vue.nextTick() }
  const preview = async () => { find('data-preset-import-preview').props.onClick(new Click()); await vue.nextTick() }
  const click = async key => { find(key).props.onClick(new Click()); await vue.nextTick() }
  const invalid = [
    '{', JSON.stringify({ version: 2, advance: 5, activity: 'play' }),
    JSON.stringify({ version: 1, advance: 7, activity: 'play' }),
    JSON.stringify({ version: 1, advance: 5, activity: 'private' }),
    JSON.stringify({ version: 1, advance: 5, activity: 'play', date: '2026-12-15' }),
  ]
  for (const code of invalid) {
    await input(code); await preview()
    assert.equal(find('data-preset-import-confirm'), undefined)
    assert.match(mounted.text(), /分享码无效/)
  }
  await input('x'.repeat(257))
  assert.equal(find('data-preset-import-code').props.value, '')
  assert.match(mounted.text(), /超过 256 字符/)
  const valid = JSON.stringify({ version: 1, advance: 5, activity: 'play' })
  await input(valid); await preview()
  await click('data-preset-import-confirm')
  assert.equal(find('data-history-preset-apply').text, '提前 5 分钟 · 玩耍')
  await input(valid); await preview()
  assert.match(mounted.text(), /相同组合已存在/)
  assert.equal(find('data-preset-import-confirm').props.disabled, true)
  await click('data-preset-transfer-clear')
  for (const [advance, activity] of [['all', 'all'], [0, 'play']]) {
    await input(JSON.stringify({ version: 1, advance, activity })); await preview(); await click('data-preset-import-confirm')
  }
  await input(JSON.stringify({ version: 1, advance: 10, activity: 'sleep' })); await preview()
  assert.match(mounted.text(), /预设已满三组/)
  assert.equal(find('data-preset-import-confirm').props.disabled, true)
  assert.equal(mounted.all().filter(node => node.props['data-history-preset-apply'] !== undefined).length, 3)
})

test('share-code history records only successful generation, is capped, clearable, visit-local, and independent of dispatch history', async t => {
  const at = () => sampleCatStatus({ available: true, routineDate: new Date(2026, 11, 15, 14, 5) })
  const history = retainedReminders([new Date(2026, 11, 15, 7, 20)])
  const mounted = component(at(), undefined, history)
  t.after(() => mounted.app.unmount())
  const find = key => mounted.all().find(node => key in node.props)
  const click = async node => { node.props.onClick(new Click()); await vue.nextTick() }
  const panel = () => mounted.all().find(node => node.props['data-preset-transfer'] !== undefined)
  const rows = () => mounted.all(panel()).filter(node => node.type === 'li').map(node => mounted.all(node)
    .filter(child => child.type === '#text' && child.parent?.type !== 'button').map(child => child.text).join('').trim())
  const shareCount = () => mounted.all().find(node => node.props['data-preset-share-count'] !== undefined).text
  // Create three unique fixed tuples and confirm each via separate trusted activations.
  await click(find('data-history-preset-save'))
  const first = mounted.all(panel()).find(node => node.props['data-history-preset-share'] !== undefined)
  first.props.onClick(new Click()); await vue.nextTick()
  const firstConfirm = find('data-preset-share-confirm').props.onClick
  firstConfirm(new Click()); await vue.nextTick()
  assert.equal(rows().length, 1)
  assert.equal(find('data-preset-share-code').props.value, JSON.stringify({ version: 1, advance: 'all', activity: 'all' }))
  assert.match(find('data-preset-share-history').children.find(node => node.type === 'summary').text, /1\/5/)
  assert.match(shareCount(), /本次留存生成记录 1 \/ 1 次（去重匹配组合 1）。/)
  assert.match(mounted.text(), /不表示已复制、发送、接收或应用/)
  assert.doesNotMatch(rows().join(' '), /2026|午间|blob:|maimai-/)
  const codeClear = find('data-preset-transfer-clear').props.onClick
  codeClear(new Click()); await vue.nextTick()
  assert.equal(find('data-preset-share-code'), undefined)
  assert.equal(rows().length, 1, 'clearing the current share code does not erase generation history')
  for (const [advance, activity] of [[5, 'play'], [10, 'sleep']]) {
    // Select unique filters and save the canonical tuple.
    await click(mounted.all().find(node => node.props['data-history-activity'] === activity))
    await click(mounted.all().find(node => node.type === 'button' && node.text === `提前 ${advance} 分钟`))
    await click(find('data-history-preset-save'))
    const target = mounted.all(panel()).find(node => node.props['data-history-preset-share'] !== undefined && node.text.includes(activity === 'play' ? '玩耍' : '休息'))
    target.props.onClick(new Click()); await vue.nextTick()
    find('data-preset-share-confirm').props.onClick(new Click()); await vue.nextTick()
  }
  for (let index = 0; index < 3; index++) {
    const repeated = mounted.all(panel()).find(node => node.props['data-history-preset-share'] !== undefined && node.text.includes('休息'))
    repeated.props.onClick(new Click()); await vue.nextTick()
    find('data-preset-share-confirm').props.onClick(new Click()); await vue.nextTick()
  }
  assert.deepEqual(rows(), [
    '已生成分享码 · 提前 10 分钟 · 休息', '已生成分享码 · 提前 10 分钟 · 休息', '已生成分享码 · 提前 10 分钟 · 休息',
    '已生成分享码 · 提前 10 分钟 · 休息', '已生成分享码 · 提前 5 分钟 · 玩耍',
  ], 'history keeps only the latest five successful generations, including repeated tuples')
  assert.match(find('data-preset-share-history').children.find(node => node.type === 'summary').text, /5\/5/)
  assert.match(shareCount(), /本次留存生成记录 5 \/ 5 次（去重匹配组合 2）。/,
    'repeated successful generations count individually but deduplicate fixed combinations')
  // A same-day fresh scene sample preserves visit history but invalidates handlers.
  const staleClear = find('data-preset-share-history-clear').props.onClick
  await mounted.update(at(), undefined, history)
  staleClear(new Click()); await vue.nextTick()
  assert.equal(rows().length, 5)
  const clearHistory = find('data-preset-share-history-clear').props.onClick
  clearHistory(new Click()); await vue.nextTick()
  assert.equal(find('data-preset-share-history'), undefined)
  assert.deepEqual(mounted.events, [])
  await mounted.update(sampleCatStatus({ available: true, routineDate: new Date(2026, 11, 16, 14, 5) }), undefined, history)
  assert.equal(find('data-preset-share-history'), undefined, 'visit boundary clears the bounded generation history')
  assert.equal(mounted.all().some(node => node.props['data-export-kind'] !== undefined), false, 'visit end clears dispatch history too')
})

test('individual generated share entries can be removed without applying filters or reviving stale row handlers', async t => {
  const at = () => sampleCatStatus({ available: true, routineDate: new Date(2026, 11, 15, 14, 5) })
  const history = retainedReminders([new Date(2026, 11, 15, 7, 20)])
  const mounted = component(at(), undefined, history)
  t.after(() => mounted.app.unmount())
  const find = key => mounted.all().find(node => key in node.props)
  const click = async node => { const event = new Click(); event.currentTarget = node; node.props.onClick(event); await vue.nextTick() }
  const panel = () => mounted.all().find(node => node.props['data-preset-transfer'] !== undefined)
  const rowButtons = () => mounted.all(panel()).filter(node => node.type === 'button' && node.props['data-preset-share-history-remove'] !== undefined)
  const focus = node => { mounted.document.activeElement = node; node.focus?.({ preventScroll: true }) }
  const rows = () => mounted.all(panel()).filter(node => node.type === 'li').map(node => mounted.all(node)
    .filter(child => child.type === '#text' && child.parent?.type !== 'button').map(child => child.text).join('').trim())
  await click(mounted.all().find(node => node.props['data-history-activity'] === 'play'))
  await click(mounted.all().find(node => node.type === 'button' && node.text === '提前 5 分钟'))
  await click(find('data-history-preset-save'))
  const generate = async () => {
    const preset = mounted.all(panel()).find(node => node.props['data-history-preset-share'] !== undefined && node.text.includes('玩耍'))
    assert.ok(preset)
    await click(preset)
    find('data-preset-share-confirm').props.onClick(new Click()); await vue.nextTick()
  }
  await generate()
  await generate()
  assert.deepEqual(rows(), ['已生成分享码 · 提前 5 分钟 · 玩耍', '已生成分享码 · 提前 5 分钟 · 玩耍'])
  const staleFirst = rowButtons()[0].props.onClick
  const rejected = rowButtons()[1].props.onClick
  const rejectedEvent = new Click(false); rejectedEvent.currentTarget = rowButtons()[1]
  rejected(rejectedEvent); await vue.nextTick()
  assert.equal(rows().length, 2, 'untrusted removal does not change local history')
  await generate()
  const staleEvent = new Click(); staleEvent.currentTarget = rowButtons()[0]
  staleFirst(staleEvent); await vue.nextTick()
  assert.equal(rows().length, 3, 'old row handler cannot remove from a newer history snapshot')
  assert.deepEqual(rowButtons().map(button => button.props['aria-label']), [
    '移除第 1 条分享生成记录：提前 5 分钟 · 玩耍', '移除第 2 条分享生成记录：提前 5 分钟 · 玩耍',
    '移除第 3 条分享生成记录：提前 5 分钟 · 玩耍',
  ])
  focus(rowButtons()[1])
  await click(rowButtons()[1])
  await vue.nextTick()
  assert.deepEqual(rows(), ['已生成分享码 · 提前 5 分钟 · 玩耍', '已生成分享码 · 提前 5 分钟 · 玩耍'])
  assert.equal(mounted.document.activeElement, rowButtons()[1], 'focus advances to the surviving row at the removed position')
  assert.match(find('data-preset-share-count').text, /本次留存生成记录 2 \/ 2 次/)
  focus(rowButtons()[0])
  await click(rowButtons()[0]); await vue.nextTick()
  assert.equal(rowButtons().length, 1)
  assert.equal(mounted.document.activeElement, rowButtons()[0], 'removing the first row returns focus to the next entry')
  focus(rowButtons()[0])
  await click(rowButtons()[0]); await vue.nextTick()
  assert.equal(rowButtons().length, 0)
  assert.equal(mounted.document.activeElement, panel().children.find(node => node.type === 'summary'),
    'removing the last entry returns focus to the stable sharing disclosure')
  assert.deepEqual(mounted.events, [])
  await mounted.update(sampleCatStatus({ available: false }), undefined, history)
  assert.equal(rowButtons().length, 0, 'visit scope reset clears the individually managed history')
})

test('preset share previews, exports filters and confirmations are invalidated by edits and lifecycle boundaries', async t => {
  const date = new Date(2026, 11, 15, 14, 5)
  const snapshot = () => sampleCatStatus({ available: true, routineDate: date })
  const history = retainedReminders([new Date(2026, 11, 15, 7, 20)])
  const mounted = component(snapshot(), undefined, history)
  t.after(() => mounted.app.unmount())
  const find = key => mounted.all().find(node => key in node.props)
  const input = async value => { find('data-preset-import-code').props.onInput({ type: 'input', target: { value } }); await vue.nextTick() }
  const click = async key => { find(key).props.onClick(new Click()); await vue.nextTick() }
  const valid = JSON.stringify({ version: 1, advance: 0, activity: 'sleep' })
  await input(valid); await click('data-preset-import-preview')
  const staleConfirm = find('data-preset-import-confirm').props.onClick
  await input(JSON.stringify({ version: 1, advance: 10, activity: 'feed' }))
  staleConfirm(new Click()); await vue.nextTick()
  assert.equal(find('data-preset-import-confirm'), undefined)
  await click('data-preset-import-preview')
  const stalePreview = find('data-preset-import-preview').props.onClick
  mounted.controls.compositionstart(); stalePreview(new Click()); mounted.controls.compositionend(); stalePreview(new Click())
  await vue.nextTick()
  assert.equal(find('data-preset-import-confirm'), undefined, 'IME invalidates captured preview actions')
  await input(valid); await click('data-preset-import-preview')
  const staleDate = find('data-preset-import-confirm').props.onClick
  await mounted.update(sampleCatStatus({ available: true, routineDate: new Date(2026, 11, 16, 14, 5) }), undefined, history)
  staleDate(new Click()); await vue.nextTick()
  assert.equal(find('data-history-preset-apply'), undefined, 'visit boundary rejects old confirmation')
  assert.equal(find('data-preset-import-code').props.value, '')
  await mounted.update(snapshot(), undefined, history)
  await input(valid); await click('data-preset-import-preview')
  const staleHide = find('data-preset-import-confirm').props.onClick
  mounted.document.hidden = true; mounted.documentListeners.get('visibilitychange')(); mounted.document.hidden = false
  staleHide(new Click()); await vue.nextTick()
  assert.equal(find('data-preset-import-confirm'), undefined)
  assert.equal(find('data-preset-import-code').props.value, '')
  assert.deepEqual(mounted.events, [])
})

test('fixed filter presets are bounded, tuple-deduplicated and presentation-only', async t => {
  const date = new Date(2026, 11, 15, 14, 5)
  const snapshot = sampleCatStatus({ available: true, routineDate: date })
  const history = retainedReminders([new Date(2026, 11, 15, 7, 20)], [new Date(2026, 11, 15, 18, 20), 5])
  const reminder = sampleRoutineReminder(createRoutineReminderState(), date, true)
  const before = JSON.stringify({ reminder, history })
  const mounted = component(snapshot, reminder, history)
  t.after(() => mounted.app.unmount())
  const controls = () => mounted.all(mounted.all().find(node => 'data-routine-reminder-history' in node.props))
  const button = key => controls().find(node => key in node.props)
  const presets = () => controls().filter(node => 'data-history-preset-apply' in node.props)
  const labels = () => presets().map(node => node.text)
  const rows = () => controls().filter(node => node.type === 'li').map(node => mounted.all(node).map(child => child.text).join(' '))
  const click = async node => { node.props.onClick(new Click()); await vue.nextTick() }
  const rowsBefore = rows(), reportBefore = reportPanel(mounted)
  assert.match(button('data-history-preset-save').text, /保存当前组合 · 0\/3/)
  await click(button('data-history-preset-save'))
  assert.deepEqual(labels(), ['全部 · 全部活动'])
  assert.equal(presets()[0].props['aria-pressed'], true)
  const saved = button('data-history-preset-save').props.onClick
  saved(new Click()); await vue.nextTick()
  assert.equal(presets().length, 1, 'duplicate combinations are not added')
  await click(controls().find(node => node.props['data-history-activity'] === 'play'))
  assert.equal(presets()[0].props['aria-pressed'], false)
  await click(button('data-history-preset-save'))
  await click(controls().find(node => node.type === 'button' && node.text === '提前 10 分钟'))
  await click(button('data-history-preset-save'))
  assert.deepEqual(labels(), ['全部 · 全部活动', '全部 · 玩耍', '提前 10 分钟 · 玩耍'])
  await click(controls().find(node => node.props['data-history-activity'] === 'feed'))
  assert.equal(button('data-history-preset-save').props.disabled, true)
  await click(button('data-history-preset-save'))
  assert.equal(presets().length, 3, 'the handler also enforces the three-preset cap')
  await click(presets()[0])
  assert.deepEqual(controls().filter(node => node.type === 'button' && node.props['aria-pressed'] === true && !('data-history-preset-apply' in node.props)).map(node => node.text), ['全部', '全部活动'])
  assert.deepEqual(rows(), rowsBefore, 'applying a tuple filters the original canonical records')
  const staleApply = presets()[1].props.onClick
  await click(controls().find(node => node.props['data-history-preset-remove'] !== undefined && node.text === '移除 全部 · 玩耍'))
  staleApply(new Click()); await vue.nextTick()
  assert.deepEqual(labels(), ['全部 · 全部活动', '提前 10 分钟 · 玩耍'])
  assert.equal(presets()[0].props['aria-pressed'], true, 'removed tuple callbacks cannot reapply')
  await click(button('data-history-preset-clear'))
  assert.deepEqual(labels(), [])
  assert.match(mounted.text(), /暂无筛选预设/)
  assert.equal(reportPanel(mounted), reportBefore)
  assert.equal(JSON.stringify({ reminder, history }), before)
  assert.deepEqual(mounted.events, [])
  assert.deepEqual(mounted.downloads, [])
})

test('preset management reorders and removes only the bounded visit-local tuple list without applying filters', async t => {
  const date = new Date(2026, 11, 15, 14, 5)
  const snapshot = sampleCatStatus({ available: true, routineDate: date })
  const history = retainedReminders([new Date(2026, 11, 15, 7, 20)])
  const reminder = sampleRoutineReminder(createRoutineReminderState(), date, true)
  const mounted = component(snapshot, reminder, history)
  t.after(() => mounted.app.unmount())
  const historyPanel = () => mounted.all().find(node => node.props['data-routine-reminder-history'] !== undefined)
  const inHistory = () => mounted.all(historyPanel())
  const presets = () => mounted.all().filter(node => node.props['data-history-preset-apply'] !== undefined)
  const save = () => inHistory().find(node => node.props['data-history-preset-save'] !== undefined)
  const click = async node => { node.props.onClick(new Click()); await vue.nextTick() }
  const setActivity = async activity => click(inHistory().find(node => node.props['data-history-activity'] === activity))
  const activeFilters = () => inHistory().filter(node => node.props['aria-pressed'] === true
    && (node.props['data-history-activity'] !== undefined
      || node.type === 'button' && ['全部', '准点', '提前 5 分钟', '提前 10 分钟'].includes(node.text)))
  const initial = ['全部', '全部活动']
  assert.deepEqual(activeFilters().map(node => node.text), initial)
  const canonicalBefore = JSON.stringify({ reminder, history })
  await click(save())
  await setActivity('play'); await click(save())
  inHistory().find(node => node.type === 'button' && node.text === '提前 10 分钟').props.onClick(new Click())
  await vue.nextTick()
  const leadFive = inHistory().find(node => node.type === 'button' && node.text === '提前 5 分钟')
  leadFive.props.onClick(new Click()); await vue.nextTick()
  const leadTen = inHistory().find(node => node.type === 'button' && node.text === '提前 10 分钟')
  leadTen.props.onClick(new Click()); await vue.nextTick()
  assert.equal(inHistory().find(node => node.type === 'button' && node.text === '提前 10 分钟').props['aria-pressed'], true)
  await click(save())
  assert.deepEqual(presets().map(node => node.text), ['全部 · 全部活动', '全部 · 玩耍', '提前 10 分钟 · 玩耍'])
  const selectedBeforeManagement = activeFilters().map(node => node.text)
  assert.deepEqual(selectedBeforeManagement, ['提前 10 分钟', '玩耍'])
  assert.ok(mounted.all().find(node => node.props['data-history-preset-move-up'] !== undefined).props.disabled)
  const playDown = inHistory().filter(node => node.props['data-history-preset-move-down'] !== undefined)[1]
  const staleMove = playDown.props.onClick
  await click(playDown)
  assert.deepEqual(presets().map(node => node.text), ['全部 · 全部活动', '提前 10 分钟 · 玩耍', '全部 · 玩耍'])
  assert.deepEqual(activeFilters().map(node => node.text), selectedBeforeManagement, 'reordering does not apply or change active filters')
  assert.equal(JSON.stringify({ reminder, history }), canonicalBefore, 'management leaves canonical inputs unchanged')
  staleMove(new Click()); await vue.nextTick()
  assert.deepEqual(presets().map(node => node.text), ['全部 · 全部活动', '提前 10 分钟 · 玩耍', '全部 · 玩耍'], 'reordered rows retire detached callbacks')
  const lastDown = mounted.all().filter(node => node.props['data-history-preset-move-down'] !== undefined)
  assert.ok(lastDown.at(-1).props.disabled)
  const remove = mounted.all().find(node => node.props['data-history-preset-remove'] !== undefined && node.text === '移除 提前 10 分钟 · 玩耍')
  await click(remove)
  assert.deepEqual(presets().map(node => node.text), ['全部 · 全部活动', '全部 · 玩耍'])
  assert.deepEqual(activeFilters().map(node => node.text), selectedBeforeManagement, 'removal does not apply another preset')
  inHistory().find(node => node.type === 'button' && node.text === '全部').props.onClick(new Click()); await vue.nextTick()
  await setActivity('sleep')
  assert.equal(save().props.disabled, false, 'removal releases exactly one of the three slots')
  await click(save())
  assert.deepEqual(presets().map(node => node.text), ['全部 · 全部活动', '全部 · 玩耍', '全部 · 休息'])
  assert.equal(save().props.disabled, true, 'capacity remains capped at three after management')
  const share = mounted.all().find(node => node.props['data-history-preset-share'] !== undefined)
  const previewEvent = new Click(false)
  share.props.onClick(previewEvent)
  assert.equal(mounted.all().find(node => node.props['data-preset-share-proposal'] !== undefined), undefined,
    'untrusted share previews cannot expose a transfer proposal')
  mounted.controls.compositionstart(); share.props.onClick(new Click()); mounted.controls.compositionend()
  assert.equal(mounted.all().find(node => node.props['data-preset-share-proposal'] !== undefined), undefined,
    'IME retires management and share actions')
  await mounted.update(sampleCatStatus({ available: true, routineDate: new Date(2026, 11, 16, 14, 5) }), reminder, history)
  assert.equal(presets().length, 0, 'visit boundary clears all visit-local presets')
  assert.equal(mounted.all().filter(node => node.props['data-preset-import-proposal'] !== undefined).length, 0)
  assert.deepEqual(mounted.events, [])
})

test('share management needs fresh independent trusted confirmation and retires stale proposals after edits and hide', async t => {
  const date = new Date(2026, 11, 15, 14, 5)
  const snapshot = sampleCatStatus({ available: true, routineDate: date })
  const history = retainedReminders([new Date(2026, 11, 15, 7, 20)])
  const mounted = component(snapshot, undefined, history)
  t.after(() => mounted.app.unmount())
  const control = key => mounted.all().find(node => key in node.props)
  const click = async key => { control(key).props.onClick(new Click()); await vue.nextTick() }
  const historyPanel = () => mounted.all().find(node => node.props['data-routine-reminder-history'] !== undefined)
  const historyControls = () => mounted.all(historyPanel())
  const shareDetails = () => mounted.all().find(node => node.props['data-preset-transfer'] !== undefined)
  const presets = () => historyControls().filter(node => node.props['data-history-preset-apply'] !== undefined)
  await click('data-history-preset-save')
  historyControls().find(node => node.props['data-history-activity'] === 'play').props.onClick(new Click()); await vue.nextTick()
  await click('data-history-preset-save')
  const preview = mounted.all(shareDetails()).find(node => node.props['data-history-preset-share'] !== undefined).props.onClick
  const firstEvent = new Click()
  preview(firstEvent); await vue.nextTick()
  assert.match(mounted.text(), /将手动分享「全部 · 全部活动」/)
  const sameEventConfirm = control('data-preset-share-confirm').props.onClick
  sameEventConfirm(firstEvent); await vue.nextTick()
  assert.equal(control('data-preset-share-code'), undefined, 'the same activation cannot preview and confirm')
  sameEventConfirm(new Click()); await vue.nextTick()
  assert.ok(control('data-preset-share-code'))
  mounted.all(shareDetails()).find(node => node.props['data-history-preset-share'] !== undefined).props.onClick(new Click()); await vue.nextTick()
  const staleAfterEdit = control('data-preset-share-confirm').props.onClick
  const firstMove = historyControls().find(node => node.props['data-history-preset-move-down'] !== undefined)
  firstMove.props.onClick(new Click()); await vue.nextTick()
  staleAfterEdit(new Click()); await vue.nextTick()
  assert.equal(control('data-preset-share-code'), undefined, 'reordering clears the old proposal and retires its confirmation')
  assert.equal(control('data-preset-share-proposal'), undefined)
  const shareAfterEdit = mounted.all(shareDetails()).find(node => node.props['data-history-preset-share'] !== undefined).props.onClick
  shareAfterEdit(new Click()); await vue.nextTick()
  const staleAfterHide = control('data-preset-share-confirm').props.onClick
  mounted.document.hidden = true; mounted.documentListeners.get('visibilitychange')(); mounted.document.hidden = false
  staleAfterHide(new Click()); await vue.nextTick()
  assert.equal(control('data-preset-share-code'), undefined, 'hiding the page clears and retires a pending share')
  assert.equal(presets().length, 0, 'hide clears all visit-local presets')
  assert.deepEqual(mounted.events, [])
})

test('preset actions reject untrusted, IME and stale controls and clear on date, scene, visibility and unmount boundaries', async t => {
  const date = new Date(2026, 11, 15, 14, 5)
  const snapshot = () => sampleCatStatus({ available: true, routineDate: date })
  const history = retainedReminders([new Date(2026, 11, 15, 7, 20)])
  const mounted = component(snapshot(), undefined, history)
  t.after(() => mounted.app.unmount())
  const save = () => mounted.all().find(node => 'data-history-preset-save' in node.props)
  const presets = () => mounted.all().filter(node => 'data-history-preset-apply' in node.props)
  const captured = save().props.onClick
  for (const event of [new Click(false), new Click(true, 'keydown'), { type: 'click', isTrusted: true },
    Object.assign(new Click(), { isComposing: true }), Object.assign(new Click(), { keyCode: 229 }), Object.assign(new Click(), { defaultPrevented: true })]) captured(event)
  mounted.document.hidden = true; captured(new Click()); mounted.document.hidden = false
  mounted.controls.compositionstart(); captured(new Click()); mounted.controls.compositionend(); captured(new Click())
  await vue.nextTick()
  assert.equal(presets().length, 0, 'ending IME never revives a captured action')
  save().props.onClick(new Click()); await vue.nextTick()
  assert.equal(presets().length, 1)
  const old = save().props.onClick
  await mounted.update(snapshot())
  old(new Click()); await vue.nextTick()
  assert.equal(presets().length, 1, 'new same-day samples retain the visit presets but retire controls')
  for (const next of [sampleCatStatus({ available: true, routineDate: new Date(2026, 11, 16, 14, 5) }),
    sampleCatStatus({ available: false, routineDate: date }), sampleCatStatus({ available: true })]) {
    const stale = save().props.onClick
    await mounted.update(next)
    stale(new Click()); await vue.nextTick()
    assert.equal(presets().length, 0)
    await mounted.update(snapshot())
    save().props.onClick(new Click()); await vue.nextTick()
    assert.equal(presets().length, 1)
  }
  const beforeHide = save().props.onClick
  mounted.document.hidden = true; mounted.documentListeners.get('visibilitychange')(); mounted.document.hidden = false
  beforeHide(new Click()); await vue.nextTick()
  assert.equal(presets().length, 0)
  save().props.onClick(new Click()); await vue.nextTick()
  assert.equal(presets().length, 1)
  const beforeUnmount = save().props.onClick
  mounted.app.unmount(); beforeUnmount(new Click())
  assert.equal(mounted.documentListeners.size, 0)
  assert.deepEqual(mounted.events, [])
  assert.deepEqual(mounted.downloads, [])
})

test('bounded export activity records trusted dispatch metadata, never failed downloads or file contents', async t => {
  const date = new Date(2026, 11, 15, 14, 5)
  const snapshot = sampleCatStatus({ available: true, routineDate: date })
  const history = retainedReminders([new Date(2026, 11, 14, 10)], [new Date(2026, 11, 15, 7, 20)])
  const mounted = component(snapshot, undefined, history)
  t.after(() => mounted.app.unmount())
  const control = key => mounted.all().find(node => key in node.props)
  const entries = () => mounted.all().filter(node => 'data-export-kind' in node.props)
  const entryText = node => mounted.all(node).map(child => child.text).join(' ')
  const click = async key => { control(key).props.onClick(new Click()); await vue.nextTick() }
  assert.match(mounted.text(), /暂无已发起下载/)
  const retired = control('data-routine-history-export').props.onClick
  mounted.controls.compositionstart(); retired(new Click()); mounted.controls.compositionend(); retired(new Click())
  await vue.nextTick()
  for (const event of [new Click(false), new Click(true, 'keydown'), { type: 'click', isTrusted: true },
    Object.assign(new Click(), { isComposing: true }), Object.assign(new Click(), { keyCode: 229 })]) control('data-routine-history-export').props.onClick(event)
  assert.equal(mounted.downloads.length, 0)
  mounted.controls.failCreate = true
  await click('data-routine-history-export')
  mounted.controls.failCreate = false
  mounted.controls.failClick = true
  await click('data-routine-history-export')
  mounted.controls.failClick = false
  assert.equal(entries().length, 0, 'neither URL failure nor thrown anchor clicks record success')
  assert.equal(mounted.downloads.length, 1, 'the anchor failed after the Blob was created')
  assert.deepEqual(mounted.revoked, ['blob:weekly-1'])
  for (let i = 0; i < 7; i++) await click('data-routine-history-export')
  assert.equal(entries().length, 5)
  assert.ok(entries().every(node => node.props['data-export-kind'] === 'history'))
  assert.ok(entries().every(node => /已发起下载 · 提醒历史 CSV · 2 条提醒/.test(entryText(node)) && entryText(node).includes('全部 · 全部活动')))
  await click('data-routine-report-export')
  assert.equal(entries().length, 5)
  assert.deepEqual(entries().map(node => node.props['data-export-kind']), ['weekly', 'history', 'history', 'history', 'history'])
  const activityPanel = () => mounted.all().find(node => node.props['data-routine-export-activity'] !== undefined)
  const activityControls = () => mounted.all(activityPanel())
  const activityFilters = () => activityControls().filter(node => node.props['data-export-activity-filter'] !== undefined)
  const visibleKinds = () => entries().map(node => node.props['data-export-kind'])
  assert.deepEqual(activityFilters().map(node => node.text), ['全部发起 5', '提醒历史 CSV 4', '作息周报 CSV 1'])
  const countFilters = () => activityControls().filter(node => node.props['data-export-count-filter'] !== undefined)
  assert.deepEqual(countFilters().map(node => node.text), ['任意数量 5', '零条提醒 0', '单条提醒 0', '多条提醒 5'])
  const countStatus = () => activityControls().find(node => node.props['data-export-activity-statistics'] !== undefined).text
  const bandFilters = () => activityControls().filter(node => node.props['data-export-reminder-band'] !== undefined)
  assert.deepEqual(bandFilters().map(node => node.text), ['任意量级 5', '零条 0', '一条 0', '两至三条 5', '四条以上 0'])
  const recencyFilters = () => activityControls().filter(node => node.props['data-export-recency-filter'] !== undefined)
  assert.deepEqual(recencyFilters().map(node => node.text), ['全部留存记录 5', '最新 1 条先筛 1', '最新 3 条先筛 3'])
  assert.match(countStatus(), /提醒历史 4 次，作息周报 1 次，提醒条数合计 10；最近范围 5 \/ 5 条中的提醒合计 10 条；全部留存 10 条/)
  const oldHistoryFilter = activityFilters().find(node => node.props['data-export-activity-filter'] === 'history').props.onClick
  await click('data-export-activity-filter')
  activityFilters().find(node => node.props['data-export-activity-filter'] === 'history').props.onClick(new Click()); await vue.nextTick()
  assert.deepEqual(visibleKinds(), ['history', 'history', 'history', 'history'])
  assert.match(mounted.text(), /当前显示 4 \/ 5 条下载发起记录/)
  const historyCsv = mounted.downloads.find(entry => entry?.download === 'maimai-reminder-history.csv')
  assert.ok(historyCsv, 'filtering preserves the already-dispatched CSV')
  activityFilters().find(node => node.props['data-export-activity-filter'] === 'weekly').props.onClick(new Click()); await vue.nextTick()
  oldHistoryFilter(new Click()); await vue.nextTick()
  assert.deepEqual(visibleKinds(), ['weekly'], 'old filter handlers cannot replace a newer filter')
  assert.deepEqual(activityFilters().map(node => node.props['aria-pressed']), [false, false, true])
  const staleCountFilter = countFilters().find(node => node.props['data-export-count-filter'] === 'one').props.onClick
  countFilters().find(node => node.props['data-export-count-filter'] === 'none').props.onClick(new Click()); await vue.nextTick()
  assert.deepEqual(visibleKinds(), [], 'zero-reminder filter intersects with the selected weekly kind')
  assert.match(mounted.text(), /当前组合没有匹配的下载发起记录/)
  assert.match(countStatus(), /当前筛选统计：提醒历史 0 次，作息周报 0 次，提醒条数合计 0/)
  assert.match(countStatus(), /全部留存 10 条/)
  assert.deepEqual(activityFilters().map(node => node.props['aria-pressed']), [false, false, true], 'filters intersect without changing type selections')
  countFilters().find(node => node.props['data-export-count-filter'] === 'all').props.onClick(new Click()); await vue.nextTick()
  const band = bandFilters().find(node => node.props['data-export-reminder-band'] === 'two-three')
  const staleBand = band.props.onClick
  band.props.onClick(new Click()); await vue.nextTick()
  assert.deepEqual(visibleKinds(), ['weekly'], 'reminder-band filtering intersects with type and recency')
  assert.deepEqual(bandFilters().map(node => node.props['aria-pressed']), [false, false, false, true, false])
  staleBand(new Click()); await vue.nextTick()
  assert.deepEqual(visibleKinds(), ['weekly'], 'stale reminder-band callbacks cannot replace a newer selection')
  bandFilters().find(node => node.props['data-export-reminder-band'] === 'all').props.onClick(new Click()); await vue.nextTick()
  const recentOne = recencyFilters().find(node => node.props['data-export-recency-filter'] === 'latest-one')
  const staleRecency = recentOne.props.onClick
  recentOne.props.onClick(new Click()); await vue.nextTick()
  assert.deepEqual(visibleKinds(), ['weekly'], 'recency takes the newest retained dispatch before the type intersection')
  assert.deepEqual(recencyFilters().map(node => node.props['aria-pressed']), [false, true, false])
  assert.match(countStatus(), /最近范围 1 \/ 5 条中的提醒合计 2 条；全部留存 10 条/)
  staleRecency(new Click()); await vue.nextTick()
  assert.deepEqual(visibleKinds(), ['weekly'], 'a detached selection cannot change a later filter generation')
  const latestThree = recencyFilters().find(node => node.props['data-export-recency-filter'] === 'latest-three')
  latestThree.props.onClick(new Click()); await vue.nextTick()
  assert.deepEqual(visibleKinds(), ['weekly'], 'latest-three includes the recent weekly plus two history exports before type filtering')
  assert.match(countStatus(), /提醒历史 0 次，作息周报 1 次，提醒条数合计 2/)
  countFilters().find(node => node.props['data-export-count-filter'] === 'all').props.onClick(new Click()); await vue.nextTick()
  assert.deepEqual(visibleKinds(), ['weekly'], 'restoring any quantity exposes the selected weekly dispatch')
  staleCountFilter(new Click()); await vue.nextTick()
  assert.deepEqual(countFilters().map(node => node.props['aria-pressed']), [true, false, false, false], 'older quantity handlers cannot replace a newer selection')
  await click('data-export-activity-reset')
  assert.deepEqual(visibleKinds(), ['weekly', 'history', 'history', 'history', 'history'])
  assert.deepEqual(activityFilters().map(node => node.props['aria-pressed']), [true, false, false])
  assert.deepEqual(bandFilters().map(node => node.props['aria-pressed']), [true, false, false, false, false])
  assert.deepEqual(recencyFilters().map(node => node.props['aria-pressed']), [true, false, false])
  assert.match(entryText(entries()[0]), /已发起下载 · 作息周报 CSV · 2 条提醒.*2026-12-14 至 2026-12-20/)
  assert.match(mounted.text(), /仅记录已发起下载，不代表文件已保存/)
  assert.doesNotMatch(entries().map(entryText).join(' '), /blob:|data:|text\/csv|时段|午间小睡|晨间玩耍|maimai-/)
  await mounted.update(sampleCatStatus({ available: true, routineDate: date }))
  assert.equal(entries().length, 5, 'same-day scene samples do not wipe activity history')
  const staleClear = control('data-routine-export-activity-clear').props.onClick
  mounted.controls.compositionstart(); staleClear(new Click()); mounted.controls.compositionend(); staleClear(new Click())
  await vue.nextTick()
  assert.equal(entries().length, 5, 'IME retires clear controls rather than clearing valid metadata')
  countFilters().find(node => node.props['data-export-count-filter'] === 'one').props.onClick(new Click()); await vue.nextTick()
  const resetHandler = activityControls().find(node => node.props['data-export-activity-reset'] !== undefined).props.onClick
  await click('data-export-activity-reset')
  assert.deepEqual(countFilters().map(node => node.props['aria-pressed']), [true, false, false, false])
  assert.deepEqual(bandFilters().map(node => node.props['aria-pressed']), [true, false, false, false, false])
  assert.deepEqual(visibleKinds(), ['weekly', 'history', 'history', 'history', 'history'])
  resetHandler(new Click())
  assert.deepEqual(countFilters().map(node => node.props['aria-pressed']), [true, false, false, false], 'stale reset handlers are retired with a same-day sample')
  const staleRecencyAfterSample = recencyFilters().find(node => node.props['data-export-recency-filter'] === 'latest-three').props.onClick
  await click('data-routine-export-activity-clear')
  staleRecencyAfterSample(new Click()); await vue.nextTick()
  assert.equal(entries().length, 0)
  assert.equal(activityControls().find(node => node.props['data-export-recency-filter'] !== undefined), undefined)
  assert.equal(control('data-routine-export-activity-clear'), undefined)
  assert.match(mounted.text(), /暂无已发起下载/)
  assert.equal(activityControls().find(node => node.props['data-export-count-filter'] !== undefined), undefined)
  assert.equal(activityControls().find(node => node.props['data-export-reminder-band'] !== undefined), undefined)
  assert.match(countStatus(), /提醒历史 0 次，作息周报 0 次，提醒条数合计 0；最近范围 0 \/ 0 条中的提醒合计 0 条；全部留存 0 条/)
  assert.deepEqual(mounted.events, [])
})

test('export activity and Blob URLs retire on date, scene, hidden and unmount boundaries without replay', async t => {
  for (const reason of ['date', 'unavailable', 'calendar', 'hide', 'unmount']) await t.test(reason, async () => {
    const date = new Date(2026, 11, 15, 14, 5)
    const snapshot = sampleCatStatus({ available: true, routineDate: date })
    const history = retainedReminders([new Date(2026, 11, 15, 7, 20)])
    const mounted = component(snapshot, undefined, history)
    const entries = () => mounted.all().filter(node => 'data-export-kind' in node.props)
    const button = () => mounted.all().find(node => 'data-routine-history-export' in node.props)
    button().props.onClick(new Click()); await vue.nextTick()
    assert.equal(entries().length, 1)
    const captured = button().props.onClick
    if (reason === 'date') await mounted.update(sampleCatStatus({ available: true, routineDate: new Date(2026, 11, 16, 14, 5) }))
    else if (reason === 'unavailable') await mounted.update(sampleCatStatus({ available: false, routineDate: date }))
    else if (reason === 'calendar') await mounted.update(sampleCatStatus({ available: true }))
    else if (reason === 'hide') {
      mounted.document.hidden = true; mounted.documentListeners.get('visibilitychange')(); mounted.document.hidden = false
      await vue.nextTick()
    } else { mounted.app.unmount(); await vue.nextTick() }
    captured(new Click()); await vue.nextTick()
    assert.equal(entries().length, 0)
    assert.equal(mounted.downloads.length, 2, 'stale callbacks cannot dispatch after a lifecycle boundary')
    assert.deepEqual(mounted.revoked, ['blob:weekly-1'])
    if (reason !== 'unmount') {
      await mounted.update(snapshot)
      captured(new Click()); await vue.nextTick()
      assert.equal(entries().length, 0, 'restoring the source does not replay old dispatches')
      mounted.app.unmount()
    }
    assert.deepEqual(mounted.events, [])
    assert.equal(mounted.documentListeners.size, 0)
  })
})

test('weekly report follows local Monday to Sunday across New Year, independently of the history filter', async t => {
  const at = (day, minute = 600) => new Date(2026, 11, day, 0, minute)
  const snapshot = (day, minute) => sampleCatStatus({ available: true, routineDate: at(day, minute) })
  const history = retainedReminders([at(27)], [at(28)], [at(32, 590), 10], [at(32, 960)], [at(34, 595), 5])
  const mounted = component(snapshot(32, 589), undefined, history)
  t.after(() => mounted.app.unmount())
  const report = () => reportPanel(mounted)
  assert.match(report(), /本地时间 · 周一至周日 2026-12-28 至 2027-01-03/)
  assert.match(report(), /固定计划 · 每天 10 段，全周 70 段/)
  assert.match(report(), /玩耍时段为 07:20–10:00、18:20–21:00/)
  assert.match(report(), /1 天共 1 条，准点 1 条，提前 0 条/, 'exclude last Sunday and future days and windows')
  await mounted.update(snapshot(32, 590))
  assert.match(report(), /2 天共 2 条，准点 1 条，提前 1 条/, 'the lead window counts before the target slot')
  await mounted.update(snapshot(32, 960))
  assert.match(report(), /2 天共 3 条，准点 2 条，提前 1 条/)
  await mounted.update(snapshot(34, 1439))
  assert.match(report(), /3 天共 4 条，准点 2 条，提前 2 条/)
  const allReminders = report()
  mounted.all().find(value => value.type === 'button' && value.text === '提前 5 分钟').props.onClick()
  await vue.nextTick()
  assert.equal(report(), allReminders)
  await mounted.update(snapshot(35, 0))
  assert.match(report(), /2027-01-04 至 2027-01-10/)
  assert.match(report(), /近期记录中暂无本周提醒/)
  assert.doesNotMatch(report(), /2026-12-28|共 4 条/)
  assert.deepEqual(mounted.events, [])
})

test('weekly report distinguishes a bounded visit from the plan and drops stale dates on frame loss', async t => {
  const date = vm.runInNewContext('new Date(2024, 2, 2, 23, 59)')
  date.getDate = () => 17
  const status = sampleCatStatus({ available: true, routineDate: date })
  date.setDate(4)
  assert.equal(status.routineCalendar.dateLabel, '2024-03-02', 'copy the real local day before the scene reuses its Date')
  const mounted = component(status)
  t.after(() => mounted.app.unmount())
  const report = () => reportPanel(mounted)
  assert.match(report(), /2024-02-26 至 2024-03-03/)
  assert.match(report(), /近期记录中暂无本周提醒/)
  const history = retainedReminders(...Array.from({ length: 6 }, (_, i) => [new Date(2024, 1, 26 + i, 10)]))
  await mounted.update(status, undefined, history)
  assert.match(report(), /5 天共 5 条，准点 5 条，提前 0 条/)
  assert.match(report(), /本次访问只保留最近 5 条提醒，无法反映整周的实际活动/)
  assert.doesNotMatch(report(), /完成|达成/)
  for (const unavailable of [sampleCatStatus({ available: false, routineDate: date }),
    sampleCatStatus({ available: true, routineDate: new Date(NaN) }), sampleCatStatus({ available: true })]) {
    await mounted.update(unavailable)
    assert.match(report(), /本周日期未知，等待有效场景帧/)
    assert.doesNotMatch(report(), /2024-|本周留存提醒|暂无本周提醒/)
  }
  await mounted.update(status, undefined, [history[0], history[0], { ...history[1], key: 0 }])
  assert.match(report(), /1 天共 1 条/)
  await mounted.update(status, undefined, createRoutineReminderHistory())
  assert.match(report(), /近期记录中暂无本周提醒/)
  assert.equal(history.length, 5)
  assert.deepEqual(mounted.events, [])
  assert.doesNotMatch(componentSource, /Date\.now\(|new Date\(\s*\)|recordRoutineReminder\(|sampleRoutineReminder\(/)
})

test('weekly report exports a trusted local CSV with a bounded reminder scope and revokes stale URLs', async t => {
  const date = new Date(2026, 11, 15, 14, 5)
  const status = sampleCatStatus({ available: true, routineDate: date })
  const history = retainedReminders([new Date(2026, 11, 14, 10)], [new Date(2026, 11, 15, 10)])
  const mounted = component(status, undefined, history)
  t.after(() => mounted.app.unmount())
  const report = () => mounted.all().find(value => 'data-routine-weekly-report' in value.props)
  const button = () => mounted.all(report()).find(value => value.props['data-routine-report-export'] !== undefined)
  const exportClick = button().props.onClick
  mounted.document.hidden = true
  exportClick(new Click())
  assert.equal(mounted.downloads.length, 0, 'background exports are rejected')
  mounted.document.hidden = false
  for (const event of [new Click(false), new Click(true, 'keydown'), { isTrusted: true, type: 'click' }]) exportClick(event)
  assert.equal(mounted.downloads.length, 0, 'only a trusted mouse click can start a download')
  exportClick(new Click())
  await vue.nextTick()
  assert.match(report().children.map(value => value.text).join(' '), /已发起 CSV 周报下载；仅含固定日程和本次访问留存提醒。/)
  assert.equal(mounted.downloads.length, 2)
  const blob = mounted.downloads[0]
  assert.equal(blob.type, 'text/csv;charset=utf-8')
  assert.equal(mounted.downloads[1].download, 'maimai-routine-2026-12-14.csv')
  const historyExport = mounted.all().find(value => value.props['data-routine-history-export'] !== undefined)
  assert.ok(historyExport)
  assert.equal(historyExport.text, '导出当前筛选历史 CSV')
  assert.equal(historyExport.props.disabled, false)
  const bytes = new Uint8Array(await blob.arrayBuffer())
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf], 'UTF-8 BOM supports local spreadsheet readers')
  const csv = await blob.text()
  assert.match(csv, /"麦麦作息周报","2026-12-14","2026-12-20"/)
  assert.match(csv, /本次访问留存，最多五条，不代表整周实际活动/)
  assert.match(csv, /"每天 10 段，全周 70 段"/)
  assert.match(csv, /"每天玩耍时段","07:20–10:00、18:20–21:00"/)
  assert.match(csv, /"00:00–06:00","夜间休息","休息"/)
  assert.match(csv, /"10:00–16:00","午间小睡","休息"/)
  assert.match(csv, /"本周留存提醒","时段","名称","方式"/)
  assert.match(csv, /"2026-12-15","10:00–16:00","午间小睡","准点"/)
  assert.doesNotMatch(csv, /2026-12-16|private/)
  await mounted.update(sampleCatStatus({ available: true, routineDate: new Date(2026, 11, 16, 14, 5) }), undefined, history)
  assert.deepEqual(mounted.revoked, ['blob:weekly-1'], 'new scene date revokes the previous object URL')
  exportClick(new Click())
  assert.equal(mounted.downloads.length, 2, 'retired report handlers cannot export a new date')
  assert.doesNotMatch(mounted.text(), /已发起 CSV/)
  button().props.onClick(new Click())
  assert.equal(mounted.downloads.length, 4)
  const retired = button().props.onClick
  mounted.app.unmount()
  assert.deepEqual(mounted.revoked, ['blob:weekly-1', 'blob:weekly-3'])
  retired(new Click())
  assert.equal(mounted.downloads.length, 4, 'unmounted handlers cannot start a download')
  assert.equal(mounted.documentListeners.has('visibilitychange'), false)
})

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
    routineCalendar: null,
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

test('routine calendar highlights the scene-local weekday and current fixed slot', () => {
  const routineDate = new Date(2026, 11, 15, 14, 5)
  const snapshot = sampleCatStatus({ available: true, routine: 'sleep', routineDate, care: [] })
  assert.equal(snapshot.routineCalendar?.weekday, 2)
  assert.equal(snapshot.routineCalendar?.minuteOfDay, 845)
  assert.equal(snapshot.routineCalendar?.minuteLabel, '14:05')
  assert.equal(snapshot.routineCalendar?.slot.startMinute, 600)
  assert.equal(snapshot.routineCalendar?.slot.label, '午间小睡')
  assert.equal(sampleCatStatus({ available: false, routineDate }).routineCalendar, null,
    'an unavailable scene must not expose a stale calendar highlight')
  assert.equal(sampleCatStatus({ available: true, routineDate: new Date(Number.NaN) }).routineCalendar, null)
})

test('calendar covers each boundary exactly once and accepts only a real local Date', () => {
  for (let minute = 0; minute < 1440; minute++) {
    const date = new Date(2026, 11, 15, Math.floor(minute / 60), minute % 60)
    const status = sampleCatStatus({ available: true, routineDate: date })
    const expected = routine.CAT_ROUTINE_SCHEDULE.find(slot => slot.startMinute <= minute && minute < slot.endMinute)
    assert.equal(status.routineCalendar.slot, expected)
    assert.equal(status.routineCalendar.weekday, 2)
    assert.equal(status.routineLabel, CAT_STATUS_UNKNOWN, 'calendar is a timetable, not proof of an actual pose')
  }
  const otherRealm = vm.runInNewContext('new Date(2026, 11, 15, 7, 20)')
  assert.equal(sampleCatStatus({ available: true, routineDate: otherRealm }).routineCalendar.slot.startMinute, 440)
  for (const value of [null, undefined, '2026-12-15', {}, { getTime: () => 0, getDay: () => 2 }]) {
    assert.equal(sampleCatStatus({ available: true, routineDate: value }).routineCalendar, null)
  }
})

test('calendar removes old highlights when unavailable and resumes on the next scene sample', async () => {
  const mounted = component(sampleCatStatus({ available: true, routineDate: new Date(2026, 11, 14, 23, 59) }))
  assert.deepEqual(mounted.all().filter(value => value.props['aria-current'] === 'date').map(value => value.props['data-routine-weekday']), [1])
  assert.deepEqual(mounted.all().filter(value => value.props['aria-current'] === 'time').map(value => value.props['data-routine-start']), [1320])
  await mounted.update(sampleCatStatus({ available: false, routineDate: new Date(2026, 11, 14, 23, 59) }))
  assert.equal(mounted.all().filter(value => value.props['aria-current']).length, 0)
  assert.match(mounted.text(), /当前时段未知/)
  assert.equal(mounted.all().filter(value => value.props['data-routine-weekday'] !== undefined).length, 7)
  await mounted.update(sampleCatStatus({ available: true, routineDate: new Date(2026, 11, 15, 0, 0) }))
  assert.deepEqual(mounted.all().filter(value => value.props['aria-current'] === 'date').map(value => value.props['data-routine-weekday']), [2])
  assert.deepEqual(mounted.all().filter(value => value.props['aria-current'] === 'time').map(value => value.props['data-routine-start']), [0])
  mounted.app.unmount()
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

test('weekly overview highlights only the current local day and routine slot', () => {
  const mounted = component(sampleCatStatus({
    available: true, routine: 'sleep', routineDate: new Date(2026, 11, 15, 14, 5), care: [],
  }))
  const weekDays = mounted.all().filter(value => value.props['data-routine-weekday'] !== undefined)
  assert.equal(weekDays.length, 7)
  assert.deepEqual(weekDays.filter(value => value.props['aria-current'] === 'date').map(value => value.props['data-routine-weekday']), [2])
  const activeSlots = mounted.all().filter(value => value.props['data-active-slot'] === 'true')
  assert.equal(activeSlots.length, 1)
  assert.equal(activeSlots[0].props['data-routine-start'], 600)
  assert.match(mounted.text(), /周概览/)
  assert.match(mounted.text(), /14:05\s*·\s*10:00–16:00\s*·\s*午间小睡/)
  mounted.app.unmount()
})

test('reminder controls only request changes to the matching sampled slot and preserve calendar accessibility', async t => {
  const date = new Date(2026, 11, 15, 7, 19)
  const status = sampleCatStatus({ available: true, routineDate: date })
  const reminder = sampleRoutineReminder(createRoutineReminderState(), date, true)
  const mounted = component(status, reminder)
  t.after(() => mounted.app.unmount())
  const buttons = () => mounted.all(mounted.all().find(value => value.props['aria-label'] === '作息时段提醒')).filter(value => value.type === 'button')
  const region = mounted.all().find(value => value.props.role === 'status')
  const group = mounted.all().find(value => value.props.role === 'group')
  assert.equal(group.props['aria-describedby'], region.props.id)
  assert.equal(region.props['aria-live'], 'polite')
  assert.equal(region.props['aria-atomic'], 'true')
  assert.match(mounted.text(), /作息提醒.*07:00–07:20.*早餐姿态/)
  assert.match(mounted.text(), /日常节律\s*未知/, 'the timetable does not prove that the pose has begun')
  assert.equal(mounted.all().filter(value => value.props['aria-current'] === 'time').length, 1)
  assert.equal(buttons().length, 5)
  const button = label => buttons().find(value => value.text === label)
  const mute = button('静音作息提醒').props.onClick
  const snooze = button('暂缓至下个时段').props.onClick
  for (const event of [new Click(false), new Click(true, 'keydown'), { isTrusted: true, type: 'click' }]) mute(event)
  mounted.document.hidden = true
  snooze(new Click())
  mounted.document.hidden = false
  assert.deepEqual(mounted.events, [])
  const event = new Click()
  snooze(event)
  assert.deepEqual(mounted.events, [[event, 'snooze', reminder]])
  assert.equal(reminder.snoozed, false, 'the parent owns reminder state')
  const snoozed = changeRoutineReminder(reminder, 'snooze')
  await mounted.update(status, snoozed)
  assert.match(mounted.text(), /作息提醒已暂缓至下个时段/)
  mute(new Click())
  snooze(new Click())
  assert.equal(mounted.events.length, 1, 'detached controls cannot override a newer sample')
  button('取消暂缓').props.onClick(event)
  button('静音作息提醒').props.onClick(event)
  assert.deepEqual(mounted.events.slice(1), [[event, 'resume', snoozed], [event, 'mute', snoozed]])
  const muted = changeRoutineReminder(snoozed, 'mute')
  await mounted.update(status, muted)
  assert.match(mounted.text(), /作息提醒已静音/)
  assert.ok(button('暂缓至下个时段').props.disabled)
  button('取消静音').props.onClick(event)
  assert.deepEqual(mounted.events.at(-1), [event, 'unmute', muted])
})

test('advance choices are explicit, independent from mute, and detached controls cannot alter a newer preference', async t => {
  const date = new Date(2026, 11, 15, 9, 40)
  const status = sampleCatStatus({ available: true, routineDate: date })
  let reminder = sampleRoutineReminder(createRoutineReminderState(), date, true)
  const mounted = component(status, reminder)
  t.after(() => mounted.app.unmount())
  const choices = () => mounted.all(mounted.all().find(value => value.props['aria-label'] === '作息时段提醒')).filter(value => value.type === 'button' && 'aria-pressed' in value.props)
  const buttons = choices()
  const stale = buttons[2].props.onClick
  assert.deepEqual(buttons.map(button => button.text), ['准点', '提前 5 分钟', '提前 10 分钟'])
  assert.deepEqual(buttons.map(button => button.props['aria-pressed']), [true, false, false])
  for (const event of [new Click(false), new Click(true, 'keydown'), { isTrusted: true, type: 'click' }]) buttons[1].props.onClick(event)
  mounted.document.hidden = true
  buttons[1].props.onClick(new Click())
  mounted.document.hidden = false
  assert.deepEqual(mounted.events, [])
  const event = new Click()
  buttons[1].props.onClick(event)
  assert.deepEqual(mounted.events, [[event, 5, reminder]])
  reminder = changeRoutineReminder(reminder, 5)
  await mounted.update(status, reminder)
  assert.deepEqual(choices().map(button => button.props['aria-pressed']), [false, true, false])
  stale(event)
  assert.equal(mounted.events.length, 1)
  reminder = changeRoutineReminder(reminder, 'mute')
  await mounted.update(status, reminder)
  assert.ok(choices().every(button => !button.props.disabled))
  choices()[2].props.onClick(event)
  assert.deepEqual(mounted.events.at(-1), [event, 10, reminder])
  assert.equal(reminder.muted, true, 'the child only requests a preference and never unmutes it')
  assert.equal(reminder.advanceMinutes, 5)
})

test('an unavailable, late or mismatched reminder cannot show an old label or submit an action', async t => {
  const date = new Date(2026, 11, 15, 7, 20)
  const status = sampleCatStatus({ available: true, routineDate: date })
  const reminder = sampleRoutineReminder(createRoutineReminderState(), date, true)
  const mounted = component(status, reminder)
  t.after(() => mounted.app.unmount())
  const regionText = () => mounted.all(mounted.all().find(value => value.props.role === 'status')).map(value => value.text).join(' ')
  const captured = mounted.all().find(value => value.type === 'button').props.onClick
  for (const [snapshot, model] of [
    [sampleCatStatus({ available: false, routineDate: date }), reminder],
    [sampleCatStatus({ available: true }), reminder],
    [sampleCatStatus({ available: true, routineDate: new Date(2026, 11, 15, 7, 19) }), reminder],
    [sampleCatStatus({ available: true, routineDate: new Date(2026, 11, 16, 7, 20) }), reminder],
    [status, sampleRoutineReminder(reminder, date, false)],
    [status, { ...reminder, slot: { ...reminder.slot, label: 'private-value' } }],
  ]) {
    await mounted.update(snapshot, model)
    assert.match(regionText(), /等待有效场景帧/)
    assert.doesNotMatch(regionText(), /晨间玩耍|private-value/)
    for (const button of mounted.all(mounted.all().find(value => value.props['aria-label'] === '作息时段提醒')).filter(value => value.type === 'button')) {
      assert.ok(button.props.disabled)
      button.props.onClick(new Click())
    }
    captured(new Click())
  }
  assert.deepEqual(mounted.events, [])
  await mounted.update(status, reminder)
  assert.match(regionText(), /晨间玩耍/)
})

test('preset share filters match current or other saved tuples and retire transfers on changes', async t => {
  const date = new Date(2026, 11, 15, 14, 5)
  const snapshot = sampleCatStatus({ available: true, routineDate: date })
  const mounted = component(snapshot, undefined, retainedReminders([new Date(2026, 11, 15, 7, 20)]))
  t.after(() => mounted.app.unmount())
  const find = key => mounted.all().find(node => key in node.props)
  const history = () => mounted.all().filter(node => node.props['data-routine-reminder-history'] !== undefined)
  const click = async node => { node.props.onClick(new Click()); await vue.nextTick() }
  const shareCount = () => mounted.all().find(node => node.props['data-preset-share-count'] !== undefined).text
  const save = async advance => {
    if (advance !== 'all') await click(mounted.all(history()[0]).find(node => node.type === 'button' && node.text === (advance === 0 ? '准点' : `提前 ${advance} 分钟`)))
    await click(find('data-history-preset-save'))
  }
  await save('all')
  await mounted.all(history()[0]).find(node => node.type === 'button' && node.props['data-history-activity'] === 'play').props.onClick(new Click()); await vue.nextTick()
  await save(0)
  await save(10)
  const filters = () => mounted.all().filter(node => node.props['data-preset-share-filter'] !== undefined)
  const shared = () => mounted.all().filter(node => node.props['data-history-preset-share'] !== undefined)
  assert.deepEqual(shared().map(node => node.text), ['预览分享 全部 · 全部活动', '预览分享 准点 · 玩耍', '预览分享 提前 10 分钟 · 玩耍'])
  await click(filters().find(node => node.props['data-preset-share-filter'] === 'current'))
  assert.deepEqual(shared().map(node => node.text), ['预览分享 提前 10 分钟 · 玩耍'])
  assert.equal(filters().find(node => node.props['data-preset-share-filter'] === 'current').props['aria-pressed'], true)
  await click(find('data-history-preset-share'))
  assert.ok(find('data-preset-share-proposal'))
  const staleProposal = find('data-preset-share-confirm').props.onClick
  await click(find('data-preset-share-confirm'))
  assert.ok(find('data-preset-share-code'))
  await click(find('data-history-preset-share'))
  const confirmBeforeFilterChange = find('data-preset-share-confirm').props.onClick
  const staleFilter = filters().find(node => node.props['data-preset-share-filter'] === 'other').props.onClick
  await click(filters().find(node => node.props['data-preset-share-filter'] === 'other'))
  assert.deepEqual(shared().map(node => node.text), ['预览分享 全部 · 全部活动', '预览分享 准点 · 玩耍'])
  confirmBeforeFilterChange(new Click())
  assert.equal(find('data-preset-share-proposal'), undefined, 'the filter switch retires a captured share-confirm callback')
  assert.equal(find('data-preset-share-code'), undefined, 'switching sharing filters revokes the previous code')
  assert.equal(find('data-preset-import-code').props.value, '', 'filter changes clear pasted import content')
  staleProposal?.(new Click()); staleFilter(new Click()); await vue.nextTick()
  assert.equal(find('data-preset-share-proposal'), undefined, 'old callbacks cannot replace a newer filter')
  assert.equal(find('data-preset-share-count').text, '待分享预设 2 / 3 组；本次留存生成记录 0 / 1 次（去重匹配组合 0）。')
  await click(mounted.all(history()[0]).find(node => node.type === 'button' && node.props['data-history-activity'] === 'sleep'))
  await click(filters().find(node => node.props['data-preset-share-filter'] === 'current'))
  assert.equal(shared().length, 0, 'empty current filter has no matching saved tuples')
  assert.match(mounted.text(), /当前分享筛选没有预设/)
  await click(mounted.all(history()[0]).find(node => node.type === 'button' && node.props['data-history-activity'] === 'play'))
  assert.equal(shared().length, 3, 'changing the active reminder filter clears the narrower share filter')
  assert.equal(filters().find(node => node.props['data-preset-share-filter'] === 'all').props['aria-pressed'], true)
  assert.equal(find('data-preset-share-count').text, '待分享预设 3 / 3 组；本次留存生成记录 1 / 1 次（去重匹配组合 1）。')

  await click(filters().find(node => node.props['data-preset-share-filter'] === 'other'))
  await click(mounted.all().find(node => node.props['data-preset-share-advance'] === 0))
  await click(mounted.all().find(node => node.props['data-preset-share-activity'] === 'play'))
  assert.equal(find('data-preset-share-count').text, '待分享预设 1 / 3 组；本次留存生成记录 0 / 1 次（去重匹配组合 0）。')
  assert.deepEqual(shared().map(node => node.text), ['预览分享 准点 · 玩耍'])
  await click(shared()[0]); await click(find('data-preset-share-confirm'))
  assert.equal(find('data-preset-share-count').text, '待分享预设 1 / 3 组；本次留存生成记录 1 / 2 次（去重匹配组合 1）。')
  await click(mounted.all().find(node => node.props['data-preset-share-advance'] === 10))
  assert.equal(find('data-preset-share-count').text, '待分享预设 0 / 3 组；本次留存生成记录 0 / 2 次（去重匹配组合 0）。')
  await click(filters().find(node => node.props['data-preset-share-filter'] === 'all'))
  assert.equal(find('data-preset-share-count').text, '待分享预设 1 / 3 组；本次留存生成记录 1 / 2 次（去重匹配组合 1）。', 'all includes the already-generated current advance/activity tuple')
  await click(mounted.all().find(node => node.props['data-preset-share-activity'] === 'sleep'))
  assert.equal(find('data-preset-share-count').text, '待分享预设 0 / 3 组；本次留存生成记录 0 / 2 次（去重匹配组合 0）。')
  assert.equal(shared().length, 0, 'current/advance/activity dimensions intersect for saved and generated-code statistics')
  assert.deepEqual(mounted.events, [])
})

test('statistics JSON is an explicit aggregate-only download and does not record itself', async t => {
  const date = new Date(2026, 11, 15, 14, 5)
  const mounted = component(sampleCatStatus({ available: true, routineDate: date }), undefined,
    retainedReminders([new Date(2026, 11, 15, 7, 20)]))
  t.after(() => mounted.app.unmount())
  const find = key => mounted.all().find(node => key in node.props)
  const panel = () => mounted.all().find(node => node.props['data-routine-export-activity'] !== undefined)
  const historyExport = () => mounted.all().find(node => node.props['data-routine-history-export'] !== undefined)
  const reportExport = () => mounted.all().find(node => node.props['data-routine-report-export'] !== undefined)
  const click = async node => { node.props.onClick(new Click()); await vue.nextTick() }
  await click(historyExport())
  await click(reportExport())
  assert.equal(panel().props['data-routine-export-activity'] !== undefined, true)
  assert.equal(mounted.downloads.length, 4)
  const entriesBefore = mounted.all().filter(node => 'data-export-kind' in node.props).length
  const exportButton = () => find('data-export-activity-json')
  assert.equal(exportButton().text, '导出当前筛选统计 JSON')
  const untrusted = exportButton().props.onClick
  untrusted(new Click(false)); untrusted(new Click(true, 'keydown')); await vue.nextTick()
  assert.equal(mounted.downloads.length, 4)
  await click(find('data-export-activity-filter') && mounted.all().find(node => node.props['data-export-activity-filter'] === 'history'))
  await click(mounted.all().find(node => node.props['data-export-count-filter'] === 'one'))
  await click(mounted.all().find(node => node.props['data-export-reminder-band'] === 'two-three'))
  assert.equal(exportButton().props.disabled, true, 'count and band filters intersect instead of overriding each other')
  await click(mounted.all().find(node => node.props['data-export-reminder-band'] === 'one'))
  assert.equal(exportButton().props.disabled, false)
  const previousEntries = mounted.all().filter(node => 'data-export-kind' in node.props).length
  await click(exportButton())
  assert.equal(mounted.downloads.length, 6)
  const blob = mounted.downloads.at(-2)
  assert.ok(blob instanceof Blob)
  assert.equal(blob.type, 'application/json;charset=utf-8')
  const payload = JSON.parse(await blob.text())
  assert.deepEqual(payload, { version: 1, kind: 'download-dispatch-statistics', filter: { type: 'history', count: 'one', band: 'one', recency: 'all' },
    retainedDispatches: 2, matchedDispatches: 1, historyDispatches: 1, weeklyDispatches: 0,
    reminderCount: 1, retainedReminderCount: 2 })
  assert.equal(mounted.downloads.at(-1).download, 'maimai-download-statistics-v1.json')
  assert.deepEqual(Object.keys(payload).sort(), ['filter', 'historyDispatches', 'kind', 'matchedDispatches', 'reminderCount', 'retainedDispatches', 'retainedReminderCount', 'version', 'weeklyDispatches'].sort())
  assert.deepEqual(Object.keys(payload.filter).sort(), ['band', 'count', 'recency', 'type'])
  assert.equal(payload.filter.band, 'one')
  assert.match(mounted.text(), /统计文件自身不计入提醒 CSV 发起记录/)
  const firstStatisticsUrl = mounted.downloads.at(-1).href
  const staleBandPayload = exportButton().props.onClick
  const beforeBandRevocation = mounted.revoked.length
  await click(mounted.all().find(node => node.props['data-export-reminder-band'] === 'two-three'))
  assert.ok(mounted.revoked.length > beforeBandRevocation, 'band changes revoke the current filtered download')
  assert.doesNotMatch(mounted.text(), /已发起筛选统计 JSON 下载/)
  staleBandPayload(new Click()); await vue.nextTick()
  assert.equal(mounted.downloads.length, 6, 'a stale statistics action cannot reuse the prior reminder band')
  await click(mounted.all().find(node => node.props['data-export-reminder-band'] === 'one'))
  assert.doesNotMatch(JSON.stringify(payload), /date|time|label|content|blob:|csv|午间|晨间/)
  assert.equal(mounted.all().filter(node => 'data-export-kind' in node.props).length, previousEntries, 'statistics export is not recorded as a CSV dispatch')
  assert.doesNotMatch(mounted.text(), /统计文件自身不计入提醒 CSV 发起记录/, 'filter changes clear the prior download feedback')
  staleBandPayload(new Click()); await vue.nextTick()
  assert.equal(mounted.downloads.length, 6, 'returning to the original band never revives an earlier control')
  assert.ok(mounted.revoked.slice(beforeBandRevocation).includes(firstStatisticsUrl))
  await click(exportButton())
  assert.equal(mounted.downloads.length, 8, 'the new filter generation requires a fresh explicit download')
  const repeatAction = exportButton().props.onClick
  const repeatStatisticsUrl = mounted.downloads.at(-1).href
  const beforeRepeatRevocation = mounted.revoked.length
  repeatAction(new Click()); await vue.nextTick()
  assert.equal(mounted.downloads.length, 10, 'the same current download control may be explicitly activated again')
  assert.ok(mounted.revoked.slice(beforeRepeatRevocation).includes(repeatStatisticsUrl), 'a repeated export replaces its prior statistics object URL')
  const latestStatisticsUrl = mounted.downloads.at(-1).href
  const beforeFilterRevocations = mounted.revoked.length
  const staleOnFilterChange = exportButton().props.onClick
  mounted.all().find(node => node.props['data-export-recency-filter'] === 'latest-three').props.onClick(new Click()); await vue.nextTick()
  assert.ok(mounted.revoked.slice(beforeFilterRevocations).includes(latestStatisticsUrl), 'recency changes revoke the previous statistics URL')
  assert.doesNotMatch(mounted.text(), /已发起筛选统计 JSON 下载/)
  staleOnFilterChange(new Click()); await vue.nextTick()
  assert.equal(mounted.downloads.length, 10, 'stale export callbacks cannot reuse the previous filter snapshot')
  await click(exportButton())
  assert.equal(mounted.downloads.length, 12, 'a changed recency requires a new explicit statistics download')
  const recentPayload = JSON.parse(await mounted.downloads.at(-2).text())
  assert.equal(recentPayload.filter.recency, 'latest-three')
  const currentStatisticsUrl = mounted.downloads.at(-1).href
  const beforeCountReset = mounted.revoked.length
  await click(mounted.all().find(node => node.props['data-export-count-filter'] === 'all'))
  assert.ok(mounted.revoked.slice(beforeCountReset).includes(currentStatisticsUrl), 'count filter changes revoke the current filtered download')
  assert.doesNotMatch(mounted.text(), /已发起筛选统计 JSON 下载/)
  staleOnFilterChange(new Click()); await vue.nextTick()
  assert.equal(mounted.downloads.length, 12)
  assert.equal(mounted.all().filter(node => 'data-export-kind' in node.props).length, previousEntries)
  await mounted.update(sampleCatStatus({ available: true, routineDate: new Date(2026, 11, 16, 14, 5) }))
  assert.ok(mounted.revoked.includes(latestStatisticsUrl))
})

test('statistics trend reports bounded aggregate changes and clears at visit end', async t => {
  const date = new Date(2026, 11, 15, 14, 5)
  const mounted = component(sampleCatStatus({ available: true, routineDate: date }), undefined,
    retainedReminders([new Date(2026, 11, 15, 7, 20)]))
  t.after(() => mounted.app.unmount())
  const find = key => mounted.all().find(node => key in node.props)
  const click = async node => { node.props.onClick(new Click()); await vue.nextTick() }
  const trend = () => find('data-export-activity-trend').text
  assert.match(trend(), /提醒历史 0 → 0/)
  await click(find('data-routine-history-export'))
  assert.match(trend(), /提醒历史 0 → 1/)
  await click(find('data-routine-report-export'))
  assert.match(trend(), /作息周报 0 → 1/)
  assert.match(trend(), /提醒条数 0 → 2/)
  await click(find('data-routine-export-activity-clear'))
  assert.match(trend(), /提醒历史 0 → 0/)
  assert.match(trend(), /作息周报 0 → 0/)
  assert.match(trend(), /提醒条数 0 → 0/)
  await click(find('data-routine-history-export'))
  mounted.document.hidden = true
  mounted.documentListeners.get('visibilitychange')()
  mounted.document.hidden = false
  await vue.nextTick()
  assert.equal(find('data-export-activity-trend').text.includes('提醒历史 0 → 0'), true)
})

test('statistics export failures revoke their URL and never append activity metadata', async t => {
  const date = new Date(2026, 11, 15, 14, 5)
  const mounted = component(sampleCatStatus({ available: true, routineDate: date }), undefined,
    retainedReminders([new Date(2026, 11, 15, 7, 20)]))
  t.after(() => mounted.app.unmount())
  const find = key => mounted.all().find(node => key in node.props)
  const click = async node => { node.props.onClick(new Click()); await vue.nextTick() }
  await click(find('data-routine-history-export'))
  mounted.controls.failCreate = true
  await click(find('data-export-activity-json'))
  assert.match(mounted.text(), /未能导出筛选统计/)
  assert.equal(mounted.all().filter(node => 'data-export-kind' in node.props).length, 1)
  mounted.controls.failCreate = false
  mounted.controls.failClick = true
  await click(find('data-export-activity-json'))
  assert.match(mounted.text(), /未能导出筛选统计/)
  assert.deepEqual(mounted.revoked, ['blob:weekly-3'])
  assert.equal(mounted.all().filter(node => 'data-export-kind' in node.props).length, 1)
})

test('component renders a read-only text panel and never renders caller strings as markup', () => {
  const secret = 'private caller text'
  const snapshot = sampleCatStatus({ available: true, routineDate: new Date(Number.NaN), behavior: 'idle', mood: 'calm', seasonalTitle: secret, care: [secret] })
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
  const buttons = mounted.all().filter(value => value.type === 'button')
  assert.equal(buttons.length, 0, buttons.map(value => `${value.text} ${JSON.stringify(value.props)}`).join('\n'))
  assert.equal(mounted.all().filter(value => value.type === 'input' || value.type === 'textarea').length, 0)
  assert.doesNotMatch(componentSource, /v-html|fetch\s*\(|localStorage|sessionStorage|setTimeout|setInterval|requestAnimationFrame|<progress\b/)
  mounted.app.unmount()
})
