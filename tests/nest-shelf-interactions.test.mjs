import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as catalogue from '../src/nest/bookshelf-catalog.ts'
import * as library from '../src/lib/nest-reading-library.ts'

const scripts = new Map(['NestShelfPicker', 'NestReadingBook', 'NestJournal'].map(name => {
  const filename = `src/components/${name}.vue`
  const { descriptor, errors } = parse(readFileSync(new URL(`../${filename}`, import.meta.url), 'utf8'), { filename })
  assert.deepEqual(errors, [])
  const template = compileTemplate({ source: descriptor.template.content, filename, id: name, compilerOptions: { expressionPlugins: ['typescript'] } })
  assert.deepEqual(template.errors, [])
  const script = compileScript(descriptor, { id: name }).content
  return [name, ts.transpileModule(script, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText]
}))

function component(t, name, initialProps = {}, options = {}) {
  const module = { exports: {} }
  const events = []
  const writes = []
  const mounted = []
  const props = vue.reactive(initialProps)
  const random = { value: 0 }
  const imports = {
    vue: { ...vue, onMounted(callback) { mounted.push(callback) }, onBeforeUnmount() {}, onUnmounted() {} },
    'vue-router': { onBeforeRouteLeave() {} },
    '@/nest/bookshelf-catalog': catalogue,
    '@/lib/nest-reading-library': library,
    '@/composables/useNestReadingPreferences': { useNestReadingPreferences: () => vue.ref({ fontSize: 'standard', lineHeight: 'comfortable', paper: 'light' }) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref({}) },
    '@/lib/api': {}, '@/lib/nest-journal': {}, '@/lib/nest-journal-index': {},
    '@/utils': { safeStorage: {
      get: key => key.startsWith('tangwz:nest-reading:') ? options.bookmark ?? null : null,
      set: (...args) => { writes.push(args); options.onWrite?.(...args); return options.storageWritable !== false },
      remove() {},
    } },
  }
  vm.runInNewContext(scripts.get(name), {
    module, exports: module.exports,
    Date: options.Date ?? Date,
    require(id) {
      if (id.endsWith('.vue')) return {}
      assert.ok(id in imports, `Unexpected dependency: ${id}`)
      return imports[id]
    },
    Math: Object.assign(Object.create(Math), { random: () => random.value }),
    window: { innerHeight: 812 }, document: {},
    setTimeout: () => 1, clearTimeout() {}, console,
  })
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const state = scope.run(() => module.exports.default.setup(props, {
    expose() {}, emit: (...args) => { events.push(args); options.onEmit?.(...args) },
  }))
  return { state, props, events, writes, mounted, random }
}

function escape(overrides = {}) {
  return { key: 'Escape', isComposing: false, keyCode: 27, preventDefault() {}, stopPropagation() {}, ...overrides }
}

test('shelf categories expose all 16 books and the distinct six/six/one/three groups without selecting a book', t => {
  const { state, events } = component(t, 'NestShelfPicker', { selected: 'diary' })
  assert.equal(state.visibleBooks.value.length, 16)
  for (const [kind, count] of [['story', 6], ['poetry', 6], ['essay', 1], ['journal', 3]]) {
    state.filter.value = kind
    assert.equal(state.visibleBooks.value.length, count)
    assert.ok(state.visibleBooks.value.every(book => book.kind === kind))
  }
  state.filter.value = 'all'
  assert.equal(state.visibleBooks.value.length, 16)
  assert.deepEqual(events, [])
})

test('random choice covers the filtered originals while excluding private books and the current book', t => {
  const { state, props, events, random } = component(t, 'NestShelfPicker', { selected: 'star-post' })
  for (const category of ['all', 'story', 'poetry', 'essay']) {
    state.filter.value = category
    const expected = catalogue.SHELF_BOOKS.filter(book => book.kind !== 'journal' && book.id !== props.selected && (category === 'all' || book.kind === category))
    events.length = 0
    for (let index = 0; index < expected.length; index++) {
      random.value = (index + 0.5) / expected.length
      state.chooseRandomBook()
    }
    assert.deepEqual(events.map(([, id]) => id), expected.map(book => book.id))
    assert.ok(events.every(([event]) => event === 'choose'))
  }
  state.filter.value = 'journal'
  events.length = 0
  state.chooseRandomBook()
  assert.deepEqual(events, [], 'Private records cannot be opened randomly')
  state.filter.value = 'all'
  props.selected = 'diary'
  assert.equal(state.randomBooks.value.length, 13, 'A private current book does not remove any original candidate')
  state.filter.value = 'essay'
  props.selected = 'twelve-windows'
  events.length = 0
  assert.equal(state.randomBooks.value.length, 0, 'The sole seasonal book cannot be randomly selected again')
  state.chooseRandomBook()
  assert.deepEqual(events, [])
})

test('busy state blocks manual and random selection, and filtered-out or invalid ids never emit', t => {
  const { state, props, events } = component(t, 'NestShelfPicker', { selected: 'star-post', busy: true })
  state.chooseBook('rain-house')
  state.chooseRandomBook()
  assert.deepEqual(events, [])
  props.busy = false
  state.filter.value = 'poetry'
  state.chooseBook('rain-house')
  state.chooseBook('missing')
  assert.deepEqual(events, [])
  state.chooseBook('summer-tide')
  assert.deepEqual(events, [['choose', 'summer-tide']])
})

test('picker reveal targets the book instead of the selected category and filtering preserves focus', async t => {
  const { state, mounted, events } = component(t, 'NestShelfPicker', { selected: 'words-for-you' })
  const queries = []
  let currentVisible = true
  const container = {
    scrollTop: 0, scrollHeight: 1400, clientHeight: 400,
    getBoundingClientRect: () => ({ top: 50, bottom: 450 }),
    querySelector(selector) {
      queries.push(selector)
      if (selector === '.picker-heading') return { getBoundingClientRect: () => ({ bottom: 130 }) }
      if (selector === '[data-shelf-book][aria-pressed="true"]' && currentVisible) return {
        getBoundingClientRect: () => ({ top: 1050 - container.scrollTop, bottom: 1215 - container.scrollTop }),
      }
      throw new Error(`Unexpected selector: ${selector}`)
    },
  }
  state.picker.value = container
  mounted.forEach(callback => callback())
  assert.equal(container.scrollTop, 906)
  assert.equal(queries.includes('[aria-pressed="true"]'), false)
  currentVisible = false
  container.querySelector = selector => selector === '[data-shelf-book][aria-pressed="true"]' ? null : { getBoundingClientRect: () => ({ bottom: 130 }) }
  state.filter.value = 'story'
  await vue.nextTick()
  assert.equal(container.scrollTop, 0)
  assert.deepEqual(events, [], 'Filtering and positioning do not choose a book or move focus')
})

test('random selection retains the private draft gate and only leaves after a successful local save', t => {
  const timeline = []
  const options = { storageWritable: false, onWrite: () => timeline.push('save'), onEmit: () => timeline.push('choose') }
  const journal = component(t, 'NestJournal', { initialBook: 'diary' }, options)
  journal.state.author.value = 'tangwz'
  journal.state.editing.value = true
  journal.state.form.value.title = '仍在写的书页'
  const picker = component(t, 'NestShelfPicker', { selected: 'diary' }, {
    onEmit: (event, id) => { if (event === 'choose') journal.state.chooseShelfBook(id) },
  })
  picker.state.chooseRandomBook()
  assert.deepEqual(journal.events, [])
  assert.equal(journal.writes.length, 1)
  assert.equal(journal.state.editing.value, true)
  assert.equal(journal.state.form.value.title, '仍在写的书页')
  assert.ok(journal.state.storageWarning.value)
  options.storageWritable = true
  picker.state.chooseRandomBook()
  assert.deepEqual(timeline, ['save', 'save', 'choose'])
  assert.deepEqual(journal.events, [['choose', 'star-post']])
  assert.equal(JSON.parse(journal.writes[1][1]).input.title, '仍在写的书页')
})

test('choosing the current original keeps the chapter and reading position instead of remounting the book', async t => {
  const { state, events, writes } = component(t, 'NestReadingBook', { bookId: 'star-post' })
  let focused = 0
  state.shell.value = { querySelector: selector => selector === '.change-book' ? { focus(options) { assert.equal(options.preventScroll, true); focused++ } } : null }
  state.openChapter(2)
  state.remember(4, 125)
  state.chooserOpen.value = true
  const before = { revision: state.readerRevision.value, bookmark: JSON.stringify(state.bookmark.value) }
  state.chooseShelfBook('star-post')
  await vue.nextTick()
  assert.equal(state.mode.value, 'reading')
  assert.equal(state.chapterIndex.value, 2)
  assert.equal(state.readerRevision.value, before.revision)
  assert.equal(JSON.stringify(state.bookmark.value), before.bookmark)
  assert.equal(state.chooserOpen.value, false)
  assert.equal(focused, 1)
  assert.deepEqual(events, [])
  assert.equal(writes.length, 1)
  state.chooseShelfBook('missing')
  assert.deepEqual(events, [])
  state.chooseShelfBook('rain-house')
  assert.deepEqual(events, [['choose', 'rain-house']])
})

test('original-book Escape closes the chooser and restores its trigger before the next Escape closes the book', async t => {
  const { state, events } = component(t, 'NestReadingBook', { bookId: 'star-post' })
  let focused = 0
  state.shell.value = { querySelector: selector => selector === '.change-book' ? { focus() { focused++ } } : null }
  state.chooserOpen.value = true
  await vue.nextTick()
  state.keydown(escape({ isComposing: true }))
  assert.equal(state.chooserOpen.value, true)
  state.keydown(escape())
  await vue.nextTick()
  assert.equal(state.chooserOpen.value, false)
  assert.equal(focused, 1)
  assert.deepEqual(events, [])
  state.keydown(escape())
  assert.deepEqual(events, [['close']])
})

test('returning to contents keeps the active chapter visible across compact and spacious reflows', async t => {
  const { state } = component(t, 'NestReadingBook', { bookId: 'star-post' })
  state.contentsHeight.value = 230
  await vue.nextTick()
  assert.equal(state.contentsSize.value, 1)
  state.openChapter(2)
  state.showContents()
  assert.equal(state.contentsPage.value, 2)
  assert.equal(state.contents.value[0].id, state.currentChapterId.value)
  for (const height of [600, 230, 350, 230]) {
    state.contentsHeight.value = height
    await vue.nextTick()
    assert.ok(state.contents.value.some(chapter => chapter.id === state.currentChapterId.value))
  }
  state.turnContents(-1)
  const browsedChapter = state.contents.value[0].id
  state.contentsHeight.value = 600
  await vue.nextTick()
  state.contentsHeight.value = 230
  await vue.nextTick()
  assert.equal(state.contents.value[0].id, browsedChapter, 'Explicitly browsed directory position survives reflow too')
  state.turnContents(100)
  assert.equal(state.contentsPage.value, 1)
})

test('a saved chapter is marked and located from the cover while a fresh book starts at the first contents page', async t => {
  const book = library.getReadingBook('star-post')
  const saved = component(t, 'NestReadingBook', { bookId: book.id }, { bookmark: JSON.stringify({ chapter: book.chapters[2].id, page: 2, offset: 55 }) })
  saved.state.showContents()
  saved.state.contentsHeight.value = 230
  await vue.nextTick()
  assert.equal(saved.state.contentsPage.value, 2)
  assert.equal(saved.state.currentChapterId.value, book.chapters[2].id)
  assert.equal(saved.state.readerRevision.value, 0)
  const fresh = component(t, 'NestReadingBook', { bookId: book.id })
  fresh.state.showContents()
  assert.equal(fresh.state.contentsPage.value, 0)
  assert.equal(fresh.state.currentChapterId.value, undefined)
})

test('monthly recommendation opens each local calendar month without discarding a different saved chapter first', async t => {
  let localMonth = 11
  class CalendarDate extends Date {
    constructor(...args) { super(...(args.length ? args : [2026, localMonth, 1, 12])) }
  }
  const { state, writes, events } = component(t, 'NestReadingBook', { bookId: 'twelve-windows' }, {
    Date: CalendarDate,
    bookmark: JSON.stringify({ chapter: 'month-06', page: 3, offset: 120 }),
  })
  assert.equal(state.monthChapter.value.id, 'month-12')
  assert.equal(state.bookmarkedChapter.value.id, 'month-06')
  assert.equal(writes.length, 0, 'Showing the recommendation must not overwrite the last reading position')
  state.resume()
  assert.equal(state.chapterIndex.value, 5)
  assert.equal(state.initialOffset.value, 120)
  for (localMonth = 0; localMonth < 12; localMonth++) {
    state.openMonth()
    assert.equal(state.chapterIndex.value, localMonth)
    assert.equal(state.initialPage.value, 0)
    assert.equal(state.initialOffset.value, undefined)
    assert.equal(state.mode.value, 'reading')
    state.showContents()
    state.contentsHeight.value = 230
    await vue.nextTick()
    assert.equal(state.contents.value[0].id, `month-${String(localMonth + 1).padStart(2, '0')}`)
  }
  assert.deepEqual(events, [])
})
