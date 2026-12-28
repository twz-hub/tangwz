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
function articleHarness({ fetchPost, fetchPosts = async () => ({ posts: [], hasMore: false }), mobile = false }) {
  const scope = vue.effectScope()
  const mounted = [], unmounted = [], metadata = [], frames = new Map(), listeners = new Map(), observers = []
  const elements = new Map()
  const replacements = []
  let frameId = 0
  let exposedState
  const route = vue.reactive({ params: { slug: '' }, path: '/blog/', query: {}, hash: '' })
  const body = { contains: target => target?.parentElement === body }
  const document = { body, activeElement: body, documentElement: { scrollHeight: 10000 }, getElementById: id => elements.get(id) ?? null }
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

test('formatted image captions and buttons use the same plain text as the alt attribute', async () => {
  const h = articleHarness({ fetchPost: async slug => ({
    post: { ...full(slug, ''), content_md: '![**Rock** &amp; "Roll"](https://example.invalid/photo.jpg)\n\n![](https://example.invalid/decorative.jpg)' },
    previous: null, next: null,
  }) })
  try {
    await h.navigate('photos')
    const html = h.state.renderedArticle.value.html
    assert.match(html, /alt="Rock &amp; &quot;Roll&quot;"/)
    assert.match(html, /aria-label="查看图片：Rock &amp; &quot;Roll&quot;"/)
    assert.match(html, /class="image-caption" aria-hidden="true">Rock &amp; &quot;Roll&quot;<\/span>/)
    assert.match(html, /alt=""[^>]+aria-label="查看图片：文章图片"/)
    assert.equal((html.match(/class="image-caption"/g) ?? []).length, 1)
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
