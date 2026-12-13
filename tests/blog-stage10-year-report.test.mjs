import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const transpile = text => ts.transpileModule(text, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const memoryCode = transpile(source('src/lib/blog-reading-memory.ts'))
const reportCode = transpile(source('src/lib/blog-reading-year-report.ts'))
const componentCode = transpile(compileScript(parse(source('src/components/BlogReadingYearReport.vue')).descriptor, {
  id: 'stage10-year-report', inlineTemplate: true,
}).content)
const memoryId = '@/lib/blog-reading-memory'
const reportId = '@/lib/blog-reading-year-report'
const at = (year, month, day = 1) => new Date(year, month - 1, day).getTime()
const record = (year, month, ratio = .4) => ({ ratio, updatedAt: at(year, month) })
const plain = value => JSON.parse(JSON.stringify(value))
const forbiddenFetch = () => assert.fail('report attempted fetch')

function evaluate(code, imports = {}, globals = {}) {
  const module = { exports: {} }
  vm.runInNewContext(code, { module, exports: module.exports, fetch: forbiddenFetch, ...globals, require(id) {
    assert.ok(Object.hasOwn(imports, id), `Unexpected dependency: ${id}`)
    return imports[id]
  } })
  return module.exports
}

function reportModule(memory) {
  return evaluate(reportCode, { [memoryId]: memory })
}

function snapshotMock(initial = { records: [], sessionOnly: false }) {
  const state = { calls: 0, value: initial }
  const memory = { MAX_READING_RECORDS: 60, readReadingMemorySnapshot() {
    state.calls++
    if (state.value instanceof Error) throw state.value
    return state.value
  } }
  return { state, memory, report: reportModule(memory) }
}

function realMemory({ raw = null, readBlocked = false, writeBlocked = false } = {}) {
  let reads = 0
  let writes = 0
  const window = { localStorage: {
    getItem(key) { reads++; assert.equal(key, 'tangwz:blog-reading-progress'); if (readBlocked) throw new Error('denied'); return raw },
    setItem(key, value) { writes++; assert.equal(key, 'tangwz:blog-reading-progress'); if (writeBlocked) throw new Error('quota'); raw = value },
  } }
  const memory = evaluate(memoryCode, {}, { window })
  assert.equal(typeof memory.readReadingMemorySnapshot, 'function')
  return { memory, report: reportModule(memory), get reads() { return reads }, get writes() { return writes } }
}

// Render the compiled SFC with real Vue updates and event handlers, but no browser or storage globals.
function mount(memory, report, open = false) {
  const component = evaluate(componentCode, { vue, [memoryId]: memory, [reportId]: report }).default
  const host = (type, text = '') => ({ type, text, props: {}, children: [], parent: null })
  const detach = node => { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null }
  const renderer = vue.createRenderer({
    createElement: type => host(type), createText: text => host('#text', text), createComment: text => host('#comment', text),
    insert(node, parent, anchor = null) {
      detach(node)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      if (index < 0) parent.children.push(node); else parent.children.splice(index, 0, node)
      node.parent = parent
    },
    remove: detach,
    setText: (node, value) => { node.text = value },
    setElementText(node, value) { node.text = value; node.children = [] },
    parentNode: node => node.parent,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    patchProp: (node, key, _previous, value) => { node.props[key] = value },
  })
  const nodes = (node, type) => [...(node.type === type ? [node] : []), ...node.children.flatMap(child => nodes(child, type))]
  const text = node => node.text + node.children.map(text).join('')
  const visible = vue.ref(open)
  const root = host('root')
  let closeCount = 0
  let mounted = true
  const app = renderer.createApp({ setup: () => () => vue.h(component, {
    open: visible.value,
    onClose() { closeCount++; visible.value = false },
  }) })
  app.mount(root)
  return {
    get closeCount() { return closeCount },
    text: () => text(root),
    nodes: type => nodes(root, type),
    async setOpen(next) { visible.value = next; await vue.nextTick() },
    stop() { if (mounted) { app.unmount(); mounted = false } },
  }
}

function monthCounts(year) { return year.months.map(item => item.count) }

test('latest updates group by local calendar boundaries with twelve exact bins and newest year first', () => {
  const { report } = snapshotMock()
  const inputs = Object.freeze([
    Object.freeze({ ratio: 1, updatedAt: at(2025, 1) - 1 }),
    Object.freeze(record(2025, 1, 0)), Object.freeze(record(2025, 1)), Object.freeze(record(2025, 12)),
  ])
  const years = plain(report.summarizeReadingYears(inputs))
  assert.deepEqual(years.map(({ year, count }) => [year, count]), [[2025, 3], [2024, 1]])
  assert.deepEqual(monthCounts(years[0]), [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1])
  assert.deepEqual(monthCounts(years[1]), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1])
  assert.deepEqual(years[0].months.map(item => item.month), Array.from({ length: 12 }, (_, i) => i + 1))
  assert.deepEqual(Object.keys(years[0]).sort(), ['count', 'months', 'year'])
})

test('summary rejects invalid records, follows the memory timestamp tolerance and remains bounded', () => {
  const { report } = snapshotMock()
  const now = at(2025, 6)
  const rows = [null, { ratio: '1', updatedAt: now }, { ratio: Infinity, updatedAt: now }, { ratio: -.1, updatedAt: now },
    { ratio: 1.1, updatedAt: now }, { ratio: .4, updatedAt: -1 }, { ratio: .4, updatedAt: '1' },
    { ratio: .4, updatedAt: NaN }, { ratio: .4, updatedAt: 1.5 }, { ratio: .4, updatedAt: now + 60_001 }]
  assert.deepEqual(plain(report.summarizeReadingYears(rows, now)), [])
  assert.deepEqual(plain(report.summarizeReadingYears([{ ratio: 0, updatedAt: now + 60_000 }], now)).map(item => item.count), [1])
  assert.deepEqual(plain(report.summarizeReadingYears([{ ratio: .4, updatedAt: 8_640_000_000_000_001 }], Number.MAX_SAFE_INTEGER)), [])
  assert.equal(report.summarizeReadingYears(Array(75).fill({ ratio: .4, updatedAt: now }), now)[0].count, 60)
})

test('real memory snapshot uses existing bounds, hides slugs and does not write or double-count replaced progress', () => {
  const raw = JSON.stringify([
    ['private-replaced', record(2023, 12)], ['private-replaced', record(2024, 1)],
    ['private-other', record(2024, 3)], ['bad-ratio', record(2023, 1, 2)], ['bad-time', { ratio: .2, updatedAt: -1 }],
  ])
  const h = realMemory({ raw })
  assert.equal(h.reads, 0)
  const result = h.report.readBlogReadingYearReport()
  assert.equal(h.reads, 1)
  assert.equal(h.writes, 0)
  assert.equal(result.recordCount, 2)
  assert.equal(result.years.length, 1)
  assert.equal(result.years[0].year, 2024)
  assert.deepEqual(plain(monthCounts(result.years[0])), [1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0])
  assert.equal(result.sessionOnly, false)
  const snapshot = h.memory.readReadingMemorySnapshot()
  assert.doesNotMatch(JSON.stringify(snapshot), /private-/)
  snapshot.records[0].updatedAt = 0
  assert.equal(h.report.readBlogReadingYearReport().years[0].year, 2024)
  const capped = realMemory({ raw: JSON.stringify(Array.from({ length: 70 }, (_, i) => [`article-${i}`, { ratio: .4, updatedAt: at(2024, 2) + i }])) })
  assert.equal(capped.report.readBlogReadingYearReport().recordCount, 60)
  assert.equal(capped.writes, 0)
})

test('real missing, malformed, oversized and blocked storage show empty/session-only without report writes', () => {
  for (const [options, sessionOnly] of [[{}, false], [{ raw: '{' }, true], [{ raw: '{}' }, true],
    [{ raw: 'x'.repeat(20_001) }, true], [{ readBlocked: true }, true]]) {
    const h = realMemory(options)
    const component = mount(h.memory, h.report, true)
    try {
      assert.match(component.text(), /暂无可统计的本机进度记录/)
      assert.equal(/仅显示本次会话/.test(component.text()), sessionOnly)
      assert.equal(component.nodes('table').length, 0)
      assert.equal(h.reads, 1)
      assert.equal(h.writes, 0)
    } finally { component.stop() }
  }
  for (const options of [{ readBlocked: true }, { writeBlocked: true }]) {
    const h = realMemory(options)
    assert.equal(h.memory.writeReadingMemory('existing-article', .7), true)
    const writesBeforeReport = h.writes
    const component = mount(h.memory, h.report, true)
    try {
      assert.match(component.text(), /仅显示本次会话/)
      assert.match(component.nodes('caption')[0].text, /全部年份共 1 条/)
      assert.equal(h.writes, writesBeforeReport)
    } finally { component.stop() }
  }
})

test('compiled report reads on open only, gives a scoped native table and changes years without rereading', async () => {
  const { memory, report, state } = snapshotMock({ records: [record(2024, 12), record(2025, 1), record(2025, 2)], sessionOnly: false })
  const component = mount(memory, report)
  try {
    assert.equal(state.calls, 0)
    assert.equal(component.nodes('section').length, 0)
    await component.setOpen(true)
    assert.equal(state.calls, 1)
    const [section] = component.nodes('section'), [heading] = component.nodes('h2')
    const [scope] = component.nodes('p'), [select] = component.nodes('select')
    assert.equal(section.props['aria-labelledby'], heading.props.id)
    assert.equal(section.props['aria-describedby'], scope.props.id)
    assert.equal(select.props['aria-describedby'], scope.props.id)
    assert.ok(component.nodes('label')[0].children.includes(select))
    assert.match(component.text(), /不发送网络请求，也不新增记录/)
    assert.match(component.text(), /不是全年阅读历史/)
    assert.match(component.text(), /进度位置不能说明读完/)
    assert.equal(component.nodes('caption')[0].text.includes('2025 年：当前保留 2 条'), true)
    assert.equal(component.nodes('th').filter(node => node.props.scope === 'col').length, 2)
    assert.equal(component.nodes('th').filter(node => node.props.scope === 'row').length, 12)
    assert.deepEqual(component.nodes('td').map(node => node.text), ['1', '1', ...Array(10).fill('0')])
    assert.deepEqual(component.nodes('option').map(node => node.props.value), [2025, 2024])
    select.props.onChange({ target: { value: '2024' } })
    await vue.nextTick()
    assert.match(component.nodes('caption')[0].text, /2024 年：当前保留 1 条/)
    assert.deepEqual(component.nodes('td').map(node => node.text), [...Array(11).fill('0'), '1'])
    select.props.onChange({ target: { value: '1900' } })
    await vue.nextTick()
    assert.equal(component.nodes('select')[0].props.value, 2024)
    assert.equal(state.calls, 1)
    const [button] = component.nodes('button')
    button.props.onClick()
    await vue.nextTick()
    assert.equal(component.closeCount, 1)
    assert.equal(component.nodes('section').length, 0)
    state.value = { records: [record(2026, 5)], sessionOnly: false }
    await component.setOpen(true)
    assert.equal(state.calls, 2)
    assert.match(component.nodes('caption')[0].text, /2026 年：当前保留 1 条/)
    await component.setOpen(false)
    assert.equal(component.nodes('section').length, 0)
    await component.setOpen(true)
    component.stop()
    await component.setOpen(false)
    await component.setOpen(true)
    assert.equal(state.calls, 3)
    assert.equal(component.nodes('section').length, 0)
  } finally { component.stop() }
})

test('unexpected snapshot failure has an honest empty state and can recover on reopen', async () => {
  const { memory, report, state } = snapshotMock(new Error('unavailable'))
  const component = mount(memory, report, true)
  try {
    assert.match(component.text(), /暂时无法读取本机进度/)
    assert.equal(component.nodes('table').length, 0)
    assert.equal(component.nodes('select').length, 0)
    await component.setOpen(false)
    state.value = { records: [record(2025, 6)], sessionOnly: true }
    await component.setOpen(true)
    assert.match(component.text(), /仅显示本次会话/)
    assert.match(component.nodes('caption')[0].text, /2025 年：当前保留 1 条/)
    assert.equal(state.calls, 2)
  } finally { component.stop() }
})
