import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

import * as coupleCountdown from '../src/lib/coupleCountdown.ts'
import * as coupleMomentArchive from '../src/lib/couple-moment-archive.ts'
import * as coupleAlbum from '../src/lib/coupleAlbum.ts'

const coupleViewSource = readFileSync(new URL('../src/views/CoupleView.vue', import.meta.url), 'utf8')
const photoSource = readFileSync(new URL('../src/components/CouplePhoto.vue', import.meta.url), 'utf8')
const photoDescriptor = parse(photoSource).descriptor
const photoCompiledScript = ts.transpileModule(
  compileScript(photoDescriptor, { id: 'couple-photo-visitor-feedback' }).content,
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } },
).outputText
const photoTemplate = compileTemplate({
  source: photoDescriptor.template.content,
  filename: 'CouplePhoto.vue',
  id: 'couple-photo-visitor-feedback',
})

const noop = () => {}

function setup(name, imports, globals = {}) {
  const source = readFileSync(new URL(`../src/views/${name}.vue`, import.meta.url), 'utf8')
  const script = compileScript(parse(source).descriptor, { id: name }).content
  const compiled = ts.transpileModule(script, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, AbortController, Date, ...globals,
    require(id) {
      if (id === 'vue') return { ...vue, onMounted: noop, onUnmounted: noop, onBeforeUnmount: noop }
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Missing test dependency: ${id}`)
      return imports[id]
    },
  })
  return module.exports.default.setup({}, { expose: noop })
}

function coupleState(api = {}, { reducedMotion = true } = {}) {
  const calls = { moments: 0, dates: 0, wishes: 0 }
  const intervals = []
  const pageDocument = { hidden: false, addEventListener: noop, removeEventListener: noop }
  const motion = { matches: reducedMotion, addEventListener: noop, removeEventListener: noop }
  const mockedApi = {
    coupleListMomentsPaged: async (...args) => {
      calls.moments++
      return api.coupleListMomentsPaged ? api.coupleListMomentsPaged(...args) : []
    },
    fetchCoupleDates: async (...args) => {
      calls.dates++
      return api.fetchCoupleDates ? api.fetchCoupleDates(...args) : []
    },
    fetchCoupleWishes: async (...args) => {
      calls.wishes++
      return api.fetchCoupleWishes ? api.fetchCoupleWishes(...args) : []
    },
  }
  const state = setup('CoupleView', {
    '@/config': { coupleConfig: { names: ['Tangwz', 'Lixq'], anniversary: '2024-01-01', quotes: [] } },
    '@/composables/useSiteSettings': { useSiteSettings: () => vue.ref(null) },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null) },
    '@/composables/usePausableInterval': { usePausableInterval: (callback, delay) => intervals.push({ callback, delay }) },
    '@/lib/api': mockedApi,
    '@/utils': { safeStorage: { get: () => null, set: () => true, remove: noop } },
    '@/lib/coupleAlbum': coupleAlbum,
    '@/lib/couple-moment-archive': coupleMomentArchive,
    '@/lib/coupleCountdown': coupleCountdown,
  }, {
    window: { matchMedia: () => motion, clearTimeout: noop },
    document: pageDocument,
    cancelAnimationFrame: noop,
    requestAnimationFrame: () => 1,
  })
  return { state, calls, pageDocument, motion, intervals }
}

function setupPhoto(props) {
  const scope = vue.effectScope()
  const cleanups = []
  const emitted = []
  const module = { exports: {} }
  vm.runInNewContext(photoCompiledScript, {
    module,
    exports: module.exports,
    require(id) {
      assert.equal(id, 'vue')
      return { ...vue, onBeforeUnmount: callback => cleanups.push(callback) }
    },
  })
  const state = scope.run(() => module.exports.default.setup(vue.reactive(props), {
    expose: noop,
    emit: (...args) => emitted.push(args),
  }))
  return { state, cleanups, emitted, scope }
}

function photoNode(attempt, { width = 640, height = 480, complete = false } = {}) {
  // Vue does not proxy native DOM nodes. Keep this plain-object stand-in raw too,
  // so Event.currentTarget and the template ref retain the browser's identity.
  return vue.markRaw({
    complete,
    naturalWidth: width,
    naturalHeight: height,
    getAttribute(name) {
      return name === 'data-photo-attempt' ? String(attempt) : null
    },
  })
}

test('photo component compiles and exposes truthful loading, ready, and retry labels', () => {
  assert.deepEqual(photoTemplate.errors, [])
  assert.match(photoSource, /照片加载中…/)
  assert.match(photoSource, /照片加载失败/)
  assert.match(photoSource, /点击重试/)
  assert.match(photoSource, /:aria-busy="phase === 'loading'"/)
  assert.match(photoSource, /:aria-haspopup="phase === 'ready' \? 'dialog' : undefined"/)

  const { state, emitted, scope } = setupPhoto({ src: 'https://images.test/photo.jpg', alt: '海边', label: '查看海边照片' })
  try {
    assert.equal(state.phase.value, 'loading')
    assert.equal(state.actionLabel.value, '查看海边照片：照片加载中')
    const currentImage = photoNode(state.attempt.value)
    state.image.value = currentImage
    state.onLoad({ currentTarget: currentImage })
    assert.equal(state.phase.value, 'ready')
    assert.equal(state.actionLabel.value, '查看海边照片')
    state.activate()
    assert.deepEqual(emitted, [['open']])
  } finally {
    scope.stop()
  }
})

test('failed photos never open an empty lightbox and retry keeps the original URL', async () => {
  const props = vue.reactive({ src: 'https://images.test/photo.jpg', alt: '照片说明', label: '放大照片' })
  const { state, emitted, scope } = setupPhoto(props)
  try {
    const originalUrl = props.src
    const firstAttempt = state.attempt.value
    const firstImage = photoNode(firstAttempt)
    state.image.value = firstImage
    state.onError({ currentTarget: firstImage })
    assert.equal(state.phase.value, 'failed')
    assert.match(state.actionLabel.value, /点击重试/)
    state.activate()
    assert.equal(props.src, originalUrl)
    assert.equal(state.attempt.value, firstAttempt + 1)
    assert.equal(state.phase.value, 'loading')
    assert.deepEqual(emitted, [])

    const retryImage = photoNode(state.attempt.value, { width: 0, height: 0 })
    state.image.value = retryImage
    state.onLoad({ currentTarget: retryImage })
    assert.equal(state.phase.value, 'failed')
    assert.deepEqual(emitted, [])
  } finally {
    scope.stop()
  }
})

test('stale image events and cached-image checks cannot replace a newer source state', async () => {
  const props = vue.reactive({ src: 'https://images.test/first.jpg', alt: '', label: '查看照片' })
  const { state, scope } = setupPhoto(props)
  try {
    const staleImage = photoNode(state.attempt.value)
    state.image.value = staleImage
    props.src = 'https://images.test/second.jpg'
    assert.equal(state.phase.value, 'loading')
    // The renderer patches the keyed image ref before nextTick resumes cache
    // inspection. Simulate that order instead of assigning the node afterward.
    const current = photoNode(state.attempt.value, { complete: true, width: 0, height: 0 })
    state.image.value = current
    state.onLoad({ currentTarget: staleImage })
    assert.equal(state.phase.value, 'loading')
    await state.checkCachedImage(state.attempt.value)
    assert.equal(state.phase.value, 'failed')
    props.src = ''
    await state.checkCachedImage(state.attempt.value)
    assert.equal(state.phase.value, 'failed')
    assert.match(state.actionLabel.value, /照片地址不可用/)
    state.activate()
  } finally {
    scope.stop()
  }
})

test('unmount invalidates pending photo reads and removes the image reference', () => {
  const { state, cleanups, scope } = setupPhoto({ src: 'https://images.test/photo.jpg', alt: '', label: '查看照片' })
  const staleImage = photoNode(state.attempt.value)
  state.image.value = staleImage
  cleanups.forEach(callback => callback())
  state.onLoad({ currentTarget: staleImage })
  assert.equal(state.phase.value, 'loading')
  assert.equal(state.image.value, null)
  scope.stop()
})

test('empty dates are only declared after success and the canonical encounter date remains visible', async () => {
  let result = []
  const { state, calls } = coupleState({ fetchCoupleDates: async () => result })
  assert.equal(state.datesLoaded.value, false)
  assert.equal(state.datesLoading.value, true)
  assert.equal(state.datesFailed.value, false)

  result = [{ id: 4, title: '手动纪念日', date: '2026-06-01', repeat: false }]
  await state.loadDates()
  assert.equal(calls.dates, 1)
  assert.equal(state.datesLoaded.value, true)
  assert.equal(state.dates.value.length, 1)
  assert.equal(state.dateDisplays.value[0].title, '恋爱纪念日')
  assert.equal(state.dateDisplays.value.some(item => item.title === '手动纪念日'), true)

  result = []
  await state.loadDates()
  assert.equal(state.datesLoaded.value, true)
  assert.equal(state.dates.value.length, 0)
  assert.equal(state.dateDisplays.value[0].title, '恋爱纪念日')
  assert.match(coupleViewSource, /datesLoaded && !datesLoading && !datesFailed && dates\.length === 0/)
  assert.match(coupleViewSource, /还没有额外添加的纪念日；上方显示的是相遇日期。/)
  const countdownSource = readFileSync(new URL('../src/lib/coupleCountdown.ts', import.meta.url), 'utf8')
  assert.match(countdownSource, /title: '恋爱纪念日'/)
})

test('date read failure is not a successful empty result and retry can recover', async () => {
  let fail = true
  const { state, calls } = coupleState({ fetchCoupleDates: async () => {
    if (fail) throw new Error('temporary offline')
    return []
  } })
  await state.loadDates()
  assert.equal(state.datesLoaded.value, false)
  assert.equal(state.datesFailed.value, true)
  assert.equal(state.datesLoading.value, false)
  fail = false
  await state.loadDates()
  assert.equal(calls.dates, 2)
  assert.equal(state.datesLoaded.value, true)
  assert.equal(state.datesFailed.value, false)
  assert.match(coupleViewSource, /v-if="datesLoaded && !datesLoading && !datesFailed && dates\.length === 0"/)
})

test('album differentiates initial loading, first-read failure, successful empty, and prior data', async () => {
  let response = []
  let fail = true
  const { state, calls } = coupleState({ coupleListMomentsPaged: async () => {
    if (fail) throw new Error('temporary offline')
    return response
  } })
  assert.equal(state.momentsLoaded.value, false)
  assert.equal(state.albumStatus.value, 'loading')
  await state.loadMoments()
  assert.equal(state.momentsLoaded.value, false)
  assert.equal(state.albumStatus.value, 'failed')
  fail = false
  await state.loadMoments()
  assert.equal(calls.moments, 2)
  assert.equal(state.momentsLoaded.value, true)
  assert.equal(state.albumStatus.value, 'empty')
  assert.match(state.albumEmptyText.value, /本次读取/)

  response = [{ id: 1, author: 'Tangwz', content: '春日', images: ['photo.jpg'], created_at: Date.now() }]
  await state.loadMoments()
  assert.equal(state.albumStatus.value, 'ready')
  assert.equal(state.visibleAlbumPhotos.value.length, 1)
  assert.match(state.albumScopeText.value, /已读取 1 条公开动态中的 1 张照片/)

  fail = true
  await state.loadMoments()
  assert.equal(state.momentsLoaded.value, true)
  assert.equal(state.loadFailed.value, true)
  assert.equal(state.albumStatus.value, 'ready')
  assert.equal(state.visibleAlbumPhotos.value.length, 1)
})

test('older-page failure keeps the loaded album and explicitly distinguishes unread history', async () => {
  const firstPage = Array.from({ length: 20 }, (_, index) => ({
    id: 100 - index,
    author: index % 2 ? 'Lixq' : 'Tangwz',
    content: `公开动态 ${index}`,
    images: index === 0 ? ['one.jpg'] : [],
    created_at: 1_700_000_000_000 - index,
  }))
  let pageAttempt = 0
  const { state } = coupleState({ coupleListMomentsPaged: async (_limit, cursor) => {
    if (!cursor) return firstPage
    pageAttempt++
    if (pageAttempt === 1) throw new Error('older page unavailable')
    return [{ id: 50, author: 'Lixq', content: '更早的照片', images: ['older.jpg'], created_at: 1_600_000_000_000 }]
  } })
  await state.loadMoments()
  assert.equal(state.hasMore.value, true)
  assert.equal(state.albumStatus.value, 'ready')
  await state.loadMoreMoments({
    currentTarget: { dataset: {}, hasAttribute: name => name === 'data-album-page' },
    detail: 1,
  })
  assert.equal(state.momentPageError.value, true)
  assert.equal(state.moments.value.length, 20)
  assert.equal(state.albumEmptyText.value, '已读取的动态中没有照片；更早记录尚未完整读取。')
  assert.match(state.albumScopeText.value, /更早动态读取失败/)
  assert.equal(state.hasMore.value, true)

  await state.loadMoreMoments({
    currentTarget: { dataset: {}, hasAttribute: name => name === 'data-album-page' },
    detail: 1,
  })
  assert.equal(state.momentPageError.value, false)
  assert.equal(state.moments.value.length, 21)
  assert.equal(state.visibleAlbumPhotos.value.length, 2)
  assert.equal(state.hasMore.value, false)
})

test('cached successful images become openable while a non-current attempt cannot report failure', async () => {
  const { state, emitted, scope } = setupPhoto({ src: 'cached.jpg', alt: '', label: '查看缓存照片' })
  try {
    const cached = photoNode(state.attempt.value, { complete: true })
    state.image.value = cached
    await state.checkCachedImage(state.attempt.value)
    assert.equal(state.phase.value, 'ready')
    state.onError({ currentTarget: photoNode(state.attempt.value - 1) })
    assert.equal(state.phase.value, 'ready')
    state.activate()
    assert.deepEqual(emitted, [['open']])
  } finally {
    scope.stop()
  }
})

test('current photo sequence follows author filtering, resets its index, and never uses dates as photos', async () => {
  const { state } = coupleState({ coupleListMomentsPaged: async () => [
    { id: 3, author: 'Tangwz', content: '海边', images: ['sea.jpg', 'sky.jpg'], created_at: 1_700_000_000_000 },
    { id: 2, author: 'Lixq', content: '', images: ['tree.jpg'], created_at: 1_600_000_000_000 },
  ] })
  await state.loadMoments()
  assert.equal(state.storyFrames.value.length, 3)
  assert.deepEqual(Array.from(state.storyFrames.value, frame => frame.src), ['sea.jpg', 'sky.jpg', 'tree.jpg'])
  state.storyOpen.value = true
  state.nextStoryFrame()
  assert.equal(state.storyIndex.value, 1)
  state.storyAutoPlay.value = true
  state.albumAuthorFilter.value = 'lixq'
  assert.equal(state.storyAutoPlay.value, false)
  assert.equal(state.storyIndex.value, 0)
  assert.equal(state.storyFrames.value.length, 1)
  assert.equal(state.currentStoryFrame.value.src, 'tree.jpg')
  assert.equal(state.currentStoryFrame.value.caption, '这条动态没有文字说明。')
  const photoBeforeMilestone = state.currentStoryFrame.value.src
  state.selectMilestoneNode(1, 'hundred-day')
  assert.equal(state.selectedCountdownKey.value, 'hundred-day')
  assert.equal(state.currentStoryFrame.value.src, photoBeforeMilestone)
  assert.equal(state.storyIndex.value, 0)
  state.moments.value = state.moments.value.filter(moment => moment.author !== 'Lixq')
  assert.equal(state.albumStatus.value, 'filtered')
  assert.equal(state.storyOpen.value, false)
  assert.equal(state.currentStoryFrame.value, null)
})

test('story autoplay requires explicit selection and stops on motion, hiding, lightbox, and data changes', async () => {
  const h = coupleState({ coupleListMomentsPaged: async () => [
    { id: 3, author: 'Tangwz', content: '海边', images: ['sea.jpg', 'sky.jpg'], created_at: 1_700_000_000_000 },
  ] })
  const { state, motion, pageDocument, intervals } = h
  await state.loadMoments()
  state.storyOpen.value = true
  assert.equal(state.canAutoPlayStory.value, false)
  state.toggleStoryAutoPlay()
  assert.equal(state.storyAutoPlay.value, false)
  motion.matches = false
  state.onStoryMotionChange()
  assert.equal(state.canAutoPlayStory.value, true)
  const tick = intervals.find(interval => interval.delay === 4500).callback
  tick()
  assert.equal(state.storyIndex.value, 0)
  state.toggleStoryAutoPlay()
  tick()
  assert.equal(state.storyIndex.value, 1)
  pageDocument.hidden = true
  state.onStoryVisibility()
  pageDocument.hidden = false
  tick()
  assert.equal(state.storyAutoPlay.value, false)
  assert.equal(state.storyIndex.value, 1)
  state.toggleStoryAutoPlay()
  state.openAlbumLightbox(1)
  assert.equal(state.storyAutoPlay.value, false)
  state.lightbox.value = null
  state.toggleStoryAutoPlay()
  motion.matches = true
  state.onStoryMotionChange()
  assert.equal(state.storyAutoPlay.value, false)
  motion.matches = false
  state.onStoryMotionChange()
  state.toggleStoryAutoPlay()
  state.loadingMore.value = true
  assert.equal(state.storyAutoPlay.value, false)
  assert.equal(state.canAutoPlayStory.value, false)
  state.loadingMore.value = false
  assert.equal(state.storyAutoPlay.value, false)
  state.toggleStoryAutoPlay()
  state.onStoryToggle({ currentTarget: { open: false } })
  assert.equal(state.storyAutoPlay.value, false)
})

test('keyboard album paging focuses the first newly loaded photo and prevents overlapping refresh', async () => {
  const page = Array.from({ length: 20 }, (_, index) => ({
    id: 100 - index, author: 'Tangwz', content: '', images: index === 0 ? ['old.jpg'] : [], created_at: 1_700_000_000_000,
  }))
  let resolvePage
  const pendingPage = new Promise(resolve => { resolvePage = resolve })
  const { state, calls, pageDocument } = coupleState({
    coupleListMomentsPaged: async (_limit, before) => before ? pendingPage : page,
  })
  await state.loadMoments()
  let focusCount = 0
  const photo = vue.markRaw({ focus() { focusCount++ } })
  const trigger = vue.markRaw({ hasAttribute: name => name === 'data-album-page' })
  pageDocument.activeElement = trigger
  state.albumGrid.value = vue.markRaw({ querySelectorAll: () => [photo, photo] })
  const pending = state.loadMoreMoments({ currentTarget: trigger, detail: 0 })
  assert.equal(state.loadingMore.value, true)
  await state.loadMoments()
  await state.loadMoreMoments({ currentTarget: trigger, detail: 0 })
  assert.equal(calls.moments, 2)
  resolvePage([{ id: 20, author: 'Lixq', content: '', images: ['new.jpg'], created_at: 1_600_000_000_000 }])
  await pending
  assert.equal(state.loadingMore.value, false)
  assert.equal(state.visibleAlbumPhotos.value.length, 2)
  assert.equal(focusCount, 1)
})

test('photo filters reset photo stories without suggesting date milestones are real photos', () => {
  assert.match(coupleViewSource, /const storyFrames = computed<StoryFrame\[]>\(\(\) => visibleAlbumPhotos\.value\.map/)
  assert.doesNotMatch(coupleViewSource, /id: 'story-anniversary'|id: 'story-cycle'|id: 'story-next'/)
  assert.match(coupleViewSource, /watch\(visibleAlbumPhotos, \(\) => \{\s*storyIndex\.value = 0\s*storyAutoPlay\.value = false/)
  assert.match(coupleViewSource, /根据相遇日期计算，不表示某天存在照片，也不会筛选照片。/)
  assert.match(coupleViewSource, /逐张浏览已加载照片/)
  assert.match(coupleViewSource, /aria-label="里程碑时间线"/)
  assert.match(coupleViewSource, /:disabled="!canAutoPlayStory"/)
  assert.match(coupleViewSource, /if \(prefersReducedMotion\.value\) stopStoryPlayback\(\)/)
  assert.match(coupleViewSource, /document\.addEventListener\('visibilitychange', onStoryVisibility\)/)
  assert.match(coupleViewSource, /document\.removeEventListener\('visibilitychange', onStoryVisibility\)/)
})

test('album exposes only current loaded public photos and has no invented route or visitor admin controls', () => {
  assert.match(coupleViewSource, /href="#couple-album"[^>]*>查看已加载照片/)
  assert.match(coupleViewSource, /<section id="couple-album"/)
  assert.doesNotMatch(coupleViewSource, /to="\/love\/album"|\/love\/album/)
  assert.match(coupleViewSource, /id="couple-moments"/)
  assert.match(coupleViewSource, /moment-filter/)
  assert.match(coupleViewSource, /to="\/admin\/love"[\s\S]*aria-label="管理"/)
  assert.doesNotMatch(coupleViewSource, /管理动态|添加动态|删除动态|审核动态/)
})

test('narrow viewport keeps photo controls targetable and media labels visible without hover', () => {
  assert.match(coupleViewSource, /@media \(max-width: 560px\)[\s\S]*\.album-grid \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/)
  assert.match(coupleViewSource, /@media \(hover: none\)[\s\S]*\.album-meta \{\s*opacity: 1;/)
  assert.match(coupleViewSource, /\.story-btn \{\s*min-height: 44px/)
  assert.match(coupleViewSource, /\.linkage-tab \{\s*min-height: 44px/)
  assert.match(coupleViewSource, /\.moment-filter button \{[^}]*min-height: 44px/)
  assert.match(photoSource, /\.couple-photo \{[\s\S]*min-height: 44px/)
  assert.match(photoSource, /\.couple-photo:focus-visible/)
})
