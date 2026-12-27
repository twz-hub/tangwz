import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as authStorage from '../src/lib/couple-auth-storage.ts'
import { registerCoupleAuthCases } from './helpers/couple-auth-cases.mjs'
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
    '@/lib/couple-auth-storage': authStorage,
    '@/composables/useNestReadingPreferences': { useNestReadingPreferences: () => vue.ref({ fontSize: 'standard', lineHeight: 'comfortable', paper: 'light' }) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref({}) },
    '@/lib/api': options.api ?? {}, '@/lib/nest-journal': options.journal ?? {}, '@/lib/nest-journal-index': {},
    '@/utils': { HttpError: options.HttpError ?? class extends Error {}, safeStorage: {
      get: key => key.startsWith('tangwz:nest-reading:') ? options.bookmark ?? null : options.storage?.get(key) ?? null,
      set: (...args) => { writes.push(args); options.onWrite?.(...args); if (options.storageWritable === false) return false; options.storage?.set(...args); return true },
      remove(key) { options.storage?.delete(key) },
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
    setTimeout: () => 1, clearTimeout() {}, AbortController, console,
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

registerCoupleAuthCases('journal', (context, storage, coupleCheckAuth) =>
  component(context, 'NestJournal', { initialBook: 'diary' }, {
    storage,
    api: { coupleCheckAuth },
    journal: { listJournalEntries: async () => ({ entries: [], hasMore: false }) },
  }).state)

function answerFixture(t, book = 'diary') {
  const creates = []
  class HttpError extends Error { constructor(status) { super(`HTTP ${status}`); this.status = status } }
  const options = {
    storage: new Map(), storageWritable: true, HttpError, writeFails: false,
    api: { coupleCheckAuth: async who => ['lixq', 'tangwz'].includes(who) ? who : null },
    journal: {
      listJournalEntries: async () => ({ entries: [], hasMore: false }),
      createJournalEntry: async (who, input) => {
        creates.push({ who, input })
        if (options.writeFails) throw new HttpError(500)
        return { ...input, id: 9, author: who, version: 1, created_at: 1, updated_at: 1 }
      },
    },
  }
  return { ...component(t, 'NestJournal', { initialBook: book }, options), options, creates }
}

test('question drafts require an unlocked diary; the two identities, each question and the ordinary new page have separate slots', async t => {
  const { state, options, creates } = answerFixture(t)
  state.showQuestions(); assert.equal(state.questionsOpen.value, false)
  const album = answerFixture(t, 'album').state
  await album.login('lixq'); album.isOpen.value = true; album.showQuestions(); assert.equal(album.questionsOpen.value, false)
  await state.login('tangwz'); state.isOpen.value = true
  state.newPage(); state.form.value.title = '普通日记'; state.form.value.content = '还没写完'
  state.showQuestions()
  const newKey = 'tangwz:nest-journal-draft:tangwz:diary:new', ordinary = options.storage.get(newKey)
  assert.equal(JSON.parse(ordinary).input.title, '普通日记')
  state.openQuestion('next-trip'); state.form.value.content = '春天一起去散步'; state.showQuestions()
  state.openQuestion('small-joy'); state.form.value.content = '一杯茶'; state.lock()
  assert.equal(state.questionsOpen.value, false); assert.equal(state.answerCard.value, null); assert.equal(state.form.value.content, '')
  await state.login('lixq'); state.isOpen.value = true; state.showQuestions()
  assert.equal(state.savedAnswers.value.length, 0)
  state.openQuestion('next-trip'); assert.equal(state.form.value.content, '')
  state.form.value.content = '我想坐火车'; state.lock()
  await state.login('tangwz'); state.isOpen.value = true; state.showQuestions()
  assert.deepEqual(Array.from(state.savedAnswers.value), ['next-trip', 'small-joy'])
  state.openQuestion('next-trip'); assert.equal(state.form.value.content, '春天一起去散步')
  state.newPage(); assert.equal(state.form.value.title, '普通日记'); assert.equal(state.form.value.content, '还没写完')
  assert.equal(options.storage.get(newKey), ordinary); assert.equal(creates.length, 0)
})

test('erasing a saved local answer remains erased after locking; a closed cover cannot submit it', async t => {
  const { state, options, creates } = answerFixture(t)
  await state.login('tangwz'); state.isOpen.value = true; state.showQuestions(); state.openQuestion('thank-you')
  state.form.value.content = '稍后再说'; state.persistDraft()
  state.showCover()
  let intercepted = false
  state.keydown({ key: 's', ctrlKey: true, preventDefault() { intercepted = true } })
  assert.equal(intercepted, false); assert.equal(state.answerConfirm.value, false)
  await state.save(true); assert.equal(creates.length, 0)
  state.isOpen.value = true; state.form.value.content = ''; state.lock()
  assert.equal(options.storage.has('tangwz:nest-answer:tangwz:thank-you'), false)
  await state.login('tangwz'); state.isOpen.value = true; state.showQuestions()
  assert.equal(state.savedAnswers.value.includes('thank-you'), false)
  state.openQuestion('thank-you')
  assert.equal(state.form.value.content, '')
})

test('answers require explicit confirmation; a failed write retains its own draft until the confirmed retry succeeds', async t => {
  const { state, options, creates } = answerFixture(t)
  await state.login('tangwz'); state.isOpen.value = true; state.showQuestions(); state.openQuestion('supper')
  state.form.value.content = '一起包饺子'
  await state.save(); assert.equal(state.answerConfirm.value, true); assert.equal(creates.length, 0)
  state.keydown(escape()); assert.equal(state.answerConfirm.value, false)
  await state.save(true); assert.equal(creates.length, 0, 'cannot bypass a canceled confirmation')
  state.form.value.content = '一起做面'; assert.equal(state.answerConfirm.value, false)
  await state.save(); options.writeFails = true; await state.save(true)
  const key = 'tangwz:nest-answer:tangwz:supper'
  assert.equal(creates.length, 1); assert.equal(state.editing.value, true); assert.equal(state.form.value.content, '一起做面')
  assert.equal(JSON.parse(options.storage.get(key)).input.content, '一起做面')
  options.writeFails = false; await state.save(); await state.save(true)
  assert.equal(creates.length, 2); assert.equal(creates[1].input.title, '如果今晚一起下厨，你想做什么？')
  assert.equal(creates[1].input.book, 'diary'); assert.equal(state.selected.value.id, 9); assert.equal(options.storage.has(key), false)
})

test('quota failures block leaving and changing identity; same-author reauthentication resumes the only in-memory answer', async t => {
  const { state, options, events, creates } = answerFixture(t)
  await state.login('tangwz'); state.isOpen.value = true; state.showQuestions(); state.openQuestion('remember')
  options.storageWritable = false; state.form.value.content = '不能丢的回答'
  state.chooseShelfBook('daily'); state.lock(); state.showQuestions()
  assert.equal(events.length, 0); assert.equal(state.author.value, 'tangwz'); assert.equal(state.editing.value, true)
  assert.ok(state.storageWarning.value); assert.equal(state.questionsOpen.value, false)
  state.checkSession(new options.HttpError(401)); await state.save(true); await state.login('lixq')
  assert.equal(state.authExpired.value, true); assert.equal(state.author.value, 'tangwz'); assert.equal(creates.length, 0)
  await state.login('tangwz'); assert.equal(state.authExpired.value, false); assert.equal(state.form.value.content, '不能丢的回答')
  options.storageWritable = true; state.chooseShelfBook('daily')
  assert.deepEqual(events, [['choose', 'daily']]); assert.equal(JSON.parse(options.storage.get('tangwz:nest-answer:tangwz:remember')).input.content, '不能丢的回答')
})

test('shelf categories expose records, poems, seasons, and private journals without selecting a book', t => {
  const { state, events } = component(t, 'NestShelfPicker', { selected: 'diary' })
  assert.equal(state.visibleBooks.value.length, 16)
  for (const [kind, count] of [['record', 9], ['poetry', 6], ['essay', 1]]) {
    state.filter.value = kind
    assert.equal(state.visibleBooks.value.length, count)
    if (kind === 'record') assert.ok(state.visibleBooks.value.every(book => ['journal', 'record'].includes(book.kind)))
    else assert.ok(state.visibleBooks.value.every(book => book.kind === kind))
  }
  state.filter.value = 'all'
  assert.equal(state.visibleBooks.value.length, 16)
  assert.deepEqual(events, [])
})

test('random choice covers original reading books while excluding records and the current book', t => {
  const { state, props, events, random } = component(t, 'NestShelfPicker', { selected: 'couple-album' })
  for (const category of ['all', 'poetry', 'essay']) {
    state.filter.value = category
    const expected = catalogue.SHELF_BOOKS.filter(book => !['journal', 'record'].includes(book.kind) && book.id !== props.selected && (category === 'all' || book.kind === category))
    events.length = 0
    for (let index = 0; index < expected.length; index++) {
      random.value = (index + 0.5) / expected.length
      state.chooseRandomBook()
    }
    assert.deepEqual(events.map(([, id]) => id), expected.map(book => book.id))
    assert.ok(events.every(([event]) => event === 'choose'))
  }
  state.filter.value = 'record'
  events.length = 0
  state.chooseRandomBook()
  assert.deepEqual(events, [], 'Record books are not random recommendations')
  state.filter.value = 'all'
  props.selected = 'diary'
  assert.equal(state.randomBooks.value.length, 7, 'A private current book does not remove any original candidate')
  state.filter.value = 'essay'
  props.selected = 'twelve-windows'
  events.length = 0
  assert.equal(state.randomBooks.value.length, 0, 'The sole seasonal book cannot be randomly selected again')
  state.chooseRandomBook()
  assert.deepEqual(events, [])
})

test('busy state blocks manual and random selection, and filtered-out or invalid ids never emit', t => {
  const { state, props, events } = component(t, 'NestShelfPicker', { selected: 'spring-notes', busy: true })
  state.chooseBook('couple-album')
  state.chooseRandomBook()
  assert.deepEqual(events, [])
  props.busy = false
  state.filter.value = 'poetry'
  state.chooseBook('couple-album')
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
  state.filter.value = 'record'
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
  assert.deepEqual(journal.events, [['choose', 'spring-notes']])
  assert.equal(JSON.parse(journal.writes[1][1]).input.title, '仍在写的书页')
})

test('choosing the current original keeps the chapter and reading position instead of remounting the book', async t => {
  const { state, events, writes } = component(t, 'NestReadingBook', { bookId: 'spring-notes' })
  let focused = 0
  state.shell.value = { querySelector: selector => selector === '.change-book' ? { focus(options) { assert.equal(options.preventScroll, true); focused++ } } : null }
  state.openChapter(2)
  state.remember(4, 125)
  state.chooserOpen.value = true
  const before = { revision: state.readerRevision.value, bookmark: JSON.stringify(state.bookmark.value) }
  state.chooseShelfBook('spring-notes')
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
  state.chooseShelfBook('summer-tide')
  assert.deepEqual(events, [['choose', 'summer-tide']])
})

test('original-book Escape closes the chooser and restores its trigger before the next Escape closes the book', async t => {
  const { state, events } = component(t, 'NestReadingBook', { bookId: 'spring-notes' })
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
  const { state } = component(t, 'NestReadingBook', { bookId: 'spring-notes' })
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
  const book = library.getReadingBook('spring-notes')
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
