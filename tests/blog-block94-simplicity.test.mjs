import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import vm from 'node:vm'
import ts from 'typescript'
import * as vue from 'vue'

const noop = () => {}
const settle = async () => { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

function evaluateScript(source, imports, globals = {}) {
  const module = { exports: {} }
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  } }).outputText
  vm.runInNewContext(code, { module, exports: module.exports, ...globals, require(id) {
    assert.ok(Object.hasOwn(imports, id), `Unexpected import ${id}`)
    return imports[id]
  } })
  return module.exports
}

const listSource = readFileSync(new URL('../src/views/BlogListView.vue', import.meta.url), 'utf8')
const postSource = readFileSync(new URL('../src/views/BlogPostView.vue', import.meta.url), 'utf8')
const disclosureSource = readFileSync(new URL('../src/components/BlogToolDisclosure.vue', import.meta.url), 'utf8')

function templateOf(source, filename) {
  const descriptor = parse(source).descriptor
  const script = compileScript(descriptor, { id: filename }).content
  const output = compileTemplate({
    source: descriptor.template.content,
    filename,
    id: filename,
    compilerOptions: { bindingMetadata: compileScript(descriptor, { id: `${filename}-bindings` }).bindings },
  })
  assert.deepEqual(output.errors, [], `${filename} template compiles`)
  return { template: descriptor.template.content, script, style: descriptor.styles.map(item => item.content).join('\n') }
}

test('visitor blog list puts optional local tools behind one secondary disclosure', () => {
  const { template } = templateOf(listSource, 'BlogListView.vue')
  assert.match(listSource, /const listToolsOpen = ref\(false\)/)
  assert.match(listSource, /function closeListTools\(\): void/)
  assert.match(listSource, /listToolRevision\+\+/)
  assert.match(template, /<details ref="listTools"[^>]+visitor-tools-disclosure/)
  assert.match(template, /<summary>更多本机工具与站点信息<\/summary>/)
  assert.match(template, /搜索、筛选、收藏和阅读文章无需打开此处/)
  assert.match(template, /<BlogSearchOptions v-if="optionsOpen"/)
  assert.match(template, /<BlogReadingQueue v-if="queueOpen"/)
  assert.match(template, /<component :is="archivePanel" v-if="archivePanel"/)
  assert.match(template, /<BlogListInfo v-if="infoOpen"/)
  assert.equal((template.match(/<summary>更多本机工具与站点信息<\/summary>/g) ?? []).length, 1)
  assert.equal((template.match(/<BlogListInfo v-if="infoOpen"/g) ?? []).length, 1)
  assert.match(listSource, /if \(!summary \|\| summary\.parentElement !== event\.currentTarget\) return/)
  assert.match(listSource, /if \(target\?\.closest\('details'\) !== event\.currentTarget\) return/)
  assert.match(listSource, /reportPanel\.value = undefined/)
  assert.match(listSource, /archivePanel\.value = undefined/)
})

test('blog list preserves visitor discovery and the owner entry without adding CRUD controls', () => {
  const { template } = templateOf(listSource, 'BlogListView.vue')
  assert.match(template, /placeholder="搜索标题、摘要、标签或作者…"/)
  assert.match(template, /class="post-list"/)
  assert.match(template, /class="read-post"/)
  assert.match(template, /class="icon-btn filter-toggle"/)
  assert.match(template, /to="\/admin" aria-label="管理"/)
  assert.doesNotMatch(template, /编辑文章|发布文章|删除文章/)
  assert.match(listSource, /<p id="blog-discovery-scope" class="discovery-note" role="status">\{\{ discoveryScope \}\}<\/p>/)
})

test('article tools use one explicit lazy disclosure and keep reading essentials outside it', () => {
  const { template } = templateOf(postSource, 'BlogPostView.vue')
  assert.match(postSource, /const BlogToolDisclosure = defineAsyncComponent\(\(\) => import\('@\/components\/BlogToolDisclosure\.vue'\)\)/)
  assert.match(template, /<BlogReadingSettings[\s\S]*?<BlogReadingMode[\s\S]*?<BlogToolDisclosure/)
  assert.match(template, /label="更多阅读工具与本机笔记"/)
  assert.match(template, /scope="正文、目录和收藏可直接使用；这里的工具只在当前浏览器按需加载/)
  assert.match(template, /@open="openReadingTools"/)
  assert.match(template, /@close="closeReadingTools"/)
  assert.match(template, /<aside class="reading-memory"/)
  assert.match(template, /<details v-if="renderedArticle\.headings\.length" ref="outlineRef"/)
  assert.match(template, /v-html="renderedArticle\.html"/)
  assert.equal((template.match(/<BlogToolDisclosure/g) ?? []).length, 1)
  assert.equal((template.match(/<div class="paragraph-tools">/g) ?? []).length, 1)
  assert.equal((template.match(/class="interaction-entry"/g) ?? []).length, 1)
  assert.match(postSource, /function openReadingTools\(\): void/)
  assert.match(postSource, /function closeReadingTools\(\): void/)
  assert.match(postSource, /articleToolRevision\s*\+=\s*1/)
  assert.match(postSource, /revision !== readingToolsRevision/)
  assert.match(template, /@focus-reading="closeReadingTools"/)
  assert.match(postSource, /shareCardOpen\.value = false/)
  assert.match(postSource, /interactionsActivated\.value = false/)
})

test('closing article tools clears open local panels and their loading/error state', () => {
  const start = postSource.indexOf('function closeReadingTools(): void')
  const end = postSource.indexOf('\n}\nconst shareMetadata', start)
  assert.ok(start >= 0 && end > start)
  const body = postSource.slice(start, end)
  for (const statement of [
    'readingToolsOpen.value = false',
    'articleTool.value = null',
    'readingToolsRevision++',
    'articleToolLoading.value = false',
    "articleToolError.value = ''",
    'paragraphPanelOpen.value = false',
    'paragraphPanelLoading.value = false',
    "paragraphPanelError.value = ''",
    'readAloudOpen.value = false',
    'readAloudLoading.value = false',
    "readAloudError.value = ''",
    'shareCardOpen.value = false',
    'shareCardLoading.value = false',
    "shareCardError.value = ''",
    'interactionsOpen.value = false',
    'interactionsActivated.value = false',
    'interactionsLoading.value = false',
    "interactionsError.value = ''",
  ]) assert.match(body, new RegExp(statement.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), statement)
})

test('disclosure component owns focus, Escape and lifecycle boundaries without loading a tool itself', () => {
  const { template, script, style } = templateOf(disclosureSource, 'BlogToolDisclosure.vue')
  assert.match(template, /<details ref="details" class="blog-tool-disclosure" @toggle="reconcile" @keydown="escape">/)
  assert.match(template, /@click="activate"/)
  assert.match(template, /v-if="expanded"/)
  assert.match(template, /收起工具，回到正文/)
  assert.match(template, /@click="returnToReading"/)
  assert.match(template, /收起阅读工具/)
  assert.match(disclosureSource, /emit\('focusReading'\)/)
  assert.match(disclosureSource, /defineEmits<\{ open: \[\]; close: \[\]; focusReading: \[\] \}>\(\)/)
  assert.match(disclosureSource, /event\.isComposing \|\| event\.keyCode === 229/)
  assert.match(disclosureSource, /event\.stopPropagation\(\)/)
  assert.match(disclosureSource, /target !== props\.returnTarget/)
  assert.match(disclosureSource, /window\.addEventListener\('pagehide', pagehide\)/)
  assert.doesNotMatch(script, /import\(['"`]@\/components\/Blog(?:Read|Image|Compare)/)
  assert.match(style, /min-height: 44px/)
  assert.match(style, /@media print/)
})

test('advanced article and list panels remain separately deferred from their route files', () => {
  assert.doesNotMatch(postSource, /^import\s+.*Blog(?:ToolDisclosure|ReadAloud|ShareCard|PostInteractions)/m)
  assert.doesNotMatch(listSource, /^import\s+.*Blog(?:SearchOptions|ReadingQueue|AnnualArchive|ReadingYearReport|ListInfo)/m)
  assert.match(postSource, /import\('@\/components\/BlogToolDisclosure\.vue'\)/)
  assert.match(listSource, /import\('@\/components\/BlogSearchOptions\.vue'\)/)
  assert.match(listSource, /import\('@\/components\/BlogReadingQueue\.vue'\)/)
})

function articleHarness(loader) {
  const unmounted = []
  const imports = {
    vue: { ...vue, watch: () => noop, onMounted: noop, onUnmounted: fn => unmounted.push(fn) },
    'vue-router': { useRoute: () => ({ params: {}, query: {}, hash: '', path: '/blog/one' }), useRouter: () => ({}) },
    '@/lib/blog-reading-memory': {}, '@/lib/site-metadata': {}, '@/lib/seo': {},
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs: vue.ref(new Set()), sessionOnly: vue.ref(false), toggleBookmark: noop }) },
    '@/components/BlogReadingSettings.vue': {},
  }
  const script = compileScript(parse(postSource).descriptor, { id: 'block94-article' }).content.replace(
    /import\('(@\/(?:components\/[^']+\.vue|lib\/blog-editing-tools))'\)/g, "__loadTool('$1')",
  )
  const component = evaluateScript(script, imports, { __loadTool: loader, AbortController,
    document: { hidden: false }, window: { clearTimeout: noop, cancelAnimationFrame: noop, removeEventListener: noop },
  }).default
  const scope = vue.effectScope()
  const state = scope.run(() => component.setup({}, { expose: noop }))
  state.post.value = { slug: 'one', title: 'One', tags: '', content_md: '', created_at: 1 }
  state.loading.value = false
  return { state, stop() { unmounted.forEach(fn => fn()); scope.stop() } }
}

test('folding article tools rejects late success, late failure and old finally without blocking a new open', async () => {
  const tools = [
    ['toggleInteractions', 'interactionsLoading', 'interactionsOpen', 'interactionsError'],
    ['openShareCard', 'shareCardLoading', 'shareCardOpen', 'shareCardError'],
    ['openParagraphNotes', 'paragraphPanelLoading', 'paragraphPanelOpen', 'paragraphPanelError'],
    ['openReadAloud', 'readAloudLoading', 'readAloudOpen', 'readAloudError'],
    ['toggleArticleTool', 'articleToolLoading', 'articleTool', 'articleToolError', 'gallery'],
  ]
  for (const [open, loading, selected, error, argument] of tools) {
    for (const rejectOld of [false, true]) {
      const old = deferred(), current = deferred(), calls = []
      const h = articleHarness(id => { calls.push(id); return calls.length === 1 ? old.promise : current.promise })
      try {
        assert.deepEqual(calls, [], 'setup cannot load a tool')
        h.state.openReadingTools()
        const stale = h.state[open](argument)
        assert.equal(h.state[loading].value, true, open)
        h.state.closeReadingTools()
        assert.equal(Boolean(h.state[selected].value), false, open)
        assert.equal(h.state[loading].value, false, open)
        h.state.openReadingTools()
        const active = h.state[open](argument)
        if (rejectOld) old.reject(new Error('old chunk failure'))
        else old.resolve({ default: { name: 'Stale' } })
        await stale
        assert.equal(h.state[loading].value, true, `${open}: obsolete finally cannot clear the new loader`)
        assert.equal(h.state[error].value, '', open)
        if (open !== 'toggleArticleTool') assert.equal(h.state[selected].value, false, open)
        current.resolve({ default: { name: 'Current' } })
        await active
        assert.equal(h.state[loading].value, false, open)
        assert.equal(Boolean(h.state[selected].value), true, open)
        h.state.closeReadingTools()
        assert.equal(Boolean(h.state[selected].value), false, open)
      } finally { h.stop() }
    }
  }
})

test('closing list tools preserves the active archive predicate and does not expose stale loading state', () => {
  const script = compileScript(parse(listSource).descriptor, { id: 'block94-archive' }).content
  const start = script.indexOf('function closeListTools()')
  const end = script.indexOf('function toggleListTools(', start)
  assert.ok(start >= 0 && end > start)
  const predicate = post => post.created_at === 1
  const state = Object.fromEntries(['listToolsOpen', 'optionsOpen', 'queueOpen', 'infoOpen', 'reportOpen',
    'reportPanel', 'archivePanel', 'reportLoading', 'reportError', 'archiveLoading', 'archiveError'].map(key => [key, { value: true }]))
  state.matchArchive = { value: predicate }
  state.listTools = { value: { open: true } }
  evaluateScript(`let listToolRevision = 0; ${script.slice(start, end)}; closeListTools()`, {}, state)
  assert.equal(state.matchArchive.value, predicate, 'active year/month filtering survives closing its controls')
  assert.equal(state.matchArchive.value({ created_at: 1 }), true)
  assert.equal(state.matchArchive.value({ created_at: 2 }), false)
  assert.equal(state.archivePanel.value, undefined)
  assert.equal(state.reportPanel.value, undefined)
  assert.equal(state.listTools.value.open, false)
  for (const key of ['listToolsOpen', 'optionsOpen', 'queueOpen', 'infoOpen', 'reportOpen',
    'reportLoading', 'reportError', 'archiveLoading', 'archiveError']) assert.equal(state[key].value, false, key)
})

function disclosureHarness() {
  const mounted = [], unmounted = [], events = [], focus = []
  const documentEvents = new Map(), windowEvents = new Map()
  const listeners = map => ({
    addEventListener: (name, fn) => map.set(name, fn),
    removeEventListener: (name, fn) => { if (map.get(name) === fn) map.delete(name) },
  })
  const document = { hidden: false, ...listeners(documentEvents) }
  const window = listeners(windowEvents)
  const props = vue.reactive({ label: 'Tools', scope: 'Local', articleKey: 'one', returnTarget: {
    isConnected: true, focus() { focus.push('article') },
  } })
  const component = evaluateScript(compileScript(parse(disclosureSource).descriptor, { id: 'block94-disclosure' }).content, {
    vue: { ...vue, useId: () => 'block94-tools', onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) },
  }, { document, window }).default
  const scope = vue.effectScope()
  const state = scope.run(() => component.setup(props, { expose: noop, emit: name => events.push(name) }))
  state.details.value = { open: false }
  state.summary.value = { focus() { focus.push('summary') } }
  mounted.forEach(fn => fn())
  let stopped = false
  return { state, props, events, focus, document, documentEvents, windowEvents,
    stop() { if (stopped) return; stopped = true; unmounted.forEach(fn => fn()); scope.stop() },
  }
}
function eventFor(key, extra = {}) {
  return { key, prevented: false, stopped: false, preventDefault() { this.prevented = true },
    stopPropagation() { this.stopped = true }, ...extra }
}

test('disclosure activation is explicit and folding invalidates before returning focus', async () => {
  const h = disclosureHarness()
  try {
    h.state.details.value.open = true
    h.state.reconcile()
    assert.equal(h.state.expanded.value, false)
    assert.equal(h.state.details.value.open, false, 'restored open attributes cannot activate tools')
    const click = eventFor('click')
    h.state.activate(click)
    assert.equal(click.prevented, true)
    assert.equal(h.state.expanded.value, true)
    assert.deepEqual(h.events, ['open'])
    const work = h.state.returnToReading()
    assert.equal(h.state.expanded.value, false)
    assert.deepEqual(h.events, ['open', 'close', 'focusReading'])
    assert.deepEqual(h.focus, [], 'focus waits for folded content to leave layout')
    await work
    assert.deepEqual(h.focus, ['article'])
    h.state.activate(eventFor('click'))
    h.state.activate(eventFor('click'))
    assert.equal(h.state.expanded.value, false)
    assert.deepEqual(h.events.slice(-2), ['open', 'close'])
  } finally { h.stop() }
})

test('Escape respects IME, editable controls and modal ownership, then restores summary focus', () => {
  const h = disclosureHarness()
  try {
    h.state.activate(eventFor('click'))
    for (const extra of [{ isComposing: true }, { keyCode: 229 }, { ctrlKey: true }, { defaultPrevented: true },
      { target: { closest: () => ({}) } }]) {
      const event = eventFor('Escape', extra)
      h.state.escape(event)
      assert.equal(event.prevented, false)
      assert.equal(h.state.expanded.value, true)
    }
    const event = eventFor('Escape', { target: { closest: () => null } })
    h.state.escape(event)
    assert.equal(event.prevented, true)
    assert.equal(event.stopped, true)
    assert.equal(h.state.expanded.value, false)
    assert.deepEqual(h.focus, ['summary'])
  } finally { h.stop() }
})

test('hidden/pagehide/article replacement/unmount close tools, cancel late focus and detach listeners', async () => {
  for (const boundary of ['hidden', 'pagehide', 'article', 'unmount', 'replaced-target']) {
    const h = disclosureHarness()
    try {
      h.state.activate(eventFor('click'))
      const work = h.state.returnToReading()
      if (boundary === 'hidden') { h.document.hidden = true; h.documentEvents.get('visibilitychange')() }
      if (boundary === 'pagehide') h.windowEvents.get('pagehide')()
      if (boundary === 'article') h.props.articleKey = 'two'
      if (boundary === 'unmount') h.stop()
      if (boundary === 'replaced-target') h.props.returnTarget = { isConnected: true, focus: noop }
      await work
      assert.equal(h.state.expanded.value, false, boundary)
      assert.deepEqual(h.focus, [], boundary)
      h.document.hidden = true
      h.state.activate(eventFor('click'))
      assert.equal(h.state.expanded.value, false)
    } finally { h.stop() }
    assert.equal(h.documentEvents.size, 0, boundary)
    assert.equal(h.windowEvents.size, 0, boundary)
  }
})
