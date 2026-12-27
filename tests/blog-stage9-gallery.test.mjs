import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileStyle, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { BLOG_GALLERY_LIMIT, extractBlogGallery, isSafeGallerySource } from '../src/lib/blog-gallery.ts'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const source = read('src/components/BlogImageGallery.vue')
const lightboxSource = read('src/components/Lightbox.vue')
const settle = async () => { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
const compile = text => ts.transpileModule(compileScript(parse(text).descriptor, { id: 'stage9-gallery', inlineTemplate: true }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText

const compiledGallery = compile(source)
const compiledLightbox = compile(lightboxSource)

function element(tag, attributes = {}, children = []) {
  const node = { nodeType: 1, tagName: tag.toUpperCase(), attributes, isConnected: true,
    getAttribute: key => Object.hasOwn(attributes, key) ? attributes[key] : null,
    matches: selector => selector.split(',').some(part => part === tag.toLowerCase() ||
      part === '[hidden]' && Object.hasOwn(attributes, 'hidden') ||
      part === '[inert]' && Object.hasOwn(attributes, 'inert') ||
      part === '[aria-hidden="true"]' && attributes['aria-hidden'] === 'true'),
    firstChild: null, parentNode: null, nextSibling: null, naturalWidth: 0, naturalHeight: 0 }
  node.firstChild = children[0] ?? null
  children.forEach((child, index) => { child.parentNode = node; child.nextSibling = children[index + 1] ?? null })
  return node
}
const img = (src, attributes = {}) => element('img', { src, ...attributes })
const article = children => element('article', {}, children)
const bitmap = 'data:image/png;base64,' + Buffer.from('\x89PNG\r\n\x1a\nfixture', 'latin1').toString('base64')

test('gallery source policy permits existing root/HTTPS/bitmap sources verbatim and rejects unsafe or oversized URLs', () => {
  for (const src of ['/images/photo.webp', '/a-b_c.v2/1.JPG', 'https://cdn.example/photo?size=2#frame', bitmap]) assert.equal(isSafeGallerySource(src), true, src)
  for (const src of ['', '//evil.test/a.png', '/\\evil.test/a.png', '/a/../p.png', '/./a.png', '/a/%2e%2e/p.png', '/x.svg', '/a.png?redirect=1', 'relative.png', 'http://cdn.example/p.png', 'javascript:alert(1)', 'blob:https://a/b', 'https://u:p@a/p.png', 'https://a/\np.png', 'https:\\evil.test/p.png', 'https:///bad', 'https://a/' + 'x'.repeat(2048), 'data:image/svg+xml;base64,PHN2Zy8+', 'data:image/png;base64,PHN2Zy8+', 'data:image/png;base64,' + 'A'.repeat(400_000)]) assert.equal(isSafeGallerySource(src), false, src.slice(0, 100))
})

test('local bitmap policy checks matching signatures and base64 without a yearbook dependency', () => {
  for (const [mime, signature] of [
    ['jpeg', '\xff\xd8\xfffixture'], ['png', '\x89PNG\r\n\x1a\nfixture'], ['gif', 'GIF89afixture'],
    ['webp', 'RIFF0000WEBPfixture'], ['avif', '0000ftypavif0000'],
  ]) {
    const data = Buffer.from(signature, 'latin1').toString('base64')
    assert.equal(isSafeGallerySource(`data:image/${mime};base64,${data}`), true, mime)
    assert.equal(isSafeGallerySource(`data:image/${mime};base64,PHN2Zy8+`), false, `${mime}: spoofed SVG bytes`)
  }
  for (const malformed of ['A', '!!!!', 'AAAA===', '']) assert.equal(isSafeGallerySource(`data:image/png;base64,${malformed}`), false)
  assert.doesNotMatch(read('src/lib/blog-gallery.ts'), /^import\s/m, 'standalone bounded DOM helper has no private-yearbook closure dependency')
})

test('extraction uses only rendered article images in order, bounded alt captions and dimensions, never Markdown or neighboring content', () => {
  const a = img('/one.png', { alt: 'first', width: '1200', height: '600' })
  const b = img(bitmap, { alt: '😀'.repeat(250) })
  b.naturalWidth = 640; b.naturalHeight = 480
  const root = article([a, element('p', {}, [b]), img('javascript:alert(1)'), img('https://cdn.example/a', { width: '999999', height: '-1' }),
    element('pre', {}, [img('/code.png')]), element('div', { hidden: '' }, [img('/hidden.png')]),
    element('div', { 'aria-hidden': 'true' }, [img('/aria.png')]), element('div', { inert: '' }, [img('/inert.png')])])
  const outside = img('/neighbor.png')
  element('main', {}, [root, outside])
  const result = extractBlogGallery(root)
  assert.deepEqual(result.images.map(image => image.src), ['/one.png', bitmap, 'https://cdn.example/a'])
  assert.deepEqual(result.images.map(image => [image.width, image.height]), [[1200, 600], [640, 480], [320, 180]])
  assert.equal(result.images[0].caption, 'first')
  assert.equal(Array.from(result.images[1].caption).length, 240)
  assert.equal(result.images[1].caption, '😀'.repeat(240))
  assert.equal(result.truncated, false)
  assert.deepEqual(extractBlogGallery(null), { images: [], truncated: false })
  root.isConnected = false
  assert.equal(extractBlogGallery(root).images.length, 0)
})

test('extraction caps accepted images and DOM traversal, with honest truncation and no unbounded selector allocation', () => {
  assert.equal(BLOG_GALLERY_LIMIT, 40)
  const forty = Array.from({ length: 40 }, (_, i) => img(`/p${i}.webp`))
  assert.equal(extractBlogGallery(article(forty)).truncated, false)
  const overflow = extractBlogGallery(article([...forty, img('/extra.png')]))
  assert.equal(overflow.images.length, 40)
  assert.equal(overflow.truncated, true)
  const many = extractBlogGallery(article([...Array.from({ length: 20_001 }, () => element('span')), img('/late.png')]))
  assert.equal(many.images.length, 0)
  assert.equal(many.truncated, true)
})

// Mount both real compiled SFCs. Only CSS transitions are bypassed by the host;
// the shared Lightbox's Teleport, focus, keyboard, scroll/inert and cleanup run.
function mount({ body = article([img('/one.png', { alt: '<b>caption</b>' }), img('/two.webp')]), inline = false } = {}) {
  const listeners = new Map(), frames = new Map(), network = []
  let frameId = 0, opened = 0, maxKeyListeners = 0, inertWrites = 0, styleWrites = 0
  const document = { activeElement: null, documentElement: { clientWidth: 980 } }
  class Node {
    constructor(type, text = '') { this.type = type; this.text = text; this.props = {}; this.children = []; this.parent = null; this._inert = false; this.dataset = {} }
    get isConnected() { return this === document.body || Boolean(this.parent?.isConnected) }
    get inert() { return this._inert }
    set inert(value) { inertWrites++; this._inert = value }
    focus() { document.activeElement = this }
    contains(node) { return node === this || this.children.some(child => child.contains(node)) }
    querySelectorAll() { return all('button', this).filter(button => !button.props.disabled) }
  }
  document.body = new Node('body')
  document.body.style = new Proxy({ overflow: 'scroll', paddingRight: '2px' }, { set(target, key, value) { styleWrites++; target[key] = value; return true } })
  const page = new Node('app'), root = new Node('root')
  page.parent = document.body; document.body.children.push(page); root.parent = page; page.children.push(root)
  document.getElementById = id => id === 'app' ? page : null
  const originalFocus = new Node('original-trigger'); originalFocus.parent = page; page.children.push(originalFocus); originalFocus.focus()
  const window = {
    innerWidth: 1000,
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); maxKeyListeners = Math.max(maxKeyListeners, listeners.get('keydown')?.size ?? 0) },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn) },
    requestAnimationFrame(fn) { frames.set(++frameId, fn); return frameId }, cancelAnimationFrame(id) { frames.delete(id) },
  }
  function all(type, node = root) { return [...(node.type === type ? [node] : []), ...node.children.flatMap(child => all(type, child))] }
  function text(node = root) { return node.text + node.children.map(child => text(child)).join('') }
  function remove(node) {
    const children = node.parent?.children
    if (children) children.splice(children.indexOf(node), 1)
    if (document.activeElement && node.contains(document.activeElement)) document.activeElement = document.body
    node.parent = null
  }
  const renderer = vue.createRenderer({
    createElement: type => vue.markRaw(new Node(type)), createText: text => new Node('#text', text), createComment: text => new Node('#comment', text),
    setText: (node, text) => { node.text = text }, setElementText: (node, text) => { node.text = text; node.children = [] },
    parentNode: node => node.parent, nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    insert(node, parent, anchor = null) { if (node.parent) remove(node); node.parent = parent; const index = anchor ? parent.children.indexOf(anchor) : -1; parent.children.splice(index < 0 ? parent.children.length : index, 0, node) },
    remove,
    patchProp(node, key, previous, next) {
      node.props[key] = next
      if (key === 'data-image-revision') node.dataset.imageRevision = String(next)
    },
    querySelector: selector => selector === 'body' ? document.body : null,
  })
  const runtime = { ...vue, Transition: { inheritAttrs: false, setup(_, { slots }) { return () => slots.default?.() } } }
  function evaluate(code, imports) {
    const module = { exports: {} }
    vm.runInNewContext(code, { module, exports: module.exports, window, document, HTMLElement: Node, getComputedStyle: () => ({ paddingRight: '2px' }), performance: { now: () => 1000 },
      fetch(...args) { network.push(args); throw new Error('Unexpected network') },
      require(id) { assert.ok(Object.hasOwn(imports, id), `Unexpected import: ${id}`); return imports[id] },
    })
    return module.exports.default
  }
  const Lightbox = evaluate(compiledLightbox, { vue: runtime })
  const Gallery = evaluate(compiledGallery, { vue: runtime, '@/components/Lightbox.vue': Lightbox,
    '@/lib/blog-gallery': { BLOG_GALLERY_LIMIT, extractBlogGallery } })
  const props = vue.shallowReactive({ slug: 'essay', body, content: '![not rendered](/not-in-dom.png)' })
  const inlineOpen = vue.ref(inline)
  const app = renderer.createApp({ setup() { return () => vue.h('div', [
    inlineOpen.value ? vue.h(Lightbox, { images: ['/old.png'], index: 0, onClose: () => { inlineOpen.value = false } }) : null,
    vue.h(Gallery, { ...props, onOpen() { opened++; inlineOpen.value = false } }),
  ]) } })
  app.mount(root)
  let unmounted = false
  return { props, all, text, network, page, document, root,
    get opened() { return opened }, get maxKeyListeners() { return maxKeyListeners }, get inertWrites() { return inertWrites }, get styleWrites() { return styleWrites },
    dialogs: () => all('div', document.body).filter(node => node.props.role === 'dialog'),
    thumbnails: () => all('button').filter(node => node.props.class === 'gallery-image'),
    click(node) { return node.props.onClick({ currentTarget: node }) },
    key(key, extra = {}) { for (const fn of listeners.get('keydown') ?? []) fn({ key, preventDefault() {}, ...extra }) },
    flushFrames() { for (const fn of frames.values()) fn(); frames.clear() },
    get listeners() { return [...listeners.values()].reduce((n, set) => n + set.size, 0) }, get frames() { return frames.size },
    unmount() { if (!unmounted) { unmounted = true; app.unmount() } },
  }
}

test('mounted gallery is nonmodal and inert until explicit native button action, then opens the actual shared viewer at the selected image', async () => {
  const h = mount()
  try {
    await settle()
    assert.equal(h.dialogs().length, 0)
    assert.equal(h.inertWrites, 0)
    assert.equal(h.styleWrites, 0)
    assert.equal(h.listeners, 0)
    assert.equal(h.thumbnails().length, 2)
    assert.equal(h.thumbnails()[0].props.type, 'button')
    assert.equal(h.thumbnails()[0].props['aria-haspopup'], 'dialog')
    assert.match(h.thumbnails()[0].props['aria-label'], /caption/)
    assert.deepEqual(h.all('img').map(node => node.props.src), ['/one.png', '/two.webp'])
    for (const node of h.all('img')) {
      assert.equal(node.props.loading, 'lazy'); assert.ok(node.props.width > 0 && node.props.height > 0)
    }
    assert.equal(h.all('b').length, 0, 'captions are text, never v-html')
    const trigger = h.thumbnails()[1]
    const pending = h.click(trigger)
    assert.equal(h.opened, 1)
    assert.equal(h.dialogs().length, 0, 'parent receives open before modal mount')
    await pending; await settle(); h.flushFrames()
    assert.equal(h.dialogs().length, 1)
    assert.equal(h.page.inert, true)
    assert.equal(h.document.body.style.overflow, 'hidden')
    assert.equal(h.document.body.style.paddingRight, '22px')
    assert.equal(h.document.activeElement.props['aria-label'], '关闭')
    assert.equal(h.all('img', h.dialogs()[0])[0].props.src, '/two.webp')
    h.key('ArrowRight'); await settle()
    assert.equal(h.all('img', h.dialogs()[0])[0].props.src, '/one.png')
    h.key('Escape'); await settle()
    assert.equal(h.dialogs().length, 0)
    assert.equal(h.document.activeElement, trigger)
    assert.equal(h.document.body.style.overflow, 'scroll')
    assert.equal(h.document.body.style.paddingRight, '2px')
    assert.equal(h.page.inert, false)
    assert.equal(h.listeners, 0)
    assert.deepEqual(h.network, [])
  } finally { h.unmount() }
})

test('parent inline viewer is cleared before gallery Lightbox mount without stacking inert/scroll locks', async () => {
  const h = mount({ inline: true })
  try {
    await settle(); h.flushFrames()
    assert.equal(h.dialogs().length, 1)
    await h.click(h.thumbnails()[0]); await settle(); h.flushFrames()
    assert.equal(h.dialogs().length, 1)
    assert.equal(h.maxKeyListeners, 1)
    assert.equal(h.document.body.style.paddingRight, '22px', 'one scrollbar compensation, not two')
    h.key('Escape'); await settle()
    assert.equal(h.page.inert, false)
    assert.equal(h.document.body.style.overflow, 'scroll')
    assert.equal(h.document.activeElement, h.thumbnails()[0])
  } finally { h.unmount() }
})

test('removing a focused retry button keeps focus in the viewer without moving focus from stable controls', async () => {
  const h = mount()
  try {
    await settle()
    const trigger = h.thumbnails()[0]
    await h.click(trigger); await settle(); h.flushFrames()
    const dialog = h.dialogs()[0]
    const button = label => h.all('button', dialog).find(node => node.props['aria-label'] === label)
    const close = button('关闭')
    const next = button('下一张')
    const showError = async () => {
      const image = h.all('img', dialog)[0]
      image.props.onError({ target: image })
      await settle()
      const retry = button('重新加载图片')
      assert.ok(retry?.isConnected)
      return retry
    }

    const retry = await showError()
    retry.focus()
    retry.props.onClick({ stopPropagation() {} })
    await settle()
    assert.equal(retry.isConnected, false)
    assert.equal(h.document.activeElement?.props['aria-label'], '关闭', 'focus after retry')

    const retryAfterFailure = await showError()
    retryAfterFailure.focus()
    h.key('ArrowRight')
    await settle()
    assert.equal(retryAfterFailure.isConnected, false)
    assert.equal(h.document.activeElement, close)

    await showError()
    next.focus()
    h.key('ArrowRight')
    await settle()
    assert.equal(h.document.activeElement, next)
    h.key('Escape'); await settle()
    assert.equal(h.document.activeElement, trigger)
  } finally { h.unmount() }
})

test('slug, body and content changes close the active viewer, discard stale extraction/opening and never reopen automatically', async () => {
  for (const field of ['slug', 'body', 'content']) {
    const h = mount()
    try {
      await settle()
      await h.click(h.thumbnails()[0]); await settle()
      h.props[field] = field === 'body' ? article([img('/replacement.png')]) : 'replacement'
      await settle()
      assert.equal(h.dialogs().length, 0, field)
      assert.equal(h.page.inert, false)
      assert.equal(h.listeners, 0)
      const pending = h.click(h.thumbnails()[0])
      h.props[field] = field === 'body' ? article([img('/latest.png')]) : 'latest'
      await pending; await settle()
      assert.equal(h.dialogs().length, 0, `${field}: queued opening must be stale`)
      if (field === 'body') assert.deepEqual(h.all('img').map(node => node.props.src), ['/latest.png'])
    } finally { h.unmount() }
  }
  const h = mount()
  h.props.body = article([img('/obsolete.png')]); h.props.body = article([img('/newest.png')])
  await settle()
  assert.deepEqual(h.all('img').map(node => node.props.src), ['/newest.png'])
  h.unmount()
})

test('unmount closes actual Lightbox and cancels pending opening/extraction with complete lock/listener/frame cleanup', async () => {
  for (const phase of ['extraction', 'opening', 'open']) {
    const h = mount()
    let pending
    if (phase !== 'extraction') {
      await settle()
      pending = h.click(h.thumbnails()[0])
      if (phase === 'open') { await pending; await settle(); assert.equal(h.dialogs().length, 1) }
    }
    h.unmount(); await pending; await settle()
    assert.equal(h.dialogs().length, 0, phase)
    assert.equal(h.page.inert, false)
    assert.equal(h.document.body.style.overflow, 'scroll')
    assert.equal(h.document.body.style.paddingRight, '2px')
    assert.equal(h.listeners, 0)
    assert.equal(h.frames, 0)
  }
})

test('empty, disconnected, extraction-failed and truncated states are disclosed; native 44px controls and print hiding compile', async () => {
  for (const body of [null, article([]), { ...article([img('/detached.png')]), isConnected: false }]) {
    const h = mount({ body })
    try { await settle(); assert.match(h.text(), /暂无可收录/); assert.equal(h.thumbnails().length, 0) } finally { h.unmount() }
  }
  const broken = article([])
  Object.defineProperty(broken, 'firstChild', { get() { throw new Error('DOM unavailable') } })
  const bad = mount({ body: broken })
  try { await settle(); assert.match(bad.text(), /暂时无法读取/); assert.equal(bad.dialogs().length, 0) } finally { bad.unmount() }
  const h = mount({ body: article(Array.from({ length: 41 }, () => img('/p.png'))) })
  try {
    await settle()
    assert.equal(h.thumbnails().length, 40)
    assert.match(h.text(), /前 40 张有效图片/)
    assert.match(h.text(), /扫描上限/)
  } finally { h.unmount() }
  const style = compileStyle({ source: parse(source).descriptor.styles[0].content, id: 'stage9-gallery', scoped: true })
  assert.deepEqual(style.errors, [])
  assert.match(style.code, /min-width:\s*44px/)
  assert.match(style.code, /min-height:\s*44px/)
  assert.match(style.code, /@media print/)
  assert.match(style.code, /\.lightbox/)
  assert.match(style.code, /display:\s*none !important/)
  assert.doesNotMatch(source, /aria-modal|\.inert\s*=|body\.style|addEventListener|fetch\(|new Image\(/)
})
