import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { renderToString } from '@vue/server-renderer'

const source = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')
const composableSource = source('src/composables/useBlogInteractions.ts')
const componentSource = source('src/components/BlogPostInteractions.vue')
const articleSource = source('src/views/BlogPostView.vue')
const transpile = text => ts.transpileModule(text, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const key = 'tangwz:blog-interactions'

function harness({ raw = null, readThrows = false, writeThrows = false, sharedStorage } = {}) {
  const storage = sharedStorage ?? new Map(raw === null ? [] : [[key, raw]])
  const calls = []
  const window = { localStorage: {
    getItem(name) { if (readThrows) throw new Error('blocked'); return storage.get(name) ?? null },
    setItem(name, value) { if (writeThrows) throw new Error('quota'); storage.set(name, value) },
  } }
  const network = (...args) => { calls.push(args); throw new Error('Unexpected network request') }
  function evaluate(text, dependencies) {
    const module = { exports: {} }
    vm.runInNewContext(transpile(text), {
      module, exports: module.exports, window, console, fetch: network,
      require(id) {
        assert.ok(Object.hasOwn(dependencies, id), `Unexpected import: ${id}`)
        return dependencies[id]
      },
    })
    return module.exports
  }
  const helpers = evaluate(composableSource, { vue })
  const scope = vue.effectScope()
  const slug = vue.ref('essay')
  const state = scope.run(() => helpers.useBlogInteractions(() => slug.value))
  function component(inlineTemplate = false) {
    const compiled = compileScript(parse(componentSource).descriptor, { id: 'stage5-interactions', inlineTemplate })
    return evaluate(compiled.content, { vue: { ...vue, ...(inlineTemplate ? {} : { useId: () => 'test-note' }) }, '@/composables/useBlogInteractions': helpers }).default
  }
  return { state, slug, storage, helpers, calls, scope, component,
    setReadThrows(value) { readThrows = value }, setWriteThrows(value) { writeThrows = value } }
}

function withHarness(options, run) {
  const h = harness(options)
  try { return run(h) } finally { h.scope.stop() }
}

test('local reactions persist, reload, and isolate article slugs including prototype names with zero network requests', () => {
  withHarness({}, h => {
    assert.equal(h.state.toggleReaction('like'), true)
    assert.equal(h.state.reactions.value.like, true)
    assert.equal(h.state.toggleReaction('like'), true)
    assert.equal(h.state.reactions.value.like, false)
    h.state.toggleReaction('insight')
    h.state.addNote('第一篇的笔记')
    h.slug.value = '__proto__'
    assert.equal(h.state.notes.value.length, 0)
    assert.equal(h.state.reactions.value.insight, false)
    h.state.toggleReaction('revisit')
    h.state.addNote('原型名称仍是普通文章')
    h.slug.value = 'constructor'
    assert.equal(h.state.notes.value.length, 0)
    h.slug.value = 'essay'
    assert.equal(h.state.notes.value[0].text, '第一篇的笔记')
    assert.equal(h.state.reactions.value.insight, true)
    assert.equal(h.state.toggleReaction('unknown'), false)
    assert.equal(h.state.removeNote('unknown'), false)
    const raw = h.storage.get(key)
    assert.equal(JSON.parse(raw).__proto__.notes[0].text, '原型名称仍是普通文章')
    withHarness({ raw }, restored => {
      assert.equal(restored.state.reactions.value.insight, true)
      assert.equal(restored.state.notes.value[0].text, '第一篇的笔记')
    })
    assert.deepEqual(h.calls, [])
  })
})

test('writes re-read cross-tab storage and preserve unrelated and same-article reactions and notes', () => {
  const sharedStorage = new Map()
  const first = harness({ sharedStorage })
  const second = harness({ sharedStorage })
  try {
    assert.equal(first.state.addNote('第一标签页的笔记'), true)
    second.slug.value = 'other-article'
    assert.equal(second.state.addNote('第二标签页的笔记'), true)
    second.slug.value = 'essay'
    assert.equal(second.state.addNote('同篇第二标签页的笔记'), true)
    assert.deepEqual(Array.from(second.state.notes.value, note => note.text), ['第一标签页的笔记', '同篇第二标签页的笔记'])

    const firstNoteId = first.state.notes.value[0].id
    assert.equal(first.state.removeNote(firstNoteId), true)
    assert.deepEqual(Array.from(first.state.notes.value, note => note.text), ['同篇第二标签页的笔记'])

    first.state.toggleReaction('like')
    second.state.toggleReaction('insight')
    assert.equal(second.state.reactions.value.like, true)
    assert.equal(second.state.reactions.value.insight, true)

    first.state.toggleReaction('revisit')
    first.state.addNote('第一标签页后续笔记')
    assert.deepEqual(Array.from(first.state.notes.value, note => note.text), [
      '同篇第二标签页的笔记', '第一标签页后续笔记',
    ])
    assert.equal(first.state.reactions.value.insight, true)
    assert.equal(first.state.reactions.value.revisit, true)

    const restored = JSON.parse(sharedStorage.get(key)).essay
    assert.deepEqual(restored.reactions, { like: true, insight: true, revisit: true })
    assert.deepEqual(restored.notes.map(note => note.text), [
      '同篇第二标签页的笔记', '第一标签页后续笔记',
    ])
    assert.deepEqual(JSON.parse(sharedStorage.get(key))['other-article'].notes.map(note => note.text), ['第二标签页的笔记'])
  } finally {
    first.scope.stop()
    second.scope.stop()
  }
})

test('cross-tab reaction writes preserve the visible click intent after refresh', () => {
  const sharedStorage = new Map()
  const first = harness({ sharedStorage })
  const second = harness({ sharedStorage })
  try {
    assert.equal(first.state.toggleReaction('like'), true)
    assert.equal(second.state.reactions.value.like, false, 'second tab has not observed the first tab yet')
    assert.equal(second.state.toggleReaction('like'), true)
    assert.equal(second.state.reactions.value.like, true)
    assert.equal(JSON.parse(sharedStorage.get(key)).essay.reactions.like, true)

    assert.equal(first.state.toggleReaction('like'), true)
    assert.equal(JSON.parse(sharedStorage.get(key)).essay.reactions.like, false)
  } finally {
    first.scope.stop()
    second.scope.stop()
  }
})

test('stale note-cap UI refreshes before adding after another tab removes a note', () => {
  const first = harness()
  for (let index = 0; index < 10; index++) assert.equal(first.state.addNote(`原有笔记 ${index}`), true)
  const second = harness({ sharedStorage: first.storage })
  try {
    const props = vue.reactive({ slug: 'essay', title: '测试文章' })
    const form = second.scope.run(() => second.component().setup(props, { expose() {} }))
    const removedId = first.state.notes.value[0].id
    assert.equal(first.state.removeNote(removedId), true)
    form.noteDraft.value = '跨标签新增笔记'
    form.submitNote()
    assert.equal(form.noteDraft.value, '')
    assert.deepEqual(JSON.parse(first.storage.get(key)).essay.notes.map(note => note.text).slice(-1), ['跨标签新增笔记'])
  } finally {
    first.scope.stop()
    second.scope.stop()
  }
})

test('stale note deletion restores focus and clears obsolete form status', async () => {
  const first = harness()
  assert.equal(first.state.addNote('第一条笔记'), true)
  assert.equal(first.state.addNote('第二条笔记'), true)
  const second = harness({ sharedStorage: first.storage })
  try {
    const props = vue.reactive({ slug: 'essay', title: '测试文章' })
    const form = second.scope.run(() => second.component().setup(props, { expose() {} }))
    const removedId = first.state.notes.value[0].id
    assert.equal(first.state.removeNote(removedId), true)
    const focus = []
    form.deleteButtons.value = [{ focus() { focus.push('next') } }]
    form.noteInput.value = { focus() { focus.push('input') } }
    form.validationError.value = '旧的满额提示'
    await form.deleteNote(removedId)
    assert.deepEqual(focus, ['next'])
    assert.equal(form.validationError.value, '')
    assert.match(form.notice.value, /其他标签页/)
  } finally {
    first.scope.stop()
    second.scope.stop()
  }
})

test('notes reject empty, overlong and control input, enforce ten notes, and safely remove exact IDs', () => {
  withHarness({}, h => {
    assert.equal(h.helpers.NOTE_MAX_LENGTH, 240)
    assert.equal(h.helpers.MAX_NOTES_PER_POST, 10)
    for (const text of ['', ' \n\t ', 'x'.repeat(241), 'bad\u0000text', 'bad\u007ftext']) {
      assert.equal(h.state.addNote(text), false)
      assert.ok(h.state.notice.value)
    }
    assert.equal(h.state.addNote('x'.repeat(240)), true)
    for (let i = 1; i < 10; i++) assert.equal(h.state.addNote(`笔记 ${i}`), true)
    assert.equal(h.state.addNote('第十一条'), false)
    const ids = h.state.notes.value.map(note => note.id)
    assert.equal(new Set(ids).size, 10)
    assert.equal(h.state.removeNote(ids[4]), true)
    assert.equal(h.state.notes.value.some(note => note.id === ids[4]), false)
    assert.equal(h.state.removeNote(ids[4]), false)
    assert.equal(h.state.addNote('<script>alert(1)</script>'), true)
    assert.equal(h.state.notes.value.length, 10)
    assert.deepEqual(h.calls, [])
  })
})

test('LRU map retains at most 60 articles and serialized payloads remain reloadable under 100,000 characters', () => {
  withHarness({}, h => {
    for (let i = 0; i < 60; i++) { h.slug.value = `post-${i}`; h.state.toggleReaction('like') }
    h.slug.value = 'post-0' // reading an existing article touches its LRU position
    h.slug.value = 'post-60'
    h.state.toggleReaction('like')
    let saved = JSON.parse(h.storage.get(key))
    assert.equal(Object.keys(saved).length, 60)
    assert.ok(Object.hasOwn(saved, 'post-0'))
    assert.equal(Object.hasOwn(saved, 'post-1'), false)
    for (let i = 0; i < 60; i++) {
      h.slug.value = `full-${i}`
      for (let n = 0; n < 10; n++) assert.equal(h.state.addNote('满'.repeat(240)), true)
      assert.ok(h.storage.get(key).length <= 100_000)
    }
    const raw = h.storage.get(key)
    saved = JSON.parse(raw)
    assert.ok(Object.keys(saved).length < 60)
    assert.equal(saved['full-59'].notes.length, 10)
    withHarness({ raw }, restored => {
      restored.slug.value = 'full-59'
      assert.equal(restored.state.sessionOnly.value, false)
      assert.equal(restored.state.notes.value.length, 10)
    })
  })
})

test('corrupt/oversized JSON and throwing localStorage preserve new session actions without crashing', () => {
  for (const options of [{ raw: '{broken' }, { raw: '[]' }, { raw: 'x'.repeat(100001) }, { readThrows: true }, { writeThrows: true }]) {
    withHarness(options, h => {
      h.state.toggleReaction('like')
      h.state.addNote('仍然可以记笔记')
      assert.equal(h.state.sessionOnly.value, true)
      assert.equal(h.state.reactions.value.like, true)
      assert.equal(h.state.notes.value[0].text, '仍然可以记笔记')
      h.slug.value = 'another'
      h.state.addNote('另一篇')
      h.slug.value = 'essay'
      assert.equal(h.state.notes.value[0].text, '仍然可以记笔记')
      assert.equal(h.state.removeNote(h.state.notes.value[0].id), true)
      assert.deepEqual(h.calls, [])
    })
  }
})

test('feedback storage resumes persistence after a temporary read or quota failure', () => {
  for (const mode of ['read', 'write']) {
    withHarness(mode === 'read' ? { readThrows: true } : { writeThrows: true }, h => {
      h.state.addNote('第一次记在会话里')
      assert.equal(h.state.sessionOnly.value, true)
      if (mode === 'read') {
        h.storage.set(key, JSON.stringify({
          essay: { reactions: { like: true }, notes: [{ id: 'durable', text: '恢复后找到的原笔记', createdAt: 1 }], updatedAt: 1 },
          another: { reactions: { like: false, insight: true, revisit: false }, notes: [], updatedAt: 1 },
        }))
        h.setReadThrows(false)
      } else h.setWriteThrows(false)
      h.state.addNote('恢复后应落盘')
      assert.equal(h.state.sessionOnly.value, false)
      const stored = JSON.parse(h.storage.get(key))
      const expected = mode === 'read'
        ? ['恢复后找到的原笔记', '第一次记在会话里', '恢复后应落盘']
        : ['第一次记在会话里', '恢复后应落盘']
      assert.deepEqual(stored.essay.notes.map(note => note.text), expected)
      if (mode === 'read') assert.equal(stored.another.reactions.insight, true)
    })
  }
})

test('feedback quota failures remain session-only until a write succeeds', () => {
  withHarness({ writeThrows: true }, h => {
    h.state.addNote('首条')
    h.state.addNote('配额仍满')
    assert.equal(h.state.sessionOnly.value, true)
    assert.equal(h.storage.has(key), false)
    h.setWriteThrows(false)
    h.state.addNote('配额恢复')
    assert.equal(h.state.sessionOnly.value, false)
    assert.deepEqual(JSON.parse(h.storage.get(key)).essay.notes.map(note => note.text), ['首条', '配额仍满', '配额恢复'])
  })
})

test('feedback recovery reapplies local deletion without discarding newer stored articles', () => {
  withHarness({}, h => {
    h.state.addNote('应删除的本机旧笔记')
    const oldId = h.state.notes.value[0].id
    h.setReadThrows(true)
    assert.equal(h.state.removeNote(oldId), true)
    const raw = JSON.parse(h.storage.get(key))
    raw.essay.notes.push({ id: 'remote-note', text: '恢复期间的另一处笔记', createdAt: 2 })
    raw.remote = { reactions: { like: false, insight: true, revisit: false }, notes: [], updatedAt: 2 }
    h.storage.set(key, JSON.stringify(raw))
    h.setReadThrows(false)
    h.state.addNote('重新恢复后的笔记')
    const stored = JSON.parse(h.storage.get(key))
    assert.deepEqual(stored.essay.notes.map(note => note.text), ['恢复期间的另一处笔记', '重新恢复后的笔记'])
    assert.equal(stored.remote.reactions.insight, true)
  })
})

test('storage validation sanitizes invalid records, reaction types, note types, controls, lengths, duplicate IDs and timestamps', () => {
  const validNote = { id: 'ok', text: '有效笔记', createdAt: 100 }
  const raw = JSON.stringify({
    essay: { updatedAt: 1, reactions: { like: 'true', insight: true, revisit: 1 }, notes: [
      null, {}, validNote, validNote, { ...validNote, id: 'long', text: 'x'.repeat(241) },
      { ...validNote, id: 'control', text: 'a\u0000' }, { ...validNote, id: 'time', createdAt: 'now' },
      { ...validNote, id: 'empty', text: '  ' }, { ...validNote, id: 'future', createdAt: 9e20 },
      ...Array.from({ length: 15 }, (_, index) => ({ ...validNote, id: `extra-${index}` })),
    ] },
    bad: [], 'bad\u0000slug': { updatedAt: 1, reactions: {}, notes: [] },
    wrong: { updatedAt: 'yesterday', reactions: {}, notes: [] },
  })
  withHarness({ raw }, h => {
    assert.equal(h.state.sessionOnly.value, false)
    assert.deepEqual({ ...h.state.reactions.value }, { like: false, insight: true, revisit: false })
    assert.equal(h.state.notes.value.length, 10)
    assert.ok(h.state.notes.value.every(note => note.text === '有效笔记'))
    assert.equal(new Set(h.state.notes.value.map(note => note.id)).size, 10)
    for (const slug of ['bad', 'wrong', 'bad\u0000slug']) {
      h.slug.value = slug
      assert.equal(h.state.notes.value.length, 0)
    }
  })
})

test('compiled note form guards IME, submits Ctrl/Cmd+Enter, validates errors and restores deletion focus', async () => {
  const h = harness()
  try {
    const props = vue.reactive({ slug: 'essay', title: '测试文章' })
    const state = h.scope.run(() => h.component().setup(props, { expose() {} }))
    state.submitNote()
    assert.match(state.validationError.value, /先写/)
    state.noteDraft.value = 'x'.repeat(241)
    state.submitNote()
    assert.match(state.validationError.value, /240/)
    assert.equal(state.noteDraft.value, 'x'.repeat(241))
    assert.equal(state.notes.value.length, 0)
    state.noteDraft.value = 'bad\u0001'
    state.submitNote()
    assert.match(state.validationError.value, /控制/)
    state.noteDraft.value = '按键提交'
    let prevented = 0
    const event = { key: 'Enter', ctrlKey: true, preventDefault() { prevented++ } }
    state.onNoteKeydown({ ...event, isComposing: true })
    state.onNoteKeydown({ ...event, keyCode: 229 })
    state.onNoteKeydown({ ...event, ctrlKey: false })
    assert.equal(state.notes.value.length, 0)
    state.onNoteKeydown(event)
    assert.equal(prevented, 1)
    assert.equal(state.noteDraft.value, '')
    state.noteDraft.value = '第二条'
    state.onNoteKeydown({ ...event, repeat: true })
    assert.equal(state.noteDraft.value, '第二条')
    assert.equal(state.notes.value.length, 1)
    state.onNoteKeydown({ ...event, ctrlKey: false, metaKey: true })
    const focus = []
    state.deleteButtons.value = [{ focus() { focus.push('next') } }]
    state.noteInput.value = { focus() { focus.push('input') } }
    await state.deleteNote(state.notes.value[0].id)
    await state.deleteNote(state.notes.value[0].id)
    assert.deepEqual(focus, ['next', 'input'])
    await state.deleteNote('missing')
    assert.deepEqual(focus, ['next', 'input'])
    assert.deepEqual(h.calls, [])
  } finally { h.scope.stop() }
})

test('compiled component renders honest local-only notice, accessible controls, safe text and restricted-storage status', async () => {
  const h = harness({ writeThrows: true })
  try {
    h.state.toggleReaction('like')
    h.state.addNote('<img src=x onerror=alert(1)>')
    const html = await renderToString(vue.createSSRApp(h.component(true), { slug: 'essay', title: '测试文章' }))
    assert.match(html, /当前未开放公开评论服务/)
    assert.match(html, /当前浏览器本地，不会上传或公开显示/)
    assert.match(html, /role="status"[^>]*>浏览器存储受限/)
    assert.match(html, /role="group" aria-label="本机阅读反馈"/)
    assert.equal((html.match(/aria-pressed="(?:true|false)"/g) ?? []).length, 3)
    assert.match(html, /aria-pressed="true"/)
    assert.match(html, /<h2[^>]*>阅读反馈与本地笔记<\/h2>/)
    assert.match(html, /<label for="blog-note-[^"]+">记下一句阅读笔记（仅本机可见）/)
    assert.doesNotMatch(html, /<textarea[^>]*maxlength/)
    assert.match(html, /class="char-count"[^>]*>0 \/ 240</)
    assert.match(html, /role="status" aria-live="polite"/)
    assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/)
    assert.doesNotMatch(html, /<img src=x/)
    assert.match(html, /删除这条笔记/)
    assert.match(html, /<time datetime=/)
    assert.deepEqual(h.calls, [])
    assert.doesNotMatch(componentSource, /v-html/)
    assert.doesNotMatch(composableSource + componentSource, /\bfetch\s*\(|@\/lib\/api/)
    assert.match(componentSource, /min-height: 44px/)
  } finally { h.scope.stop() }
})

test('solid accent controls and restricted-storage note meet AA text contrast using current theme tokens', () => {
  const style = source('src/style.css')
  const token = name => {
    const value = style.match(new RegExp(`--${name}:\\s*([^;]+);`))[1].trim()
    return value.startsWith('var(') ? token(value.slice(6, -1)) : value
  }
  const luminance = hex => {
    const rgb = hex.match(/[a-f0-9]{2}/gi).map(value => parseInt(value, 16) / 255)
      .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
    return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722
  }
  const ratio = (first, second) => {
    const values = [luminance(first), luminance(second)].sort((a, b) => b - a)
    return (values[0] + .05) / (values[1] + .05)
  }
  for (const name of ['blog-accent', 'blog-accent-soft']) {
    const contrast = ratio(token(name), token('surface-0'))
    assert.ok(contrast >= 4.5, `${name} text contrast ${contrast.toFixed(2)}:1`)
  }
  // Muted white (.76) composited over the opaque surface used by the storage notice.
  const surface = token('surface-0')
  const muted = '#' + surface.slice(1).match(/../g).map(value => Math.round(255 * .76 + parseInt(value, 16) * .24).toString(16).padStart(2, '0')).join('')
  assert.ok(ratio(muted, surface) >= 4.5)
  assert.match(componentSource, /background: var\(--blog-accent\); color: var\(--surface-0\)/)
  assert.match(componentSource, /\.reaction-button:is\(:hover,\[aria-pressed='true'\]\) \.reaction-count \{ color: var\(--surface-0\)/)
})

test('compiled article lazy-loads the shared image viewer and keys opened local interaction UI to loaded post', async () => {
  const descriptor = parse(articleSource).descriptor
  const compiled = transpile(compileScript(descriptor, { id: 'stage5-article' }).content)
  const viewer = { name: 'SharedLightbox' }
  let requests = 0
  const document = { activeElement: null }
  class HTMLImageElement {
    getAttribute() { return 'photo.jpg' }
    focus() { document.activeElement = this }
  }
  const target = new HTMLImageElement()
  class KeyboardEvent { target = target; key = 'Enter'; preventDefault() {} }

  const scope = vue.effectScope()
  const module = { exports: {} }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, AbortController, document, HTMLImageElement, KeyboardEvent, window: { requestAnimationFrame: () => 1 },
    require(id) {
      if (id === 'vue') return {
        ...vue, onMounted() {}, onUnmounted() {},
      }
      if (id === 'vue-router') return { useRoute: () => ({ params: {}, hash: '', query: {} }), useRouter: () => ({}) }
      if (id === 'markdown-it/browser' || id === 'markdown-it') return class { constructor() { this.renderer = { rules: {} } } }
      if (id === '@/composables/useBlogBookmarks') return { useBlogBookmarks: () => ({ savedSlugs: vue.ref(new Set()), sessionOnly: vue.ref(false), toggleBookmark() {} }) }
      if (id === '@/components/Lightbox.vue') {
        if (++requests === 1) throw Error('offline')
        return { __esModule: true, default: viewer }
      }
      if (id.endsWith('.vue')) return {}
      if (id.startsWith('@/lib/')) return { rankLoadedBlogRecommendations: () => [] }
      assert.fail(`Unexpected import ${id}`)
    },
  })
  try {
    const state = scope.run(() => module.exports.default.setup({}, { expose() {} }))
    assert.equal(state.lightbox.value, null)
    state.markdownRef.value = { querySelectorAll: selector => selector === 'img[src]' ? [target] : [] }
    const key = new KeyboardEvent()
    key.isComposing = true
    await state.onMarkdownImage(key)
    assert.equal(requests, 0)
    key.isComposing = false
    await state.onMarkdownImage(key)
    assert.equal(state.lightbox.value, null)
    assert.match(state.imageNotice.value, /重试/)
    const pending = state.onMarkdownImage(key)
    document.activeElement = null
    await pending
    assert.equal(state.lightbox.value, null, 'late imports must not steal focus')
    await state.onMarkdownImage(key)
    assert.equal(state.ArticleLightbox.value, viewer)
    assert.equal(state.lightbox.value.images[0], 'photo.jpg')
    assert.equal(state.imageNotice.value, '')
    assert.match(descriptor.template.content, /<ArticleLightbox\s+v-if="lightbox && ArticleLightbox"/)
    assert.match(descriptor.template.content, /<component :is="interactionsPanel" v-if="interactionsActivated && interactionsPanel" v-show="interactionsOpen" :key="post.slug" :slug="post.slug" :title="post.title"/)
    assert.match(descriptor.template.content, /:aria-expanded="interactionsOpen" @click="toggleInteractions"/)
    assert.match(descriptor.template.content, /class="copy-status" role="status" aria-live="polite"/)
    assert.match(descriptor.template.content, /<h1[^>]*class="post-title"/)
    assert.match(descriptor.template.content, /class="related-reading" aria-labelledby="related-reading-title"/)
    for (const selector of ['.retry-btn', '.post-outline summary', '.post-outline a', '.pn-link', '.related-link']) {
      const focusRule = descriptor.styles[0].content.split('\n').find(line => line.includes(`${selector}:focus-visible`))
      assert.match(focusRule, /outline: 2px solid var\(--accent-soft\); outline-offset: 2px/)
    }
  } finally { scope.stop() }
})
