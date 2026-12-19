import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import MarkdownIt from 'markdown-it/browser'
import ts from 'typescript'
import * as vue from 'vue'
import { paragraphAnchorId } from '../src/lib/blog-paragraph-anchor.ts'
import { applyMarkdownImageDimensions } from '../src/lib/markdown-image-size.ts'

const source = readFileSync(new URL('../src/views/BlogPostView.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
const compiled = ts.transpileModule(compileScript(descriptor, { id: 'block96-reading-progress' }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const noop = () => {}
const summary = slug => ({ slug, title: slug, tags: '', summary: '', created_at: 1000, updated_at: 1000 })
const post = (slug, content_md) => ({ ...summary(slug), content_md })
const response = article => ({ post: article, previous: null, next: null })

async function settle() {
  await vue.nextTick()
  await new Promise(resolve => setImmediate(resolve))
  await vue.nextTick()
}

function articleHarness(fetchPost) {
  const scope = vue.effectScope()
  const mounted = [], unmounted = []
  const route = vue.reactive({ params: { slug: '' }, path: '/blog/', query: {}, hash: '', fullPath: '/blog/' })
  const body = { contains: () => false }
  const elements = new Map()
  const document = {
    body,
    activeElement: body,
    documentElement: { scrollHeight: 0 },
    fonts: { ready: Promise.resolve() },
    hidden: false,
    getElementById: id => elements.get(id) ?? null,
    querySelector: () => null,
  }
  const window = {
    innerHeight: 800,
    scrollY: 0,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: noop,
    addEventListener: noop,
    removeEventListener: noop,
    setTimeout,
    clearTimeout,
    matchMedia: () => ({ matches: false }),
    scrollTo: noop,
  }
  class ResizeObserver { observe() {} disconnect() {} }
  const imports = {
    'vue-router': { useRoute: () => route, useRouter: () => ({ replace: async () => {} }) },
    'markdown-it/browser': MarkdownIt,
    '@/components/BlogReadingMode.vue': {},
    '@/components/BlogReadingSettings.vue': {},
    '@/components/BlogArticleSearch.vue': {},
    '@/lib/blog-article-search': { articleSearchQuery: value => typeof value === 'string' ? value : '' },
    '@/lib/api': { ApiError: class ApiError extends Error {}, fetchPost, fetchPosts: async () => ({ posts: [], hasMore: false }) },
    '@/lib/markdown-image-size': { applyMarkdownImageDimensions },
    '@/lib/blog-recommendations': { rankLoadedBlogRecommendations: () => [] },
    '@/lib/blog-paragraph-anchor': { paragraphAnchorId },
    '@/lib/blog-reading-memory': { readReadingMemory: () => ({ record: null, sessionOnly: false }), writeReadingMemory: () => false },
    '@/lib/site-metadata': { articleMetadata: () => ({}), errorMetadata: () => ({}) },
    '@/lib/seo': { applyMetadata: noop },
    '@/components/BlogPostTags.vue': {},
    '@/components/BlogBookmarkButton.vue': {},
    '@/components/BlogPostInteractions.vue': {},
    '@/components/BackTop.vue': {},
    '@/components/Lightbox.vue': {},
    '@/components/PageNav.vue': {},
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs: vue.shallowRef(new Set()), sessionOnly: vue.ref(false), toggleBookmark: noop }) },
  }
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    AbortController,
    Date,
    setTimeout,
    clearTimeout,
    document,
    window,
    navigator: {},
    ResizeObserver,
    HTMLElement: class HTMLElement {},
    Node: { DOCUMENT_POSITION_FOLLOWING: 4 },
    require(id) {
      if (id === 'vue') return { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn), onBeforeUnmount: fn => unmounted.push(fn) }
      assert.ok(Object.hasOwn(imports, id), `Missing test dependency: ${id}`)
      return imports[id]
    },
  })
  const state = scope.run(() => module.exports.default.setup({}, { expose: noop }))
  return {
    state,
    route,
    async navigate(slug, content = '开头') {
      route.path = `/blog/${slug}`
      route.fullPath = route.path
      route.params.slug = slug
      await settle()
      // The watcher is immediate, but two ticks are needed for parser/post/related work.
      await settle()
      assert.equal(state.post.value?.slug, slug)
      assert.match(state.renderedArticle.value.html, /开头|正文/)
    },
    unmount() {
      for (const fn of unmounted) fn()
      scope.stop()
    },
  }
}

test('the direct progress summary derives a bounded percentage, section position and remaining estimate', async t => {
  const article = post('progress', '开头\n\n## 第一节\n\n正文一\n\n## 第二节\n\n正文二')
  const h = articleHarness(async () => response(article))
  t.after(() => h.unmount())
  await h.navigate('progress')
  const headings = h.state.renderedArticle.value.headings
  assert.equal(headings.length, 2)
  assert.deepEqual({
    percent: h.state.readingProgressSummary.value.percent,
    section: h.state.readingProgressSummary.value.sectionLabel,
    title: h.state.readingProgressSummary.value.sectionTitle,
    remaining: h.state.readingProgressSummary.value.remainingLabel,
  }, { percent: 0, section: '正文开头', title: '正文开头', remaining: '约还剩 1 分钟' })

  h.state.activeHeadingId.value = headings[0].id
  h.state.progress.value = 0.26
  await vue.nextTick()
  assert.equal(h.state.readingProgressSummary.value.percent, 26)
  assert.equal(h.state.readingProgressSummary.value.sectionLabel, '第 1 / 2 节')
  assert.equal(h.state.readingProgressSummary.value.sectionPositionLabel, '第 1 节，共 2 节')
  assert.equal(h.state.readingProgressSummary.value.sectionTitle, '第一节')
  assert.equal(h.state.readingProgressSummary.value.progressState, 'reading')
  assert.equal(h.state.readingProgressSummary.value.progressStateLabel, '阅读中')
  assert.equal(h.state.readingProgressSummary.value.milestoneLabel, '已读四分之一')
  assert.equal(h.state.readingProgressSummary.value.ariaValueText, '26%；第 1 / 2 节 · 第一节；约还剩 1 分钟；阅读中')
})

test('the summary clamps invalid scroll state, exposes quarter milestones and finishes at zero remaining time', async t => {
  const h = articleHarness(async () => response(post('milestones', '正文\n\n## 一节\n\n更多正文')))
  t.after(() => h.unmount())
  await h.navigate('milestones')
  const summary = () => h.state.readingProgressSummary.value
  h.state.progress.value = -4
  await vue.nextTick()
  assert.equal(summary().percent, 0)
  assert.equal(summary().milestone, 0)
  for (const invalid of [NaN, Infinity, -Infinity]) {
    h.state.progress.value = invalid
    await vue.nextTick()
    assert.equal(summary().percent, 0)
    assert.equal(summary().milestone, 0)
  }
  for (const [ratio, percent, milestone] of [[0.2499, 24, 0], [0.4999, 49, 25], [0.7499, 74, 50], [0.9999, 99, 75]]) {
    h.state.progress.value = ratio
    await vue.nextTick()
    assert.equal(summary().percent, percent)
    assert.equal(summary().milestone, milestone)
    assert.equal(summary().isComplete, false)
    assert.notEqual(summary().progressState, 'complete')
    assert.notEqual(summary().milestoneLabel, '全文完成')
    assert.ok(summary().remainingMinutes > 0)
  }
  h.state.progress.value = 0.25
  await vue.nextTick()
  assert.equal(summary().percent, 25)
  assert.equal(summary().milestone, 25)
  h.state.progress.value = 0.51
  await vue.nextTick()
  assert.equal(summary().percent, 51)
  assert.equal(summary().milestone, 50)
  h.state.progress.value = 4
  await vue.nextTick()
  assert.equal(summary().percent, 100)
  assert.equal(summary().milestone, 100)
  assert.equal(summary().remainingMinutes, 0)
  assert.equal(summary().remainingLabel, '已读完')
  assert.equal(summary().progressState, 'complete')
  assert.equal(summary().progressStateLabel, '已读完')
  assert.equal(summary().milestoneLabel, '全文完成')
})

test('section titles in status text remove formatting controls and unpaired surrogates without changing heading identity', async t => {
  const h = articleHarness(async () => response(post('labels', '正文\n\n## First\tSecond​\ud800\n\ntext')))
  t.after(() => h.unmount())
  await h.navigate('labels')
  const heading = h.state.renderedArticle.value.headings[0]
  h.state.activeHeadingId.value = heading.id
  h.state.progress.value = 0.5
  await vue.nextTick()
  const state = h.state.readingProgressSummary.value
  assert.equal(state.sectionTitle, 'First Second')
  assert.equal(state.sectionLabel, '第 1 / 1 节')
  assert.equal(state.ariaValueText.includes('\ud800'), false)
  assert.equal(state.ariaValueText.includes('​'), false)
  assert.equal(heading.id.length > 0, true)
})

test('live status announces only a section change or a forward quarter milestone, never every scroll tick', async t => {
  const article = post('announcements', '正文\n\n## 第一节\n\n一\n\n## 第二节\n\n二')
  const h = articleHarness(async () => response(article))
  t.after(() => h.unmount())
  await h.navigate('announcements')
  const headings = h.state.renderedArticle.value.headings
  const message = () => h.state.readingProgressAnnouncement.value
  assert.equal(message(), '')
  h.state.activeHeadingId.value = headings[0].id
  await vue.nextTick()
  assert.match(message(), /当前章节为“第一节”/)
  const first = message()
  h.state.progress.value = 0.01
  await vue.nextTick()
  assert.equal(message(), first)
  h.state.progress.value = 0.26
  await vue.nextTick()
  assert.match(message(), /文章已读 26%/)
  const quarter = message()
  h.state.progress.value = 0.27
  await vue.nextTick()
  assert.equal(message(), quarter)
  h.state.activeHeadingId.value = headings[1].id
  await vue.nextTick()
  assert.match(message(), /当前章节为“第二节”/)
  const second = message()
  h.state.progress.value = 0.24
  await vue.nextTick()
  assert.equal(message(), second)
  h.state.progress.value = 0.9999
  await vue.nextTick()
  assert.match(message(), /文章已读 99%/)
  assert.doesNotMatch(message(), /全文完成/)
  h.state.progress.value = 1
  await vue.nextTick()
  assert.match(message(), /文章已读 100%.*全文完成.*已读完/)
})

test('navigation replacement clears the old live announcement and keeps the feature ephemeral', async t => {
  const h = articleHarness(async slug => response(post(slug, `正文\n\n## ${slug} 标题\n\n内容`)))
  t.after(() => h.unmount())
  await h.navigate('first')
  h.state.activeHeadingId.value = h.state.renderedArticle.value.headings[0].id
  await vue.nextTick()
  assert.match(h.state.readingProgressAnnouncement.value, /first 标题/)
  await h.navigate('second')
  assert.equal(h.state.readingProgressAnnouncement.value, '')
  const featureSource = source.slice(source.indexOf('// The fixed bar'), source.indexOf('</script>'))
  assert.doesNotMatch(featureSource, /localStorage|sessionStorage|fetch\(/)
  assert.doesNotMatch(source, /<section[^>]+class="reading-progress-summary"/)
})

test('the compact summary is semantic, not another visitor tool panel, and remains hidden in print', () => {
  const template = descriptor.template.content
  assert.match(template, /class="reading-progress-summary"[\s\S]*:aria-labelledby="readingProgressTitleId"/)
  assert.match(template, /class="reading-progress-meter"\s+role="progressbar"\s+:aria-labelledby="readingProgressTitleId"/)
  assert.match(template, /:aria-valuetext="readingProgressSummary\.ariaValueText"/)
  assert.match(source, /reading-progress-announcement.*role="status" aria-live="polite"/)
  assert.match(source, /@media print \{\s*\.reading-progress-summary \{ display: none; \}/)
  assert.doesNotMatch(template, /<button[^>]+reading-progress/)
  assert.doesNotMatch(source, /readingProgressSummary.*(defineAsyncComponent|import\()/)
})
