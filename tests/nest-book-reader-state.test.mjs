import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const { descriptor } = parse(readFileSync(new URL('../src/components/NestBookReader.vue', import.meta.url), 'utf8'))
const compiled = ts.transpileModule(compileScript(descriptor, { id: 'reading-state' }).content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
function reader(continuous, reduced = true, overrides = {}) {
  const module = { exports: {} }
  const events = []
  const timers = []
  const cancelledTimers = new Set()
  const mounted = []
  const observers = []
  const frames = new Map()
  let frameId = 0
  const browser = { innerWidth: 375, innerHeight: 812, matchMedia: () => ({ matches: reduced }), addEventListener() {}, removeEventListener() {} }
  class ReaderObserver {
    disconnected = false
    elements = new Set()
    constructor(callback) { this.callback = callback; observers.push(this) }
    observe(element) { this.elements.add(element) }
    unobserve(element) { this.elements.delete(element) }
    resize(element) { if (this.elements.has(element)) this.callback() }
    disconnect() { this.disconnected = true; this.elements.clear() }
  }
  class MeasureElement {
    children = []
    textContent = ''
    style = {}
    className = ''
    getAttributeNames() { return [] }
    append(element) { this.children.push(element) }
    replaceChildren() { this.children = [] }
    get lastElementChild() { return this.children.at(-1) }
    get scrollHeight() { return Array.from(this.textContent).length + this.children.reduce((height, child) => height + child.scrollHeight, 0) }
  }
  vm.runInNewContext(compiled, {
    module, exports: module.exports,
    require: () => ({ ...vue, onMounted(callback) { mounted.push(callback) }, onBeforeUnmount() {} }),
    window: browser, document: { createElement: () => new MeasureElement(), fonts: { ready: Promise.resolve() } }, getComputedStyle: () => ({ paddingTop: '0' }), ResizeObserver: ReaderObserver,
    cancelAnimationFrame: (id) => frames.delete(id), requestAnimationFrame: (callback) => { frames.set(++frameId, callback); return frameId },
    setTimeout: (callback) => { const id = timers.length + 1; timers.push(() => { if (!cancelledTimers.has(id)) callback() }); return id }, clearTimeout: (id) => cancelledTimers.add(id), console,
  })
  const props = vue.reactive({ entry: { title: 'Chapter', content: 'Body', entry_date: '', photos: [] }, initialPage: 0, busy: false, suspended: false, continuous, hasPreviousEntry: true, hasNextEntry: true, ...overrides })
  const state = module.exports.default.setup(props, { expose() {}, emit: (...values) => events.push(values) })
  state.pages.value = [{ content: 'First', contentOffset: 0, titleOffset: 0, captionOffset: 0 }, { content: 'Second', contentOffset: 5, titleOffset: 0, captionOffset: 0 }]
  state.reader.value = { clientWidth: 350, clientHeight: 500 }
  state.pageArea.value = { clientWidth: 300, clientHeight: 100 }
  state.probe.value = new MeasureElement()
  async function flushFrames() {
    const pending = [...frames.values()]
    frames.clear()
    for (const callback of pending) callback()
    await vue.nextTick()
  }
  return { state, events, timers, browser, props, mounted, observers, flushFrames }
}
test('a continuous reading volume turns across chapter boundaries in both directions', () => {
  const { state, events } = reader(true)
  state.turn(-1)
  assert.deepEqual(events, [['previousEntry']])
  state.pageIndex.value = 1
  state.turn(1)
  assert.deepEqual(events.at(-1), ['nextEntry'])
})
test('private journal page arrows retain their existing entry boundary behavior', () => {
  const { state, events } = reader(false)
  state.turn(-1)
  state.pageIndex.value = 1
  state.turn(1)
  assert.deepEqual(events, [])
})
test('turning within a chapter reports the new bookmark without changing entries', () => {
  const { state, events } = reader(true)
  state.turn(1)
  assert.equal(state.pageIndex.value, 1)
  assert.deepEqual(events, [['position', 1, 5]])
})

test('saved Unicode anchors survive repeated single/spread reflows without drifting backwards', async () => {
  const content = '甲😀乙\n'.repeat(200)
  const { state, events, browser } = reader(true, true, { initialOffset: 237, initialPage: 0, entry: { title: '章', content, photos: [], entry_date: '' } })
  for (const [width, height] of [[375, 100], [1200, 160], [375, 70], [1200, 90], [375, 100]]) {
    browser.innerWidth = width
    state.reader.value.clientWidth = width - 30
    state.pageArea.value.clientHeight = height
    await state.paginate()
    assert.equal(events.at(-1)[2], 237)
    assert.equal(state.pages.value.map((page) => page.content).join(''), content, 'Pagination must retain every Unicode character')
    const visible = state.visiblePages.value.filter(Boolean)
    const first = visible[0]
    const last = visible.at(-1)
    assert.ok(first.contentOffset <= 237 && last.contentOffset + Array.from(last.content).length > 237, 'The saved character must still be on a visible leaf')
  }
  state.turn(1)
  assert.equal(events.at(-1)[2], state.pages.value[state.pageIndex.value].contentOffset, 'An explicit page turn advances the saved anchor')
})

test('legacy page bookmarks migrate to their measured content position and previous chapters open at the end', async () => {
  const entry = { title: '章', content: '文字'.repeat(500), photos: [], entry_date: '' }
  const legacy = reader(true, true, { initialPage: 4, entry })
  await legacy.state.paginate()
  assert.equal(legacy.state.pageIndex.value, 4)
  assert.equal(legacy.events.at(-1)[2], legacy.state.pages.value[4].contentOffset)
  const previous = reader(true, true, { initialOffset: 0, initialPage: 0, startAtEnd: true, entry })
  await previous.state.paginate()
  assert.equal(previous.state.pageIndex.value, previous.state.pages.value.length - 1)
  assert.ok(previous.events.at(-1)[2] > 0)
})

test('typography changes remeasure while preserving the anchor and recover from a temporarily undersized leaf', async () => {
  const { state, props, events } = reader(true, true, { initialOffset: 237, entry: { title: '章', content: '文'.repeat(1000), photos: [], entry_date: '' } })
  await state.paginate()
  props.preferences = { fontSize: 'large', lineHeight: 'relaxed', paper: 'dim' }
  await vue.nextTick()
  assert.equal(state.readingStyle.value['--reader-font-size'], '18px')
  assert.ok(Number(state.readingStyle.value['--reader-line-height']) > 2)
  state.pageArea.value.clientHeight = 20
  await state.paginate()
  assert.equal(state.layoutError.value, true)
  state.pageArea.value.clientHeight = 75
  await state.paginate()
  assert.equal(state.layoutError.value, false)
  assert.equal(events.at(-1)[2], 237)
})

for (const [field, className, entry] of [
  ['title', 'reader-title', { title: 'T', content: '', photos: [] }],
  ['content', 'reading-content', { title: '', content: 'B', photos: [] }],
  ['caption', 'reader-caption reader-caption-continuation', { title: '', content: '', photos: [{ id: 'photo', dataUrl: '[image omitted]', caption: 'C' }] }],
]) {
  test(`a measured ${field} glyph that cannot fit reports insufficient space and recovers after resizing`, async () => {
    const { state } = reader(false, true, { entry: { ...entry, entry_date: '' } })
    const probe = state.probe.value
    const measureHeight = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(probe), 'scrollHeight').get
    Object.defineProperty(probe, 'scrollHeight', {
      get() { return this.children.some(child => child.className === className) ? 200 : measureHeight.call(this) },
    })
    await state.paginate()
    assert.equal(state.layoutError.value, true, 'A measured overflow must not become a clipped paper page')
    assert.equal(state.pages.value.length, 0)
    assert.equal(probe.children.length, 0, 'The failed measurement must be cleared')

    state.pageArea.value.clientHeight = 250
    await state.paginate()
    assert.equal(state.layoutError.value, false)
    assert.equal(state.pages.value.map(page => page[field]).join(''), field === 'caption' ? entry.photos[0].caption : entry[field])
  })
}

test('a measured overflow retains the saved anchor until the reader can paginate again', async () => {
  const content = '文'.repeat(500)
  const { state, events } = reader(true, true, { initialOffset: 237, entry: { title: '章', content, photos: [], entry_date: '' } })
  await state.paginate()
  assert.equal(events.at(-1)[2], 237)
  const savedReports = events.length
  const probe = state.probe.value
  const measureHeight = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(probe), 'scrollHeight').get
  Object.defineProperty(probe, 'scrollHeight', {
    get() { return this.children.some(child => child.className === 'reading-content') ? 200 : measureHeight.call(this) },
  })
  await state.paginate()
  assert.equal(state.layoutError.value, true)
  assert.equal(state.pages.value.length, 0)
  assert.equal(events.length, savedReports, 'A failed layout must not overwrite the bookmark')
  state.turn(1)
  assert.equal(events.length, savedReports, 'Page input while layout is unavailable must not overwrite the bookmark')

  state.pageArea.value.clientHeight = 250
  await state.paginate()
  assert.equal(state.layoutError.value, false)
  assert.equal(events.at(-1)[2], 237)
  const visible = state.visiblePages.value.filter(Boolean)
  assert.ok(visible[0].contentOffset <= 237 && visible.at(-1).contentOffset + Array.from(visible.at(-1).content).length > 237)
  assert.equal(state.pages.value.map(page => page.content).join(''), content)
})

test('metadata and a title may occupy separate pages before the body without reporting an overflow', async () => {
  const { state } = reader(false, true, { entry: { title: 'T', content: 'B', photos: [], entry_date: '2026-12-11' } })
  Object.defineProperty(state.probe.value, 'scrollHeight', {
    get() { return this.children.reduce((height, child) => height + ({ 'reader-meta': 80, 'reader-title': 50, 'reading-content': 70 }[child.className] ?? 0), 0) },
  })
  await state.paginate()
  assert.equal(state.layoutError.value, false)
  assert.deepEqual(Array.from(state.pages.value, page => ({ first: page.first, title: page.title, content: page.content })), [
    { first: true, title: '', content: '' },
    { first: false, title: 'T', content: '' },
    { first: false, title: '', content: 'B' },
  ])
})

for (const [kind, entry] of [
  ['text', { title: 'T', content: 'B', photos: [] }],
  ['empty', { title: '', content: '', photos: [] }],
  ['photo-only', { title: '', content: '', photos: [{ id: 'photo', dataUrl: '[image omitted]', caption: '' }] }],
]) {
  test(`the first ${kind} page reports oversized metadata and recovers after resizing`, async () => {
    const authorLabel = 'Long author label'.repeat(10)
    const { state, events } = reader(false, true, { authorLabel, entry: { ...entry, entry_date: '' } })
    await state.paginate()
    assert.equal(state.layoutError.value, true, 'The first page metadata must fit even when the rest of the entry is empty')
    assert.equal(state.pages.value.length, 0)
    assert.equal(state.probe.value.children.length, 0)
    assert.deepEqual(events, [], 'An unavailable first layout must not report a new bookmark')

    state.pageArea.value.clientHeight = 250
    await state.paginate()
    assert.equal(state.layoutError.value, false)
    assert.equal(state.pages.value[0].first, true)
    assert.equal(state.pages.value.map(page => page.title).join(''), entry.title)
    assert.equal(state.pages.value.map(page => page.content).join(''), entry.content)
    assert.equal(state.pages.value.filter(page => page.photoIndex !== undefined).length, entry.photos.length)
    assert.equal(events.at(-1)[0], 'position')
  })
}

test('reflow keeps a private journal at the start of its body after a multi-page title', async () => {
  const { state } = reader(false, true, { initialPage: 2, entry: { title: '题'.repeat(196), content: '文'.repeat(200), photos: [], entry_date: '' } })
  await state.paginate()
  assert.equal(state.visiblePages.value[0].contentOffset, 0)
  assert.ok(state.visiblePages.value[0].content)
  await state.paginate()
  assert.equal(state.pageIndex.value, 2, 'Repeated measurement must not return to a preceding title-only page')
  assert.ok(state.visiblePages.value[0].content)
})
test('a chapter boundary finishes its paper turn before opening the next chapter', () => {
  const { state, events, timers } = reader(true, false)
  state.pageIndex.value = 1
  state.turn(1)
  assert.equal(state.boundaryTurning.value, true)
  assert.ok(state.turningLeaf.value)
  assert.deepEqual(events, [])
  state.turn(1)
  assert.equal(timers.length, 1, 'Repeated input must not schedule several chapter changes')
  timers[0]()
  assert.deepEqual(events, [['nextEntry']])
  assert.equal(state.boundaryTurning.value, false)
})

test('suspended, busy and turning readers block chapter, page, photo and editing actions', () => {
  const { state, props, events } = reader(true, true, { canEdit: true, entry: { title: '', content: '内容', entry_date: '', photos: [{ id: 'photo', dataUrl: 'data:image/png;base64,AA==', caption: '' }] } })
  const actions = () => { state.changeEntry(-1); state.changeEntry(1); state.turn(1); state.openPhoto(0); state.manageEntry('edit'); state.manageEntry('remove') }
  for (const guard of ['suspended', 'busy', 'turningLeaf', 'boundaryTurning']) {
    if (guard in props) props[guard] = true
    else state[guard].value = guard === 'turningLeaf' ? {} : true
    assert.equal(state.interactionBlocked.value, true)
    actions()
    assert.deepEqual(events, [])
    if (guard in props) props[guard] = false
    else state[guard].value = guard === 'turningLeaf' ? null : false
  }
  actions()
  assert.deepEqual(events, [['previousEntry'], ['nextEntry'], ['position', 1, 5], ['photo', 0], ['edit'], ['remove']])
  props.canEdit = false
  props.hasPreviousEntry = false
  props.hasNextEntry = false
  events.length = 0
  state.changeEntry(-1); state.changeEntry(1); state.openPhoto(5); state.manageEntry('edit'); state.manageEntry('remove')
  assert.deepEqual(events, [], 'Unavailable records, photos and edit permission must remain guarded after resuming')
})

test('opening settings cancels a pending chapter turn while leaving layout observation and the saved anchor active', async () => {
  const { state, props, events, timers, mounted, observers, flushFrames } = reader(true, false, { initialOffset: 237, entry: { title: '章', content: '文'.repeat(500), photos: [], entry_date: '' } })
  mounted.forEach((callback) => callback())
  await vue.nextTick()
  await flushFrames()
  const originalOffset = events.at(-1)[2]
  state.pageIndex.value = state.pages.value.length - 1
  state.turn(1)
  assert.equal(state.boundaryTurning.value, true)
  props.suspended = true
  await vue.nextTick()
  assert.equal(state.boundaryTurning.value, false)
  timers.forEach((callback) => callback())
  assert.ok(!events.some(([event]) => event === 'nextEntry'))
  state.pageArea.value.clientHeight = 70
  observers[0].callback()
  await flushFrames()
  assert.equal(observers[0].disconnected, false)
  assert.equal(events.at(-1)[2], originalOffset)
  props.suspended = false
  await vue.nextTick()
  state.changeEntry(1)
  assert.deepEqual(events.at(-1), ['nextEntry'])
})

test('layout observation follows the displayed leaf after keyed pages are replaced', async () => {
  const { state, events, mounted, observers, flushFrames } = reader(true, true, { initialOffset: 237, entry: { title: '章', content: '文'.repeat(500), photos: [], entry_date: '' } })
  mounted.forEach((callback) => callback())
  await vue.nextTick()
  await flushFrames()
  const observer = observers[0]
  const firstLeaf = state.pageArea.value
  assert.ok(observer.elements.has(firstLeaf))
  state.pageArea.value = { clientWidth: 300, clientHeight: 100 }
  await vue.nextTick()
  const displayedLeaf = state.pageArea.value
  assert.equal(observer.elements.has(firstLeaf), false, 'A detached paper page must not stay observed')
  assert.ok(observer.elements.has(displayedLeaf), 'The replacement page must receive subsequent size notifications')
  const before = state.pages.value.length
  displayedLeaf.clientHeight = 60
  observer.resize(displayedLeaf)
  await flushFrames()
  assert.ok(state.pages.value.length > before, 'A leaf-only resize must trigger pagination without a window resize')
  assert.equal(events.at(-1)[2], 237)
  const visible = state.visiblePages.value.filter(Boolean)
  assert.ok(visible[0].contentOffset <= 237 && visible.at(-1).contentOffset + visible.at(-1).content.length > 237)
})
