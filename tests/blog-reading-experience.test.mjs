import { paragraphAnchorId } from '../src/lib/blog-paragraph-anchor.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import MarkdownIt from 'markdown-it/browser'
import ts from 'typescript'
import * as vue from 'vue'
import { applyMarkdownImageDimensions } from '../src/lib/markdown-image-size.ts'

const noop = () => {}
const source = readFileSync(new URL('../src/views/BlogPostView.vue', import.meta.url), 'utf8')
const compiled = ts.transpileModule(compileScript(parse(source).descriptor, { id: 'reading-experience' }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
class ApiError extends Error {
  constructor(status) { super(`HTTP ${status}`); this.status = status }
}
function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
async function settle() {
  await vue.nextTick()
  await new Promise(resolve => setImmediate(resolve))
  await vue.nextTick()
}
const summary = (slug, tags = 'Notes') => ({ slug, title: slug, tags, summary: '', created_at: 1000 })
const full = (slug, tags = 'Notes') => ({ ...summary(slug, tags), content_md: '正文\n\n## 小节\n\n文章内容', updated_at: 1000 })
const response = (slug, previous = null, next = null, tags) => ({ post: full(slug, tags), previous, next })

// Execute the compiled, actual script setup with Vue's own refs/computed/watchers.
// Lifecycle registration is captured so disposal is exercised without a browser DOM.
function articleHarness({ fetchPost, fetchPosts = async () => ({ posts: [], hasMore: false }), mobile = false, replaceRoute }) {
  const scope = vue.effectScope()
  const mounted = [], unmounted = [], metadata = [], frames = new Map(), listeners = new Map(), observers = []
  const elements = new Map()
  const replacements = []
  let frameId = 0
  let exposedState
  const route = vue.reactive({ params: { slug: '' }, path: '/blog/', query: {}, hash: '' })
  const body = { contains: target => target?.parentElement === body, querySelectorAll: () => [] }
  const document = { body, activeElement: body, hidden: false, documentElement: { scrollHeight: 10000 }, getElementById: id => elements.get(id) ?? null }
  const window = {
    innerHeight: 800, scrollY: 0,
    requestAnimationFrame(fn) { frames.set(++frameId, fn); return frameId },
    cancelAnimationFrame(id) { frames.delete(id) },
    addEventListener(type, fn) { listeners.set(type, fn) },
    removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type) },
    setTimeout, clearTimeout, matchMedia: query => ({ matches: query.includes('max-width: 720px') ? mobile : true }),
  }
  class ResizeObserver {
    constructor(callback) { this.callback = callback; this.targets = new Set(); this.disconnected = false; observers.push(this) }
    observe(target) { this.targets.add(target) }
    unobserve(target) { this.targets.delete(target) }
    disconnect() { this.disconnected = true; this.targets.clear() }
  }
  const imports = {
    'vue-router': {
      useRoute: () => route,
      useRouter: () => ({ replace: async (value) => {
        replacements.push({ value, outlineOpen: exposedState?.outlineRef.value?.open })
        if (replaceRoute) return replaceRoute(value, route)
        Object.assign(route, value)
      } }),
    },
    'markdown-it/browser': MarkdownIt,
    '@/components/BlogReadingMode.vue': {},
    'markdown-it': MarkdownIt,
    '@/lib/api': { ApiError, fetchPost, fetchPosts },
    '@/lib/markdown-image-size': { applyMarkdownImageDimensions },
    '@/lib/blog-recommendations': { rankLoadedBlogRecommendations: (current, posts) => {
      const seen = new Set([current.slug])
      return posts.filter(item => !seen.has(item.slug) && (seen.add(item.slug), item.tags.split(',').some(tag => current.tags.split(',').map(value => value.trim()).includes(tag.trim())))).slice(0, 3).map(post => ({ post, reason: 'test' }))
    } },
    '@/lib/blog-paragraph-anchor': { paragraphAnchorId },
    // Persistence has its own stage6 suite; keep legacy reading assertions storage-independent.
    '@/lib/blog-reading-memory': { readReadingMemory: () => ({ record: null, sessionOnly: false }), writeReadingMemory: () => false },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs: vue.shallowRef(new Set()), sessionOnly: vue.ref(false), toggleBookmark: noop }) },
    '@/lib/site-metadata': { articleMetadata: (path, post) => ({ path, slug: post.slug, status: 200 }), errorMetadata: (path, status) => ({ path, status }) },
    '@/lib/seo': { applyMetadata: value => metadata.push(value) },
  }
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, AbortController, Date, setTimeout, clearTimeout, document, window, ResizeObserver,
    Node: { DOCUMENT_POSITION_FOLLOWING: 4 },
    require(id) {
      if (id === 'vue') return { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn), onBeforeUnmount: fn => unmounted.push(fn) }
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Missing test dependency: ${id}`)
      return imports[id]
    },
  })
  const state = scope.run(() => module.exports.default.setup({}, { expose: noop }))
  let disposed = false
  exposedState = state
  return {
    state, route, metadata, document, window, elements, replacements, frames, listeners, observers,
    mount() { for (const fn of mounted) fn() },
    async navigate(slug) { route.path = `/blog/${slug}`; route.params.slug = slug; await settle() },
    flushFrames() { const pending = [...frames.values()]; frames.clear(); for (const fn of pending) fn() },
    unmount() { if (disposed) return; disposed = true; for (const fn of unmounted) fn(); scope.stop() },
  }
}

test('adjacent and related links keep reserved characters inside the exact article slug', () => {
  const template = parse(source).descriptor.template.content
  const snippets = ['pn-nav', 'related-reading'].map(name => {
    const tag = name === 'pn-nav' ? 'nav' : 'section'
    return template.match(new RegExp(`<${tag}[^>]*class="${name}[^>]*>[\\s\\S]*?<\\/${tag}>`))[0]
  })
  const output = compileTemplate({ source: snippets.join('\n'), filename: 'BlogPostView.vue', id: 'post-link-targets' })
  assert.deepEqual(output.errors, [])
  const targets = []
  const module = { exports: {} }
  vm.runInNewContext(ts.transpileModule(output.code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    module, exports: module.exports, require: () => ({ ...vue, resolveComponent: () => 'a' }),
  })
  const record = (slug) => ({ slug, title: slug, created_at: 1, tags: 'Note' })
  const state = { prevPost: record('next?draft=1'), nextPostNav: record('older#part'), post: record('current'), loading: false,
    relatedLoading: false, relatedError: false, relatedPosts: [record('folder/chapter%20')], relatedReasons: new Map([['folder/chapter%20', 'test']]), formatDate: () => '', articleTags: () => new Set(['Note']) }
  const tree = module.exports.render(state, [])
  const walk = node => {
    if (!node || typeof node !== 'object') return
    if (node.props?.to) targets.push(node.props.to)
    if (Array.isArray(node.children)) node.children.forEach(walk)
  }
  walk(tree)
  assert.deepEqual(JSON.parse(JSON.stringify(targets)), ['next?draft=1', 'older#part', 'folder/chapter%20'].map(slug => ({ name: 'blog-post', params: { slug } })))
})

test('article loading preserves exact newer/older boundaries, including null and one-sided neighbors', async t => {
  const neighbors = [
    [null, null], [summary('newer'), null], [null, summary('older')], [summary('newer'), summary('older')],
  ]
  for (const [previous, next] of neighbors) {
    await t.test(`${previous?.slug ?? 'start'} / ${next?.slug ?? 'end'}`, async () => {
      const calls = []
      const h = articleHarness({ fetchPost: async (slug, signal) => { calls.push({ slug, signal }); return response(slug, previous, next) } })
      try {
        await h.navigate('essay')
        assert.equal(calls.length, 1)
        assert.equal(calls[0].slug, 'essay')
        assert.equal(calls[0].signal.aborted, false)
        assert.equal(h.state.loading.value, false)
        assert.equal(h.state.post.value.slug, 'essay')
        assert.equal(h.state.prevPost.value?.slug ?? null, previous?.slug ?? null)
        assert.equal(h.state.nextPostNav.value?.slug ?? null, next?.slug ?? null)
        assert.equal(h.state.errorText.value, '')
        assert.equal(h.metadata.at(-1).status, 200)
      } finally { h.unmount() }
    })
  }
})

test('a genuine 404 is not retryable while a temporary 503 retries once without duplicate in-flight requests', async () => {
  let calls = 0
  const retry = deferred()
  const h = articleHarness({ fetchPost: async slug => {
    calls++
    if (calls === 1) throw new ApiError(503)
    if (calls === 2) return retry.promise
    throw new ApiError(404)
  } })
  try {
    await h.navigate('temporary')
    assert.equal(h.state.canRetry.value, true)
    assert.match(h.state.errorText.value, /暂时不可用/)
    assert.equal(h.metadata.at(-1).status, 503)
    const pending = h.state.retryPost()
    await h.state.retryPost()
    assert.equal(calls, 2)
    retry.resolve(response('temporary'))
    await pending
    assert.equal(h.state.errorText.value, '')
    assert.equal(h.state.post.value.slug, 'temporary')
    await h.navigate('missing')
    assert.equal(h.state.post.value, null)
    assert.equal(h.state.prevPost.value, null)
    assert.equal(h.state.nextPostNav.value, null)
    assert.equal(h.state.canRetry.value, false)
    assert.match(h.state.errorText.value, /不存在/)
    assert.equal(h.metadata.at(-1).status, 404)
    await h.state.retryPost()
    assert.equal(calls, 3)
  } finally { h.unmount() }
})

test('slug changes abort the old article and late successful responses cannot overwrite the new article or neighbors', async () => {
  const old = deferred(), current = deferred(), calls = []
  const h = articleHarness({ fetchPost: (slug, signal) => {
    calls.push({ slug, signal })
    return slug === 'old' ? old.promise : current.promise
  } })
  try {
    await h.navigate('old')
    await h.navigate('current')
    assert.equal(calls[0].signal.aborted, true)
    assert.equal(calls[1].signal.aborted, false)
    current.resolve(response('current', summary('newer-current'), null))
    await settle()
    old.resolve(response('old', null, summary('older-old')))
    await settle()
    assert.equal(h.state.post.value.slug, 'current')
    assert.equal(h.state.prevPost.value.slug, 'newer-current')
    assert.equal(h.state.nextPostNav.value, null)
    assert.deepEqual(h.metadata.map(item => item.slug), ['current'])
    assert.equal(h.state.loading.value, false)
  } finally { h.unmount() }
})

test('an obsolete article error cannot replace a newer successful article with a not-found state', async () => {
  const old = deferred()
  const h = articleHarness({ fetchPost: slug => slug === 'old' ? old.promise : Promise.resolve(response(slug)) })
  try {
    await h.navigate('old')
    await h.navigate('current')
    old.reject(new ApiError(404))
    await settle()
    assert.equal(h.state.post.value.slug, 'current')
    assert.equal(h.state.errorText.value, '')
    assert.deepEqual(h.metadata.map(item => item.status), [200])
  } finally { h.unmount() }
})

test('related reading requests one 12-summary window and returns at most three exact shared-tag matches', async () => {
  const calls = []
  const candidates = [
    summary('essay'), summary('substring', 'NoteBook'), summary('one', ' Travel , Notes '),
    summary('one', 'Notes'), summary('two', 'Notes'), summary('three', 'Notes'), summary('four', 'Notes'),
  ]
  const h = articleHarness({ fetchPost: async slug => response(slug, summary('newer'), summary('older')),
    fetchPosts: async (limit, offset, signal) => { calls.push({ limit, offset, signal }); return { posts: candidates, hasMore: true } } })
  try {
    await h.navigate('essay')
    assert.equal(calls.length, 1)
    assert.equal(calls[0].limit, 12)
    assert.equal(calls[0].offset, 0)
    assert.equal(calls[0].signal.aborted, false)
    assert.deepEqual(Array.from(h.state.relatedPosts.value, post => post.slug), ['one', 'two', 'three'])
    assert.equal(h.state.relatedLoading.value, false)
    assert.equal(h.state.relatedError.value, false)
    assert.equal(h.state.prevPost.value.slug, 'newer')
    assert.equal(h.state.nextPostNav.value.slug, 'older')
    await settle()
    assert.equal(calls.length, 1, 'hasMore must not trigger related pagination')
  } finally { h.unmount() }
})

test('related reading never considers summaries outside the first 12 even if an oversized response arrives', async () => {
  let calls = 0
  const h = articleHarness({ fetchPost: async slug => response(slug), fetchPosts: async () => {
    calls++
    return { posts: [...Array.from({ length: 12 }, (_, index) => summary(`other-${index}`, 'Other')), summary('outside-window', 'Notes')], hasMore: true }
  } })
  try {
    await h.navigate('essay')
    assert.equal(h.state.relatedPosts.value.length, 0)
    assert.equal(calls, 1)
  } finally { h.unmount() }
})

test('untagged and missing articles do not request related summaries', async () => {
  let calls = 0
  const h = articleHarness({ fetchPost: async slug => {
    if (slug === 'missing') throw new ApiError(404)
    return response(slug, null, null, ' ,  , ')
  }, fetchPosts: async () => { calls++; return { posts: [], hasMore: false } } })
  try {
    await h.navigate('untagged')
    assert.equal(h.state.relatedPosts.value.length, 0)
    assert.equal(h.state.relatedLoading.value, false)
    await h.navigate('missing')
    assert.equal(calls, 0)
  } finally { h.unmount() }
})

test('related failures leave the article and adjacent navigation readable without automatic retry', async () => {
  let calls = 0
  const h = articleHarness({ fetchPost: async slug => response(slug, null, summary('older')),
    fetchPosts: async () => { calls++; throw new ApiError(503) } })
  try {
    await h.navigate('essay')
    assert.equal(h.state.relatedError.value, true)
    assert.equal(h.state.relatedLoading.value, false)
    assert.equal(h.state.post.value.slug, 'essay')
    assert.equal(h.state.nextPostNav.value.slug, 'older')
    assert.equal(h.state.errorText.value, '')
    assert.equal(h.metadata.at(-1).status, 200)
    await settle()
    assert.equal(calls, 1)
  } finally { h.unmount() }
})

test('slug changes abort related requests and suppress stale recommendations and stale failures', async () => {
  const first = deferred(), second = deferred(), calls = []
  const h = articleHarness({ fetchPost: async slug => response(slug), fetchPosts: (_limit, _offset, signal) => {
    calls.push(signal)
    if (calls.length === 1) return first.promise
    if (calls.length === 2) return second.promise
    return Promise.resolve({ posts: [summary('current-related')], hasMore: false })
  } })
  try {
    await h.navigate('first')
    await h.navigate('second')
    assert.equal(calls[0].aborted, true)
    assert.equal(h.state.relatedLoading.value, true)
    first.resolve({ posts: [summary('stale-related')], hasMore: false })
    await settle()
    assert.equal(h.state.relatedPosts.value.length, 0)
    await h.navigate('current')
    assert.equal(calls[1].aborted, true)
    second.reject(new ApiError(503))
    await settle()
    assert.deepEqual(Array.from(h.state.relatedPosts.value, post => post.slug), ['current-related'])
    assert.equal(h.state.relatedError.value, false)
    assert.equal(h.state.relatedLoading.value, false)
    assert.equal(calls.length, 3)
  } finally { h.unmount() }
})

test('unmount aborts related lookup and ignores its late response', async () => {
  const pending = deferred()
  let signal
  const h = articleHarness({ fetchPost: async slug => response(slug), fetchPosts: (_limit, _offset, value) => { signal = value; return pending.promise } })
  await h.navigate('essay')
  h.unmount()
  assert.equal(signal.aborted, true)
  pending.resolve({ posts: [summary('late-related')], hasMore: false })
  await settle()
  assert.equal(h.state.relatedPosts.value.length, 0)
  assert.equal(h.frames.size, 0)
})

test('reading progress measures only the article body, responds to layout changes, and disposes observers and frames', async () => {
  const h = articleHarness({ fetchPost: async slug => response(slug) })
  let rect = { top: 24, bottom: 1800, height: 1776 }
  const parent = {}
  const body = { parentElement: parent, getBoundingClientRect: () => rect, querySelectorAll: () => [], contains: () => false }
  h.mount()
  await h.navigate('essay')
  h.state.markdownRef.value = body
  await settle()
  h.flushFrames()
  assert.equal(h.state.progress.value, 0)
  assert.equal(h.observers.length, 1)
  assert.equal(h.observers[0].targets.size, 2)
  assert.equal([...h.observers[0].targets].some(target => vue.toRaw(target) === body), true)
  assert.equal([...h.observers[0].targets].some(target => vue.toRaw(target) === parent), true)
  rect = { top: -488, bottom: 1288, height: 1776 }
  h.listeners.get('scroll')()
  h.listeners.get('resize')()
  assert.equal(h.frames.size, 1, 'scroll and resize coalesce into one frame')
  h.flushFrames()
  assert.equal(h.state.progress.value, 0.5)
  h.document.documentElement.scrollHeight = 50000
  h.window.scrollY = 500
  h.state.queueProgressUpdate()
  h.flushFrames()
  assert.equal(h.state.progress.value, 0.5, 'unrelated content below the body cannot reduce reading progress')
  rect = { top: -976, bottom: 800, height: 1776 }
  h.observers[0].callback()
  h.flushFrames()
  assert.equal(h.state.progress.value, 1)
  const replacement = { parentElement: parent, getBoundingClientRect: () => ({ top: 24, bottom: 300, height: 276 }), querySelectorAll: () => [] }
  h.state.markdownRef.value = replacement
  await settle()
  assert.equal(h.observers[0].disconnected, true)
  h.flushFrames()
  assert.equal(h.state.progress.value, 1, 'a short article is complete when its last line is visible')
  h.state.queueProgressUpdate()
  assert.equal(h.frames.size, 1)
  h.unmount()
  assert.equal(h.observers.at(-1).disconnected, true)
  assert.equal(h.listeners.size, 0)
  assert.equal(h.frames.size, 0)
})

test('TOC active heading follows scroll and body replacement discards stale cached headings', async () => {
  const h = articleHarness({ fetchPost: async slug => response(slug) })
  const parent = {}
  const heading = (id, top) => ({ id, parentElement: null, isConnected: true, classList: { add: noop, remove: noop }, getBoundingClientRect: () => ({ top }), focus: noop })
  const first = heading('first', 24)
  const second = heading('second', 220)
  first.parentElement = second.parentElement = parent
  const body = {
    parentElement: parent,
    getBoundingClientRect: () => ({ top: -24, bottom: 1776, height: 1800 }),
    querySelectorAll: selector => selector === 'h2[id], h3[id]' ? [first, second] : [],
    contains: target => target === first || target === second,
  }
  try {
    h.mount()
    await h.navigate('essay')
    h.state.markdownRef.value = body
    await settle()
    h.flushFrames()
    assert.equal(h.state.activeHeadingId.value, 'first')
    second.getBoundingClientRect = () => ({ top: 80 })
    h.listeners.get('scroll')()
    h.flushFrames()
    assert.equal(h.state.activeHeadingId.value, 'second')
    assert.equal(h.replacements.length, 0, 'scroll tracking must not rewrite the URL hash')

    const replacementHeading = heading('replacement', 300)
    replacementHeading.parentElement = parent
    const replacement = {
      parentElement: parent,
      getBoundingClientRect: () => ({ top: 24, bottom: 300, height: 276 }),
      querySelectorAll: selector => selector === 'h2[id], h3[id]' ? [replacementHeading] : [],
      contains: target => target === replacementHeading,
    }
    h.state.markdownRef.value = replacement
    await settle()
    h.flushFrames()
    assert.equal(h.state.activeHeadingId.value, '')
    second.getBoundingClientRect = () => ({ top: -600 })
    h.state.queueProgressUpdate()
    h.flushFrames()
    assert.equal(h.state.activeHeadingId.value, '', 'old body headings must not remain active after replacement')
  } finally { h.unmount() }
})

test('mobile TOC selection folds details before replacing the hash and focuses the selected heading', async () => {
  const h = articleHarness({ fetchPost: async slug => response(slug), mobile: true })
  const parent = {}
  let focused = false
  let scrolled = false
  const target = {
    id: 'second-section', parentElement: null, isConnected: true, classList: { add: noop, remove: noop },
    getBoundingClientRect: () => ({ top: 20 }),
    focus: () => { focused = true },
    scrollIntoView: () => { scrolled = true },
  }
  target.parentElement = parent
  const body = {
    parentElement: parent,
    getBoundingClientRect: () => ({ top: 24, bottom: 1800, height: 1776 }),
    querySelectorAll: selector => selector === 'h2[id], h3[id]' ? [target] : [],
    contains: value => value === target,
  }
  const outline = { open: true }
  h.elements.set(target.id, target)
  try {
    await h.navigate('essay')
    h.state.markdownRef.value = body
    h.state.outlineRef.value = outline
    h.route.query = { q: '中文', tag: 'Notes', find: '正文' }
    await settle()
    const anchor = { getAttribute: () => '#second-section', closest: () => anchor }
    let prevented = false
    await h.state.onHeadingLink({
      button: 0, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false,
      target: anchor, preventDefault: () => { prevented = true },
    })
    assert.equal(prevented, true)
    assert.equal(outline.open, false)
    assert.equal(h.replacements.length, 1)
    assert.equal(h.replacements[0].outlineOpen, false, 'details must close before router.replace')
    assert.equal(h.replacements[0].value.query.q, '中文')
    assert.equal(h.replacements[0].value.query.tag, 'Notes')
    assert.equal(h.replacements[0].value.query.find, '正文')
    assert.equal(h.replacements[0].value.hash, '#second-section')
    assert.equal(h.state.articleFind.value, '正文', 'TOC navigation keeps the article search active')
    assert.equal(focused, true)
    assert.equal(scrolled, false, 'new hash navigation lets the router perform scrolling')
    assert.equal(h.state.activeHeadingId.value, 'second-section')
  } finally { h.unmount() }
})

test('article TOC filters normalized headings and provides bounded keyboard navigation', async () => {
  const h = articleHarness({ fetchPost: async slug => ({
    post: { ...full(slug, ''), content_md: '## Ａlpha introduction\n\nText\n\n## 中文目录\n\nMore\n\n### 中文细节\n\nEnd' },
    previous: null, next: null,
  }) })
  try {
    await h.navigate('outline')
    assert.equal(Array.from(h.state.renderedArticle.value.headings, item => item.title).join('|'), 'Ａlpha introduction|中文目录|中文细节')
    h.state.outlineQuery.value = 'alpha'
    assert.equal(Array.from(h.state.outlineHeadings.value, item => item.title).join('|'), 'Ａlpha introduction', 'NFKC finds compatibility-width title text without rewriting its anchor ID')
    h.state.outlineQuery.value = '中文'
    assert.equal(Array.from(h.state.outlineHeadings.value, item => item.id).join('|'), '中文目录|中文细节')
    h.state.outlineQuery.value = '不存在'
    assert.equal(h.state.outlineHeadings.value.length, 0)

    const focused = []
    const input = vue.markRaw({ focus: () => focused.push('input') })
    const links = ['first', 'second', 'last'].map(id => vue.markRaw({ id, focus: () => focused.push(id) }))
    const navigated = []
    links.forEach(link => { link.click = () => navigated.push(link.id) })
    h.state.outlineSearchRef.value = input
    h.state.outlineRef.value = { querySelectorAll: () => links }
    const key = (target, value, overrides = {}) => {
      let prevented = false
      h.state.onOutlineKeydown({ target, key: value, keyCode: 0, isComposing: false, defaultPrevented: false,
        ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, preventDefault: () => { prevented = true }, ...overrides })
      return prevented
    }
    assert.equal(key(input, 'ArrowDown'), true)
    assert.equal(focused.at(-1), 'first')
    assert.equal(key(links[0], 'ArrowDown'), true)
    assert.equal(focused.at(-1), 'second')
    assert.equal(key(links[1], 'End'), true)
    assert.equal(focused.at(-1), 'last')
    assert.equal(key(links[2], 'ArrowDown'), true)
    assert.equal(focused.at(-1), 'last', 'arrow movement stops at the final visible match')
    assert.equal(key(input, 'Enter'), true)
    assert.deepEqual(navigated, ['first'], 'Enter activates the matching native anchor rather than only focusing it')
    h.state.outlineQuery.value = '中文'
    assert.equal(key(input, 'Escape'), true)
    assert.equal(h.state.outlineQuery.value, '')
    assert.equal(focused.at(-1), 'input')
    assert.equal(key(input, 'Escape'), false, 'an empty filter leaves Escape untouched')
    assert.equal(key(input, 'ArrowDown', { isComposing: true }), false, 'IME retains its native arrow behavior')
    assert.equal(key(input, 'Enter', { keyCode: 229 }), false, 'IME composition confirmation is not navigation')
    assert.equal(key(links[0], 'Home', { shiftKey: true }), false, 'modified keys are not intercepted')

    const template = parse(source).descriptor.template.content
    assert.match(template, /<details ref="outlineRef" class="post-outline"[^>]*@keydown="onOutlineKeydown"/)
    assert.match(template, /筛选目录标题/)
    assert.match(template, /没有匹配的目录标题/)
    assert.match(template, /本文没有二级或三级标题/)
    assert.match(template, /链接中的章节锚点无效或已不存在/)
    assert.match(template, /@click="recoverMissingAnchor"/)
  } finally { h.unmount() }
})

test('empty article outlines remain explained without hiding valid non-TOC fragments', async () => {
  const h = articleHarness({ fetchPost: async slug => ({
    post: { ...full(slug, ''), content_md: 'Only a paragraph, with no navigable second- or third-level headings.' },
    previous: null, next: null,
  }) })
  const pageTarget = { id: 'related-reading-title', contains: node => node === h.state.pageRef.value }
  const page = { contains: node => node === pageTarget, querySelectorAll: () => [pageTarget] }
  try {
    await h.navigate('no-headings')
    assert.equal(h.state.renderedArticle.value.headings.length, 0)
    h.state.markdownRef.value = { contains: () => false, querySelectorAll: () => [] }
    h.state.pageRef.value = page
    page.querySelectorAll = () => [pageTarget]
    h.elements.set(pageTarget.id, pageTarget)
    h.route.hash = '#related-reading-title'
    await settle()
    assert.equal(h.state.missingAnchor.value, false, 'valid page-level related targets are not misreported as missing')
    h.state.pageRef.value.querySelectorAll = () => []
    h.route.hash = '#paragraph-anchor'
    await settle()
    assert.equal(h.state.missingAnchor.value, true, 'an absent body paragraph fragment is surfaced even without TOC headings')
  } finally { h.unmount() }
})

test('stale and malformed fragments recover by clearing only the hash and preserving route context', async () => {
  const h = articleHarness({ fetchPost: async slug => response(slug, null, null, '') })
  const titleFocus = []
  const title = { focus: options => titleFocus.push(options) }
  const button = {}
  try {
    await h.navigate('essay')
    const body = { contains: () => false, querySelectorAll: () => [] }
    h.state.markdownRef.value = body
    h.state.pageRef.value = vue.markRaw({ contains: () => false, querySelectorAll: () => [] })
    h.state.titleRef.value = title
    h.route.query = { find: 'literal phrase', tag: 'Notes', keep: 'yes' }
    h.route.hash = '#old-section'
    await settle()
    assert.equal(h.state.missingAnchor.value, true)
    h.document.activeElement = button
    await h.state.recoverMissingAnchor({ currentTarget: button })
    assert.equal(h.route.hash, '')
    assert.equal(h.route.path, '/blog/essay')
    assert.deepEqual(JSON.parse(JSON.stringify(h.route.query)), { find: 'literal phrase', tag: 'Notes', keep: 'yes' })
    assert.equal(h.state.articleFind.value, 'literal phrase')
    assert.deepEqual(JSON.parse(JSON.stringify(h.replacements[0].value)), {
      path: '/blog/essay', query: { find: 'literal phrase', tag: 'Notes', keep: 'yes' }, hash: '',
    })
    assert.equal(h.state.missingAnchor.value, false)
    assert.equal(titleFocus.length, 1, 'keyboard focus moves to a stable article title after the recovery control disappears')

    h.route.hash = '#%E0%A4%A'
    await settle()
    assert.equal(h.state.missingAnchor.value, true, 'malformed percent encoding is recoverable')
    await h.state.recoverMissingAnchor({ currentTarget: button })
    assert.equal(h.route.hash, '')
    assert.equal(titleFocus.length, 2)
  } finally { h.unmount() }
})

test('failed fragment recovery is announced, retryable, and stale recovery cannot affect a new article', async () => {
  let fail = true
  const h = articleHarness({ fetchPost: async slug => response(slug, null, null, ''), replaceRoute: async (value, route) => {
    if (fail) throw new Error('navigation failed')
    Object.assign(route, value)
  } })
  const button = {}
  try {
    await h.navigate('essay')
    h.state.markdownRef.value = { contains: () => false, querySelectorAll: () => [] }
    h.state.pageRef.value = vue.markRaw({ contains: () => false, querySelectorAll: () => [] })
    h.route.hash = '#gone'
    await settle()
    await h.state.recoverMissingAnchor({ currentTarget: button })
    assert.equal(h.state.missingAnchor.value, true)
    assert.match(h.state.anchorRecoveryError.value, /暂时无法移除锚点/)
    assert.equal(h.state.anchorRecoveryPending.value, false)

    fail = false
    await h.state.recoverMissingAnchor({ currentTarget: button })
    assert.equal(h.route.hash, '')
    assert.equal(h.state.anchorRecoveryError.value, '')

    const pending = deferred()
    const stale = articleHarness({ fetchPost: async slug => response(slug, null, null, ''), replaceRoute: () => pending.promise })
    try {
      await stale.navigate('old')
      stale.state.markdownRef.value = { contains: () => false, querySelectorAll: () => [] }
      stale.state.pageRef.value = vue.markRaw({ contains: () => false, querySelectorAll: () => [] })
      stale.route.hash = '#gone'
      await settle()
      const recovery = stale.state.recoverMissingAnchor({ currentTarget: button })
      assert.equal(stale.state.anchorRecoveryPending.value, true)
      await stale.navigate('new')
      assert.equal(stale.state.anchorRecoveryPending.value, false, 'new article loading invalidates the old recovery state')
      pending.reject(new Error('superseded navigation'))
      await recovery
      assert.equal(stale.state.anchorRecoveryError.value, '')
      assert.equal(stale.state.post.value.slug, 'new')
    } finally { stale.unmount() }
  } finally { h.unmount() }
})

function installAnchorTargets(h, ids = ['first', 'second']) {
  const targets = ids.map(id => vue.markRaw({
    id, tagName: 'H2', isConnected: true, classList: { add: noop, remove: noop },
    getBoundingClientRect: () => ({ top: 100 }), contains: () => false,
    focus() { h.document.activeElement = this; this.focusCount++ }, focusCount: 0,
    scrollIntoView: noop,
  }))
  const links = targets.map(target => vue.markRaw({
    getAttribute: () => `#${encodeURIComponent(target.id)}`, closest() { return this },
    focus() { h.document.activeElement = this },
  }))
  h.state.markdownRef.value = vue.markRaw({
    getBoundingClientRect: () => ({ top: 0, height: 1000 }),
    contains: target => targets.includes(target),
    querySelectorAll: selector => selector === 'h2[id], h3[id]' ? targets : [],
  })
  h.state.pageRef.value = vue.markRaw({ contains: target => targets.includes(target), querySelectorAll: () => targets })
  h.state.outlineRef.value = vue.markRaw({ open: true })
  for (const target of targets) h.elements.set(target.id, target)
  const click = index => h.state.onHeadingLink({
    button: 0, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false,
    target: links[index], preventDefault: noop,
  })
  return { targets, links, click }
}

test('TOC routing failures preserve context, announce a retry and restore only its own hidden focus', async () => {
  let mode = 'reject'
  const h = articleHarness({ fetchPost: async slug => response(slug, null, null, ''), mobile: true,
    replaceRoute: async (value, route) => {
      if (mode === 'reject') throw new Error('offline')
      if (mode === 'success') Object.assign(route, value)
    },
  })
  try {
    await h.navigate('essay')
    const { targets, links, click } = installAnchorTargets(h)
    h.route.query = { find: '正文', keep: ['one', 'two'] }
    h.document.activeElement = links[0]
    await settle()
    await click(0)
    assert.equal(h.route.hash, '')
    assert.match(h.state.anchorNavigationError.value, /章节定位暂时失败/)
    assert.equal(h.state.outlineRef.value.open, true)
    assert.equal(h.document.activeElement, links[0])
    assert.equal(targets[0].focusCount, 0)
    mode = 'cancel'
    await click(0)
    assert.match(h.state.anchorNavigationError.value, /章节定位暂时失败/, 'resolved but aborted router navigation is also retryable')
    mode = 'success'
    await click(0)
    assert.equal(h.state.anchorNavigationError.value, '')
    assert.equal(h.route.hash, '#first')
    assert.equal(h.route.query.find, '正文')
    assert.equal(h.route.query.keep.join('|'), 'one|two')
    assert.equal(h.state.outlineRef.value.open, false)
    assert.equal(h.document.activeElement, targets[0])
  } finally { h.unmount() }
})

test('competing TOC requests and article replacement discard late failures without stealing newer focus', async () => {
  const first = deferred()
  let calls = 0
  const h = articleHarness({ fetchPost: async slug => response(slug, null, null, ''), mobile: true,
    replaceRoute: async (value, route) => { if (++calls === 1) return first.promise; Object.assign(route, value) },
  })
  try {
    await h.navigate('essay')
    const { targets, links, click } = installAnchorTargets(h)
    h.document.activeElement = links[0]
    const old = click(0)
    await settle()
    assert.equal(h.replacements.length, 1)
    h.document.activeElement = links[1]
    await click(1)
    assert.equal(h.document.activeElement, targets[1])
    first.reject(new Error('superseded'))
    await old
    assert.equal(h.state.anchorNavigationError.value, '')
    assert.equal(h.route.hash, '#second')
    assert.equal(targets[0].focusCount, 0)
    assert.equal(h.document.activeElement, targets[1])
  } finally { h.unmount() }

  for (const change of ['article', 'focus', 'query', 'hash', 'unmount']) {
    const pending = deferred()
    const g = articleHarness({ fetchPost: async slug => response(slug, null, null, ''),
      replaceRoute: async (value, route) => { await pending.promise; if (change === 'focus') Object.assign(route, value) },
    })
    try {
      await g.navigate('old')
      const { targets, links, click } = installAnchorTargets(g)
      g.document.activeElement = links[0]
      const work = click(0)
      await settle()
      const newerFocus = {}
      if (change === 'article') await g.navigate('new')
      if (change === 'focus') g.document.activeElement = newerFocus
      if (change === 'query') g.route.query = { find: 'newer context' }
      if (change === 'hash') g.route.hash = '#second'
      if (change === 'unmount') g.unmount()
      pending.resolve()
      await work
      assert.equal(g.state.anchorNavigationError.value, '', change)
      assert.equal(targets[0].focusCount, 0, change)
      if (change === 'focus') assert.equal(g.document.activeElement, newerFocus)
    } finally { g.unmount() }
  }
})

test('fragment recovery releases pending state after competing anchors and respects newer focus', async () => {
  for (const change of ['focus', 'hash', 'toc', 'query', 'unmount']) {
    const pending = deferred()
    let calls = 0
    const h = articleHarness({ fetchPost: async slug => response(slug, null, null, ''),
      replaceRoute: async (value, route) => {
        if (++calls === 1) { await pending.promise; if (change === 'focus') Object.assign(route, value) }
        else Object.assign(route, value)
      },
    })
    let titleFocus = 0
    try {
      await h.navigate('essay')
      const { click } = installAnchorTargets(h)
      h.state.titleRef.value = { focus: () => { titleFocus++ } }
      h.route.hash = '#gone'
      await settle()
      const button = {}
      h.document.activeElement = button
      const work = h.state.recoverMissingAnchor({ currentTarget: button })
      await settle()
      assert.equal(h.state.anchorRecoveryPending.value, true)
      const newerFocus = {}
      if (change === 'focus') h.document.activeElement = newerFocus
      if (change === 'hash') h.route.hash = '#first'
      if (change === 'toc') await click(1)
      if (change === 'query') h.route.query = { find: 'newer context' }
      if (change === 'unmount') h.unmount()
      pending.resolve()
      await work
      assert.equal(h.state.anchorRecoveryError.value, '', change)
      assert.equal(titleFocus, 0, change)
      assert.equal(h.state.anchorRecoveryPending.value, false, change)
      if (change === 'focus') assert.equal(h.document.activeElement, newerFocus)
    } finally { h.unmount() }
  }
})

test('fragment detection waits for readiness and accepts current targets despite outgoing duplicate IDs', async () => {
  const h = articleHarness({ fetchPost: async slug => response(slug, null, null, '') })
  try {
    await h.navigate('essay')
    const { targets } = installAnchorTargets(h)
    h.elements.set('first', { contains: () => false })
    h.route.hash = '#first'
    await settle()
    assert.equal(h.state.missingAnchor.value, false, 'current page target wins over an outgoing duplicate ID')
    h.route.hash = '#main-content'
    await settle()
    assert.equal(h.state.missingAnchor.value, false)
    h.state.preparingAnchor.value = true
    h.route.hash = '#gone'
    await settle()
    assert.equal(h.state.missingAnchor.value, false, 'image/layout preparation must settle first')
    h.state.preparingAnchor.value = false
    await settle()
    assert.equal(h.state.missingAnchor.value, true)
    h.state.loading.value = true
    await settle()
    assert.equal(h.state.missingAnchor.value, false)
    assert.equal(targets[0].focusCount, 0, 'detection alone never moves focus')
  } finally { h.unmount() }
})

test('heading IDs remain unique and stable for repeated Unicode titles', async () => {
  const h = articleHarness({ fetchPost: async slug => ({
    post: { ...full(slug, ''), content_md: '## 中文 标题\n\n第一段\n\n## 中文 标题\n\n第二段\n\n### 中文 标题\n\n第三段' },
    previous: null, next: null,
  }) })
  try {
    await h.navigate('unicode')
    assert.equal(h.state.renderedArticle.value.headings.map(heading => heading.id).join('|'), '中文-标题|中文-标题-2|中文-标题-3')
    assert.match(h.state.renderedArticle.value.html, /id="中文-标题"/)
    assert.match(h.state.renderedArticle.value.html, /id="中文-标题-2"/)
    assert.match(h.state.renderedArticle.value.html, /id="中文-标题-3"/)
  } finally { h.unmount() }
})

test('optional related discovery tolerates missing tags and reserves its heading id', async () => {
  let summaryCalls = 0
  const h = articleHarness({ fetchPost: async slug => ({
    post: { ...full(slug), tags: undefined, content_md: '## related-reading-title\n\nText' },
    previous: null, next: null,
  }), fetchPosts: async () => { summaryCalls++; throw new Error('unexpected request') } })
  try {
    await h.navigate('legacy')
    assert.equal(summaryCalls, 0)
    assert.equal(h.state.post.value.slug, 'legacy')
    assert.equal(h.state.relatedError.value, false)
    assert.equal(h.state.renderedArticle.value.headings[0].id, 'related-reading-title-2')
  } finally { h.unmount() }
})

test('image captions escape markup while preserving image dimensions and keyboard semantics', async () => {
  const h = articleHarness({ fetchPost: async slug => ({
    post: { ...full(slug, ''), content_md: '![<img src=x onerror=alert(1)>](https://example.com/photo.jpg "tangwz-image-size:640x480")' },
    previous: null, next: null,
  }) })
  try {
    await h.navigate('photos')
    const html = h.state.renderedArticle.value.html
    assert.match(html, /width="640"/)
    assert.match(html, /height="480"/)
    assert.match(html, /loading="lazy"/)
    assert.match(html, /tabindex="0"/)
    assert.match(html, /role="button"/)
    assert.match(html, /class="image-caption" aria-hidden="true">&lt;img/)
    assert.equal((html.match(/<img\b/g) ?? []).length, 1, 'caption text cannot add an image or event handler element')
    assert.doesNotMatch(html, /title="tangwz-image-size:/)
  } finally { h.unmount() }
})

test('unmount aborts article fetches and ignores late completion without scheduling work', async () => {
  const pending = deferred()
  let signal
  const h = articleHarness({ fetchPost: (_slug, value) => { signal = value; return pending.promise } })
  h.mount()
  await h.navigate('pending')
  h.unmount()
  assert.equal(signal.aborted, true)
  assert.equal(h.listeners.size, 0)
  assert.equal(h.frames.size, 0)
  pending.resolve(response('pending', summary('newer'), summary('older')))
  await settle()
  assert.equal(h.state.post.value, null)
  assert.equal(h.state.prevPost.value, null)
  assert.equal(h.state.nextPostNav.value, null)
  assert.deepEqual(h.metadata, [])
  assert.equal(h.frames.size, 0)
})
