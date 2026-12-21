import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import { renderToString } from '@vue/server-renderer'
import ts from 'typescript'
import * as vue from 'vue'
import MarkdownIt from 'markdown-it/browser'
import { paragraphAnchorId } from '../src/lib/blog-paragraph-anchor.ts'
import { applyMarkdownImageDimensions } from '../src/lib/markdown-image-size.ts'
import { extractRenderedProse } from '../src/lib/blog-read-aloud.ts'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const componentSource = read('src/components/BlogReadAloud.vue')
const articleSource = read('src/views/BlogPostView.vue')
const transpile = text => ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
const compile = (text, inlineTemplate = true) => transpile(compileScript(parse(text).descriptor, { id: 'stage8', inlineTemplate }).content)

function attach(parent, children) {
  parent.firstChild = children[0] ?? null
  children.forEach((child, index) => {
    child.parentNode = parent
    child.nextSibling = children[index + 1] ?? null
  })
  return parent
}
function text(value) { return { nodeType: 3, textContent: value, parentNode: null, nextSibling: null } }
function element(tag, children = [], excluded = '') {
  const node = { nodeType: 1, tagName: tag, firstChild: null, parentNode: null, nextSibling: null,
    matches: selector => Boolean(excluded && selector.includes(excluded)) }
  return attach(node, children)
}
function body(children) {
  const root = { nodeType: 1, tagName: 'ARTICLE', isConnected: true, parentNode: null, nextSibling: null,
    matches: () => false }
  return attach(root, children)
}
function link(root, children) {
  // Attach helpers for the long linked-node chain used by the traversal budget case.
  let previous = null
  root.firstChild = children[0] ?? null
  for (const child of children) {
    child.parentNode = root
    if (previous) previous.nextSibling = child
    previous = child
  }
  if (previous) previous.nextSibling = null
  return root
}
function cp(value) { return Array.from(value).length }

function evaluate(code, globals, imports) {
  const module = { exports: {} }
  vm.runInNewContext(code, { ...globals, module, exports: module.exports, require(id) {
    assert.ok(Object.hasOwn(imports, id), `Unexpected dependency ${id}`)
    return imports[id]
  } })
  return module.exports
}
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
async function settle() { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }

function speechHarness({ supported = true, brokenBody = false } = {}) {
  const mounted = [], unmounted = [], utterances = [], calls = { cancel: 0, pause: 0, resume: 0, speak: 0, add: 0, remove: 0 }
  class Utterance {
    constructor(value) { this.text = value; this.onend = null; this.onerror = null; this.rate = 1; this.lang = ''; this.voice = undefined }
  }
  const listeners = new Map()
  const synth = {
    getVoices: () => [{ voiceURI: 'urn:local-chinese', name: 'Local Chinese', lang: 'zh-CN', localService: true }],
    addEventListener(name, handler) { calls.add++; listeners.set(name, handler) },
    removeEventListener(name, handler) { calls.remove++; if (listeners.get(name) === handler) listeners.delete(name) },
    cancel() { calls.cancel++ }, pause() { calls.pause++ }, resume() { calls.resume++ },
    speak(item) { calls.speak++; utterances.push(item) },
  }
  const child = brokenBody ? null : element('P', [text('第一句。第二句。'), element('CODE', [text('不应朗读')], 'code')])
  const article = body(child ? [child, element('FIGURE', [element('FIGCAPTION', [text('图片说明不重复朗读')])], 'figure'), element('P', [text('正文结束。')])] : [])
  if (brokenBody) Object.defineProperty(article, 'firstChild', { get() { throw new Error('DOM access failed') } })
  const window = supported ? { speechSynthesis: synth, SpeechSynthesisUtterance: Utterance } : {}
  const imports = {
    vue: { ...vue, onMounted: fn => mounted.push(fn), onBeforeUnmount: fn => unmounted.push(fn), useId: () => 'read-aloud-test' },
    '@/lib/blog-read-aloud': { extractRenderedProse },
  }
  const component = evaluate(compile(componentSource, false), { window }, imports).default
  const props = vue.shallowReactive({ slug: 'essay', body: article, content: 'markdown-v1' })
  const scope = vue.effectScope()
  const state = scope.run(() => component.setup(props, { expose() {} }))
  let stopped = false
  return { calls, component, article, listeners, props, state, utterances,
    mount() { mounted.forEach(fn => fn()) },
    stop() { if (stopped) return; stopped = true; unmounted.forEach(fn => fn()); scope.stop() },
  }
}

test('rendered-prose extraction omits code and image/caption subtrees while keeping linked prose and Unicode intact', () => {
  const article = body([
    element('H2', [text('标题 😀')]),
    element('P', [text('正文😀。'), element('CODE', [text('secret code')], 'code'), text('链接文字！')]),
    element('FIGURE', [element('IMG', [text('alt secret')]), element('FIGCAPTION', [text('caption secret')])], 'figure'),
    element('PRE', [element('CODE', [text('block secret')], 'code')], 'pre'),
  ])
  const result = extractRenderedProse(article)
  const output = result.chunks.join(' ')
  assert.match(output, /标题 😀/)
  assert.match(output, /正文😀。 链接文字！/)
  assert.doesNotMatch(output, /secret|caption|alt/)
  assert.equal(result.truncated, false)
  for (const chunk of result.chunks) assert.equal(cp(chunk), Array.from(chunk).length, 'chunks iterate as complete Unicode code points')
})

test('extraction enforces code-point, chunk-count and visited-node limits', () => {
  const huge = extractRenderedProse(body([element('P', [text('😀'.repeat(24_500))])]))
  assert.equal(huge.truncated, true)
  assert.ok(huge.chunks.length <= 120)
  assert.ok(huge.chunks.reduce((sum, chunk) => sum + cp(chunk), 0) <= 24_000)
  for (const chunk of huge.chunks) assert.doesNotMatch(chunk, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u)

  const manyParts = extractRenderedProse(body([element('P', [text('句。'.repeat(300))])]))
  assert.equal(manyParts.truncated, true)
  assert.equal(manyParts.chunks.length, 120)

  const linked = link({ nodeType: 1, tagName: 'ARTICLE', isConnected: true, parentNode: null, matches: () => false }, Array.from({ length: 20_010 }, () => text('x')))
  const bounded = extractRenderedProse(linked)
  assert.equal(bounded.truncated, true)
  assert.ok(bounded.chunks.reduce((sum, chunk) => sum + cp(chunk), 0) <= 20_000)
})

test('compiled speech component is inert until play and sequences, pauses, resumes and cancels stale utterance events', async () => {
  const h = speechHarness()
  try {
    h.mount()
    assert.equal(h.state.supported.value, true)
    assert.equal(h.calls.speak, 0, 'mounting never starts speech')
    assert.equal(h.calls.cancel, 0, 'mounting never cancels unrelated speech')
    assert.equal(h.listeners.has('voiceschanged'), true)

    h.state.play()
    assert.equal(h.calls.speak, 1)
    assert.match(h.utterances[0].text, /第一句/)
    assert.doesNotMatch(h.utterances[0].text, /不应朗读|图片说明/)
    assert.equal(h.utterances[0].lang, 'zh-CN')
    assert.equal(h.utterances[0].rate, 1)

    h.state.pauseOrResume()
    assert.equal(h.state.status.value, 'paused')
    assert.equal(h.calls.pause, 1)
    const first = h.utterances[0]
    first.onend()
    assert.equal(h.calls.speak, 1, 'no next utterance is queued while paused')
    h.state.pauseOrResume()
    assert.equal(h.state.status.value, 'playing')
    assert.equal(h.calls.resume, 2)
    assert.equal(h.calls.speak, 2)
    assert.match(h.utterances[1].text, /第二句/)

    const stale = h.utterances[1]
    h.state.stop('stopped')
    stale.onend()
    stale.onerror()
    assert.equal(h.calls.speak, 2)
    assert.equal(h.state.status.value, 'idle')
    assert.equal(h.state.notice.value, 'stopped')

    h.state.play()
    assert.equal(h.calls.speak, 3)
    h.props.content = 'markdown-v2'
    await settle()
    const replaced = h.utterances[2]
    assert.equal(h.state.status.value, 'idle', 'body replacement cancels active speech synchronously')
    replaced.onend()
    assert.equal(h.calls.speak, 3)
  } finally { h.stop() }
  assert.equal(h.listeners.has('voiceschanged'), false)
  assert.equal(h.calls.remove, 1)
})

test('compiled speech component handles extraction failures, unsupported APIs and unmount cancellation', () => {
  const broken = speechHarness({ brokenBody: true })
  try {
    broken.mount()
    broken.state.play()
    assert.match(broken.state.notice.value, /无法读取正文/)
    assert.equal(broken.calls.speak, 0)
  } finally { broken.stop() }

  const unsupported = speechHarness({ supported: false })
  try {
    unsupported.mount()
    assert.equal(unsupported.state.supported.value, false)
    unsupported.state.play()
    assert.equal(unsupported.calls.speak, 0)
  } finally { unsupported.stop() }

  const unmounting = speechHarness()
  unmounting.mount()
  unmounting.state.play()
  assert.equal(unmounting.calls.speak, 1)
  const stale = unmounting.utterances[0]
  unmounting.stop()
  const count = unmounting.calls.speak
  stale.onend()
  stale.onerror()
  assert.equal(unmounting.calls.speak, count)
  assert.equal(unmounting.calls.cancel, 2, 'explicit playback and unmount both cancel only owned speech')
})

test('active readers can seek by segment, while keyboard-style seeking preserves pause and invalid values', () => {
  const h = speechHarness()
  try {
    h.mount()
    h.state.play()
    const first = h.utterances[0]
    h.state.seek({ target: { value: '1' } })
    assert.equal(h.calls.cancel, 2, 'seeking cancels only the currently owned utterance')
    assert.equal(h.calls.speak, 2)
    assert.match(h.utterances[1].text, /第二句/)
    first.onend()
    assert.equal(h.calls.speak, 2, 'stale completion cannot advance after seeking')
    assert.equal(h.state.position.value, 1)

    h.state.pauseOrResume()
    const duringPause = h.calls.speak
    h.state.seek({ target: { value: '0' } })
    assert.equal(h.calls.speak, duringPause, 'seeking while paused does not restart speech')
    assert.equal(h.state.status.value, 'paused')
    h.state.pauseOrResume()
    assert.equal(h.calls.speak, duringPause + 1)
    assert.match(h.utterances.at(-1).text, /第一句/)
    h.state.seek({ target: { value: '99' } })
    assert.equal(h.state.position.value, 0, 'out-of-range values are ignored')
  } finally { h.stop() }
})

test('compiled speech handles engine failure, slug/body replacement, voices updates, voice/rate and IME Escape controls', () => {
  const h = speechHarness()
  try {
    h.mount()
    h.state.selectVoice(h.state.voices.value[0].identity)
    h.state.rate.value = 1.25
    h.state.play()
    assert.equal(h.utterances[0].voice.name, 'Local Chinese')
    assert.equal(h.utterances[0].rate, 1.25)
    h.utterances[0].onerror({ error: 'not-allowed' })
    assert.equal(h.state.status.value, 'idle')
    assert.match(h.state.notice.value, /未能朗读/)
    h.state.play()
    h.props.slug = 'other'
    assert.equal(h.state.status.value, 'idle')
    h.state.play()
    h.props.body = body([element('P', [text('replacement')])])
    assert.equal(h.state.status.value, 'idle')
    h.listeners.get('voiceschanged')()
    let prevented = 0, stopped = 0, focused = 0
    h.state.playButton.value = { focus() { focused++ } }
    h.state.play()
    h.state.onKeydown({ key: 'Enter', isComposing: true, preventDefault() { prevented++ }, stopPropagation() { stopped++ } })
    assert.equal(h.state.status.value, 'playing')
    assert.equal(prevented, 1); assert.equal(stopped, 1)
    h.state.onKeydown({ key: 'Escape', target: { closest: () => null }, preventDefault() { prevented++ } })
    assert.equal(h.state.status.value, 'idle')
    assert.equal(focused, 1)
  } finally { h.stop() }
})

function articleHarness(loadPanel) {
  const unmounted = [], noop = () => {}, frames = new Map()
  const route = vue.reactive({ params: { slug: '' }, path: '/blog/', fullPath: '/blog/', query: {}, hash: '' })
  const imports = {
    vue: { ...vue, onMounted: noop, onUnmounted: fn => unmounted.push(fn) },
    'vue-router': { useRoute: () => route, useRouter: () => ({ replace: noop }) },
    'markdown-it/browser': MarkdownIt,
    '@/lib/api': { ApiError: class extends Error {}, fetchPost: async slug => ({ post: { slug, title: slug, tags: '', created_at: 1, content_md: '' }, previous: null, next: null }) },
    '@/lib/markdown-image-size': { applyMarkdownImageDimensions },
    '@/lib/blog-recommendations': { rankLoadedBlogRecommendations: () => [] },
    '@/lib/blog-paragraph-anchor': { paragraphAnchorId },
    '@/lib/blog-reading-memory': { readReadingMemory: () => ({ record: null, sessionOnly: false }), writeReadingMemory: () => false },
    '@/lib/site-metadata': { articleMetadata: noop, errorMetadata: noop }, '@/lib/seo': { applyMetadata: noop },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs: vue.ref(new Set()), sessionOnly: vue.ref(false), toggleBookmark: noop }) },
    ...Object.fromEntries(['BlogReadingSettings', 'BlogArticleSearch', 'BlogReadingMode', 'BlogPostTags', 'BlogBookmarkButton', 'BackTop', 'BlogPostInteractions', 'PageNav', 'Lightbox'].map(name => [`@/components/${name}.vue`, {}])),
  }
  const compiled = compile(articleSource, false).replace(/Promise\.resolve\(\)\.then\(\(\) => __importStar\(require\('@\/components\/BlogReadAloud\.vue'\)\)\)/, '__loadPanel()')
  assert.ok(compiled.includes('__loadPanel()'))
  const window = { clearTimeout: noop, removeEventListener: noop, requestAnimationFrame: fn => { frames.set(1, fn); return 1 }, cancelAnimationFrame: id => frames.delete(id) }
  const component = evaluate(compiled, { AbortController, window, __loadPanel: loadPanel }, imports).default
  const scope = vue.effectScope(), state = scope.run(() => component.setup({}, { expose: noop }))
  let disposed = false
  return { state, async navigate(slug) { route.params.slug = slug; await settle() }, stop() { if (disposed) return; disposed = true; unmounted.forEach(fn => fn()); scope.stop() } }
}

test('compiled article imports read-aloud only on explicit action, retries failures and discards stale loader completions', async () => {
  let calls = 0
  const h = articleHarness(async () => { if (++calls === 1) throw new Error('missing chunk'); return { default: { name: 'SpeechPanel' } } })
  try {
    await h.navigate('essay')
    assert.equal(calls, 0)
    await h.state.openReadAloud()
    assert.match(h.state.readAloudError.value, /重试/)
    await h.state.openReadAloud()
    assert.equal(h.state.readAloudOpen.value, true)
    await h.navigate('other')
    assert.equal(h.state.readAloudOpen.value, false)
    await h.state.openReadAloud()
    assert.equal(calls, 2, 'loaded module reused only on another explicit action')
  } finally { h.stop() }
  for (const change of ['slug', 'unmount']) {
    const deferredPanel = deferred(), pending = articleHarness(() => deferredPanel.promise)
    try {
      await pending.navigate('essay')
      const open = pending.state.openReadAloud()
      if (change === 'slug') await pending.navigate('replacement'); else pending.stop()
      deferredPanel.resolve({ default: { name: 'Stale' } })
      await open
      assert.equal(pending.state.readAloudOpen.value, false)
      assert.equal(pending.state.readAloudPanel.value, undefined)
    } finally { pending.stop() }
  }
})

test('compiled Vue renders an accessible unsupported message and 44px controls; IME and bounded-chunk safeguards remain explicit', async () => {
  const component = evaluate(compile(componentSource), { window: {} }, {
    vue,
    '@/lib/blog-read-aloud': { extractRenderedProse },
  }).default
  const html = await renderToString(vue.createSSRApp(component, { slug: 'essay', body: null, content: '' }))
  assert.match(html, /aria-label="文章朗读"/)
  assert.match(html, /role="status"/)
  assert.match(html, /当前浏览器不支持语音朗读/)
  assert.match(componentSource, /min-height:\s*44px/)
  assert.match(componentSource, /type="range"[^\n]*@input="seek"/)
  assert.match(componentSource, /朗读段落 \{\{ position \+ 1 \}\} \/ \{\{ total \}\}（可拖动或用方向键跳段）/)
  assert.match(componentSource, /event\.isComposing \|\| event\.keyCode === 229/)
  assert.match(componentSource, /event\.stopPropagation\(\)/)
  assert.match(articleSource, /import\('\@\/components\/BlogReadAloud\.vue'\)/)
  assert.doesNotMatch(articleSource, /^import\s+.*BlogReadAloud/m)
  assert.match(articleSource, /readAloudOpen\.value = false/)
})
