import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import MarkdownIt from 'markdown-it/browser'
import ts from 'typescript'
import * as vue from 'vue'
import * as metadata from '../src/lib/site-metadata.ts'
import { applyMetadata } from '../src/lib/seo.ts'
import { applyMarkdownImageDimensions } from '../src/lib/markdown-image-size.ts'
import { paragraphAnchorId } from '../src/lib/blog-paragraph-anchor.ts'
import { blogShareCardBlob, blogShareCardData, drawBlogShareCard, shareCardLines } from '../src/lib/blog-share-card.ts'

const { articleMetadata, pageMetadata, errorMetadata, metadataFields, SITE_ORIGIN } = metadata
const photo = { src: `${SITE_ORIGIN}/img/cover.webp`, alt: '文章中的山景', width: 1200, height: 630 }
const post = { title: '山间笔记', summary: '一次徒步', author: 'lixq', status: 'published', created_at: 1000, updated_at: 2000 }
const article = (images = [photo]) => articleMetadata('/blog/mountain?ref=share#trail', post, { images })

function installHead(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const children = []
  const head = {
    append(element) { element.parent = head; children.push(element) },
    querySelector(selector) {
      const meta = /^meta\[(name|property)="([^"]+)"\]$/.exec(selector)
      if (meta) return children.find(item => item.tag === 'meta' && item.attributes[meta[1]] === meta[2]) ?? null
      if (selector === 'link[rel="canonical"]') return children.find(item => item.tag === 'link' && item.rel === 'canonical') ?? null
      throw new Error(`Unexpected selector ${selector}`)
    },
    querySelectorAll(selector) {
      assert.equal(selector, 'script#site-structured-data')
      return children.filter(item => item.tag === 'script' && item.id === 'site-structured-data')
    },
  }
  globalThis.document = { head, title: '', createElement: tag => ({ tag, attributes: {},
    setAttribute(key, value) { this.attributes[key] = value },
    remove() { const index = children.indexOf(this); if (index >= 0) children.splice(index, 1) },
  }) }
  t.after(() => previous ? Object.defineProperty(globalThis, 'document', previous) : delete globalThis.document)
  return {
    field: name => head.querySelector(`meta[${name.startsWith('og:') || name.startsWith('article:') ? 'property' : 'name'}="${name}"]`)?.content,
    schema: () => { const script = head.querySelectorAll('script#site-structured-data')[0]; return script ? JSON.parse(script.textContent) : null },
    script: () => head.querySelectorAll('script#site-structured-data')[0]?.textContent,
    canonical: () => head.querySelector('link[rel="canonical"]')?.href,
  }
}

test('Block69 article image drives matching OG, Twitter and image dimensions without changing canonical/author/dates', () => {
  const fields = metadataFields(article())
  assert.equal(fields['og:image'], photo.src)
  assert.equal(fields['og:image:secure_url'], photo.src)
  assert.equal(fields['og:image:type'], 'image/webp')
  assert.equal(fields['og:image:width'], '1200')
  assert.equal(fields['og:image:height'], '630')
  assert.equal(fields['og:image:alt'], photo.alt)
  assert.equal(fields['twitter:image'], photo.src)
  assert.equal(fields['twitter:image:alt'], photo.alt)
  assert.equal(fields['twitter:card'], 'summary_large_image')
  assert.equal(fields['og:url'], `${SITE_ORIGIN}/blog/mountain`)
  assert.equal(fields.author, 'lixq')
  assert.equal(fields['article:author'], `${SITE_ORIGIN}/lixq`)
  assert.equal(fields['article:published_time'], new Date(1000).toISOString())
  assert.equal(fields['article:modified_time'], new Date(2000).toISOString())
})

test('Block69 selects the first eligible image, accepting public raster URLs but not private/embedded/active URLs', () => {
  const invalid = [
    'data:image/png;base64,AAAA', 'blob:https://www.tangwz.cn/id', 'javascript:alert(1)',
    '//cdn.example.org/a.jpg', 'http://cdn.example.org/a.jpg', 'https://user:pass@cdn.example.org/a.jpg',
    'https://cdn.example.org/a.svg', 'https://cdn.example.org/a.jpg?token=secret', 'https://cdn.example.org/a.jpg#secret',
    'https://localhost/a.jpg', 'https://127.0.0.1/a.jpg', 'https://[::1]/a.jpg', 'https://10.0.0.1/a.jpg',
    'https://intranet/a.jpg', 'https://host.local/a.jpg', 'https://host.internal/a.jpg',
    `${SITE_ORIGIN}/api/private.jpg`, `${SITE_ORIGIN}/admin/photo.jpg`, '/trips/photo.jpg',
    'https://cdn.example.org:8443/a.jpg', 'https://cdn.example.org/a\n.jpg', '/img/../admin/a.jpg',
  ]
  for (const src of invalid) {
    const fields = metadataFields(article([{ ...photo, src }, photo]))
    assert.equal(fields['og:image'], photo.src, src)
    assert.equal(fields['og:image:alt'], photo.alt, src)
  }
  for (const src of ['/img/旅行.JPG', '/assets/photo-AbC123.png', 'https://cdn.example.org/photos/trail.jpeg']) {
    const fields = metadataFields(article([{ ...photo, src }]))
    assert.equal(fields['og:image'], new URL(src, SITE_ORIGIN).href)
    assert.match(fields['og:image:type'], /^image\/(jpeg|png)$/)
  }
})

test('Block69 no invented dimensions, wide cards or image captions for underspecified article images', () => {
  for (const size of [{}, { width: 1200 }, { width: -1, height: 630 }, { width: 1200.5, height: 630 }, { width: 100001, height: 630 }]) {
    const fields = metadataFields(article([{ src: photo.src, ...size }]))
    assert.equal(fields['og:image'], photo.src)
    assert.equal(fields['og:image:width'], undefined)
    assert.equal(fields['og:image:height'], undefined)
    assert.equal(fields['og:image:alt'], post.title)
    assert.equal(fields['twitter:card'], 'summary')
  }
  for (const [width, height] of [[1080, 1080], [300, 160], [1200, 300], [600, 400]]) {
    const fields = metadataFields(article([{ ...photo, width, height }]))
    assert.equal(fields['twitter:card'], width === 600 ? 'summary_large_image' : 'summary')
  }
})

test('Block69 keeps the real square fallback and does not infer a body image on initial metadata resolution', async () => {
  const { resolveMetadata } = await import('../src/lib/resolve-metadata.ts')
  const result = await resolveMetadata('/blog/mountain', 'https://api.test', async () => Response.json({ post: { ...post, content_md: `![山景](${photo.src})` } }))
  const fields = metadataFields(result)
  assert.equal(fields['og:image'], `${SITE_ORIGIN}/avatar.jpg`)
  assert.equal(fields['og:image:width'], '1080')
  assert.equal(fields['og:image:height'], '1080')
  assert.equal(fields['og:image:type'], 'image/jpeg')
  assert.equal(fields['twitter:card'], 'summary')
  assert.equal(fields['og:image:alt'], 'Tangwz 的头像')
  assert.equal(fields['article:author'], `${SITE_ORIGIN}/lixq`)
})

test('Block69 structured data links the article, its actual webpage, blog and representative image', t => {
  const h = installHead(t)
  applyMetadata(article())
  const result = h.schema()
  assert.equal(result['@type'], 'BlogPosting')
  assert.deepEqual(result.image, {
    '@type': 'ImageObject', url: photo.src, contentUrl: photo.src, caption: photo.alt,
    encodingFormat: 'image/webp', width: 1200, height: 630,
  })
  assert.deepEqual(result.mainEntityOfPage.primaryImageOfPage, result.image)
  assert.equal(result.mainEntityOfPage.url, `${SITE_ORIGIN}/blog/mountain`)
  assert.equal(result.mainEntityOfPage.mainEntity['@id'], result['@id'])
  assert.equal(result.mainEntityOfPage.isPartOf['@type'], 'Blog')
  const blogId = result.mainEntityOfPage.isPartOf['@id']
  assert.equal(result.author.url, h.field('article:author'))
  assert.equal(result.datePublished, new Date(1000).toISOString())
  applyMetadata(pageMetadata('/blog'))
  assert.equal(h.schema().mainEntity['@type'], 'Blog')
  assert.equal(h.schema().mainEntity['@id'], blogId)
  assert.equal(h.schema().mainEntity.url, `${SITE_ORIGIN}/blog`)
})

test('Block69 image safety, script escaping and data minimization apply to new structured properties', t => {
  const h = installHead(t)
  const alt = '</script><img src=x>&   end'
  applyMetadata(articleMetadata('/blog/escape', { ...post, content_md: 'PRIVATE BODY', token: 'SECRET' }, { images: [{ ...photo, alt }] }))
  assert.equal(h.schema().image.caption, alt)
  assert.doesNotMatch(h.script(), /[<>&\u2028\u2029]/u)
  assert.doesNotMatch(h.script(), /PRIVATE BODY|SECRET|articleBody/)
  assert.equal(h.canonical(), `${SITE_ORIGIN}/blog/escape`)
  applyMetadata(articleMetadata('/blog/unknown', { ...post, author: 'Guest', created_at: NaN, updated_at: NaN }, { images: [{ src: photo.src }] }))
  assert.equal(h.field('article:author'), undefined)
  assert.deepEqual(h.schema().author, { '@type': 'Person', name: 'Guest' })
  assert.equal(h.schema().datePublished, undefined)
  assert.equal(h.schema().image.width, undefined)
})

test('Block69 route changes clear stale image dimensions, article author and all article-only schema', t => {
  const h = installHead(t)
  applyMetadata(article())
  applyMetadata(article([{ src: 'https://cdn.example.org/other.png', alt: 'Other' }]))
  assert.equal(h.field('og:image:width'), undefined)
  assert.equal(h.field('og:image:height'), undefined)
  assert.equal(h.field('og:image:type'), 'image/png')
  assert.equal(h.field('twitter:card'), 'summary')
  assert.equal(h.schema().image.width, undefined)
  for (const meta of [pageMetadata('/blog/unloaded'), errorMetadata('/blog/missing', 404), errorMetadata('/blog/fail', 503),
    ...['/admin', '/admin/love', '/todos', '/trips', '/memories'].map(pageMetadata),
    articleMetadata('/blog/draft', { ...post, status: 'draft' }, { images: [photo] })]) {
    applyMetadata(article())
    applyMetadata(meta)
    assert.equal(h.field('og:image'), `${SITE_ORIGIN}/avatar.jpg`)
    assert.equal(h.field('og:image:width'), '1080')
    assert.equal(h.field('article:author'), undefined)
    assert.equal(h.schema(), null)
    if (meta.noindex) assert.equal(h.field('robots'), 'noindex, nofollow')
  }
})

const source = readFileSync(new URL('../src/views/BlogPostView.vue', import.meta.url), 'utf8')
const compiled = ts.transpileModule(compileScript(parse(source).descriptor, { id: 'block69-seo' }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
async function settle() { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)); await vue.nextTick() }
function articleHarness(fetchPost) {
  const scope = vue.effectScope(), unmount = [], updates = []
  const route = vue.reactive({ path: '/blog/', params: { slug: '' }, query: {}, hash: '' })
  const noop = () => {}
  const imports = {
    'vue': vue,
    'vue-router': { useRoute: () => route, useRouter: () => ({ replace: noop }) },
    'markdown-it/browser': MarkdownIt,
    '@/lib/api': { fetchPost, fetchPosts: async () => ({ posts: [], hasMore: false }) },
    '@/lib/markdown-image-size': { applyMarkdownImageDimensions },
    '@/lib/blog-recommendations': { rankLoadedBlogRecommendations: () => [] },
    '@/lib/blog-paragraph-anchor': { paragraphAnchorId },
    '@/lib/blog-reading-memory': { readReadingMemory: () => ({ record: null }), writeReadingMemory: () => false },
    '@/composables/useBlogBookmarks': { useBlogBookmarks: () => ({ savedSlugs: vue.shallowRef(new Set()), sessionOnly: vue.ref(false), toggleBookmark: noop }) },
    '@/lib/site-metadata': metadata, '@/lib/seo': { applyMetadata: meta => updates.push(meta) },
  }
  const module = { exports: {} }
  vm.runInNewContext(compiled, { module, exports: module.exports, AbortController, Date, setTimeout, clearTimeout,
    document: { body: {}, activeElement: null },
    window: { addEventListener: noop, removeEventListener: noop, cancelAnimationFrame: noop, requestAnimationFrame: () => 1, setTimeout, clearTimeout },
    require(id) {
      if (id === 'vue') return { ...vue, onMounted: noop, onBeforeUnmount: fn => unmount.push(fn), onUnmounted: fn => unmount.push(fn) }
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Missing dependency ${id}`)
      return imports[id]
    },
  })
  const state = scope.run(() => module.exports.default.setup({}, { expose: noop }))
  return { state, updates, async navigate(slug) { route.path = `/blog/${slug}`; route.params.slug = slug; await settle() },
    dispose() { unmount.forEach(fn => fn()); scope.stop() },
  }
}

test('Block69 only large, qualified landscape image enables a large social card; unknown images never do', () => {
  for (const meta of [pageMetadata('/'), pageMetadata('/blog'), pageMetadata('/admin'), errorMetadata('/blog/missing', 404),
    articleMetadata('/blog/missing-title', { summary: 'bad' }),
    ...['https://cdn.example.org/a.webp', 'https://cdn.example.org/a.jpg'].map(src => article([{ src }]))]) {
    assert.notEqual(metadataFields(meta)['twitter:card'], 'summary_large_image')
  }
  assert.equal(metadataFields(article([{ ...photo, width: 1200, height: 630 }]))['twitter:card'], 'summary_large_image')
})

test('Block69 actual Markdown pipeline supplies inline/reference image candidates, not code, links or raw HTML', async () => {
  const content_md = [
    '```md', `![Code](${SITE_ORIGIN}/img/code.jpg)`, '```',
    `\`![Inline code](${SITE_ORIGIN}/img/inline.jpg)\``,
    `<img src="${SITE_ORIGIN}/img/raw.jpg">`,
    `![Embedded](data:image/png;base64,AAAA)`, `[Just a link](${SITE_ORIGIN}/img/link.jpg)`,
    '![A real **mountain**][landscape]', '', `[landscape]: ${photo.src} "tangwz-image-size:1200x630"`,
  ].join('\n')
  const h = articleHarness(async slug => ({ post: { ...post, slug, content_md }, previous: null, next: null }))
  try {
    await h.navigate('mountain')
    const fields = metadataFields(h.updates.at(-1))
    assert.equal(fields['og:image'], photo.src)
    assert.equal(fields['og:image:width'], '1200')
    assert.equal(fields['og:image:alt'], 'A real mountain')
    assert.match(h.state.renderedArticle.value.html, /loading="lazy"/)
    assert.match(h.state.renderedArticle.value.html, /width="1200" height="630"/)
    assert.equal(h.updates.at(-1).path, '/blog/mountain')
  } finally { h.dispose() }
})

test('Block69 share card data rejects private pages and includes only bounded public metadata', () => {
  const meta = article()
  meta.description = 'PUBLIC SUMMARY'
  const data = blogShareCardData(meta)
  assert.deepEqual(data, { title: '山间笔记', description: 'PUBLIC SUMMARY', author: 'Lixq', date: new Date(1000).toISOString().slice(0, 10), url: `${SITE_ORIGIN}/blog/mountain` })
  for (const denied of [pageMetadata('/admin'), errorMetadata('/blog/missing', 404), { ...meta, noindex: true }, { ...meta, publishedArticle: undefined }, { ...meta, status: 503 }]) {
    assert.equal(blogShareCardData(denied), null)
  }
})

test('Block69 share-card wrapping preserves visible text with explicit ellipsis', () => {
  const lines = shareCardLines('山间徒步分享卡文字', value => Array.from(value).length * 10, 40, 2)
  assert.deepEqual(lines, ['山间徒步', '分享卡…'])
  assert.equal(shareCardLines('A🌙B', value => Array.from(value).length, 10, 1).join(''), 'A🌙B')
})

test('Block115 share-card wrapping does not spend a new line on a separator space', () => {
  const measure = value => Array.from(value).length
  for (const separator of [' ', '   ', '\t', '\n', '\r\n', ' ', '　']) {
    assert.deepEqual(shareCardLines(`ABCD${separator}EFGH`, measure, 4, 2), ['ABCD', 'EFGH'], JSON.stringify(separator))
    assert.deepEqual(shareCardLines(`ABCD${separator}EFGH${separator}IJKL`, measure, 4, 3), ['ABCD', 'EFGH', 'IJKL'])
  }
  assert.deepEqual(shareCardLines('ABC DEFG', measure, 4, 2), ['ABC', 'DEFG'], 'A separator already on the previous line stays trimmed')
  assert.deepEqual(shareCardLines('AB CD', measure, 5, 1), ['AB CD'], 'In-line separators are retained')
  assert.deepEqual(shareCardLines('  ABCD   ', measure, 4, 1), ['ABCD'])
  assert.deepEqual(shareCardLines(' \t\n ', measure, 4, 2), [])
})

test('Block115 share-card truncation reserves ellipsis for actual omitted content', () => {
  const measure = value => Array.from(value).length
  assert.deepEqual(shareCardLines('ABCD EFGH IJKLM', measure, 4, 3), ['ABCD', 'EFGH', 'IJK…'])
  assert.deepEqual(shareCardLines('ABCD EFGH', measure, 4, 1), ['ABC…'])
  assert.deepEqual(shareCardLines('ABCD EFGH IJKL', measure, 4, 2), ['ABCD', 'EFG…'])
  assert.deepEqual(shareCardLines('ABCD EFGH IJKL ', measure, 4, 3), ['ABCD', 'EFGH', 'IJKL'])
  assert.deepEqual(shareCardLines('ABCD EFGHI', measure, 4, 2), ['ABCD', 'EFG…'])
})

test('Block115 share-card wrapping keeps code points and respects proportional separator widths', () => {
  const measure = value => Array.from(value).reduce((sum, point) => sum + (point === ' ' ? 1 : 2), 0)
  assert.deepEqual(shareCardLines('山🌙 间🪴', measure, 4, 2), ['山🌙', '间🪴'])
  assert.deepEqual(shareCardLines('A🌙 B山 C🪴', measure, 4, 3), ['A🌙', 'B山', 'C🪴'])
  assert.deepEqual(shareCardLines('A🌙 B山 C🪴D', measure, 4, 3), ['A🌙', 'B山', 'C…'])
  assert.deepEqual(shareCardLines('A B', measure, 5, 1), ['A B'])
})

test('Block115 share-card wrapping uses all available lines without losing non-space content', () => {
  const measure = value => Array.from(value).length
  const tokens = ['ABCD', '山间🌙路', 'A🌙B山', 'EFGH']
  for (let width = 1; width <= 8; width++) {
    for (let count = 1; count <= 4; count++) {
      const text = tokens.slice(0, count).map(token => Array.from(token).slice(0, width).join('')).join(' ')
      const lines = shareCardLines(text, measure, width, count)
      assert.ok(lines.length <= count, `${width}/${count}: line count`)
      assert.ok(lines.every(line => line === line.trim() && measure(line) <= width), `${width}/${count}: bounds`)
      assert.equal(lines.join('').replaceAll(' ', ''), text.replaceAll(' ', ''), `${width}/${count}: content`)
      assert.equal(lines.some(line => line.includes('…')), false, `${width}/${count}: no omitted content`)
    }
  }
})

test('Block115 actual share-card drawing preserves exact-fit spaced public title and summary before PNG export', async () => {
  const texts = []
  const context = { fillStyle: '', font: '', fillRect() {}, measureText: value => ({ width: Array.from(value).length * 264 }), fillText: (...args) => texts.push(args), drawImage: () => assert.fail('no image access') }
  const canvas = { width: 0, height: 0, getContext: () => context, toBlob: callback => callback(new Blob(['png'], { type: 'image/png' })) }
  const meta = article()
  meta.articleTitle = 'ABCD EFGH IJKL'
  meta.description = '山间🌙路 A🌙B山 EFGH'
  const data = blogShareCardData(meta)
  drawBlogShareCard(canvas, data)
  assert.deepEqual(texts.filter(([, , y]) => y >= 147 && y <= 279).map(([value]) => value), ['ABCD', 'EFGH', 'IJKL'])
  assert.deepEqual(texts.filter(([, , y]) => y >= 365 && y <= 437).map(([value]) => value), ['山间🌙路', 'A🌙B山', 'EFGH'])
  assert.equal(canvas.width, 1200)
  assert.equal(canvas.height, 630)
  assert.equal((await blogShareCardBlob(canvas)).type, 'image/png')
  assert.equal(meta.articleTitle, 'ABCD EFGH IJKL', 'Metadata is never rewritten')
  assert.equal(meta.description, '山间🌙路 A🌙B山 EFGH')
})

test('Block69 share-card canvas exports only fixed text primitives and PNG blob', async () => {
  const operations = []
  const context = { fillStyle: '', font: '', fillRect: (...args) => operations.push(['rect', ...args]), measureText: text => ({ width: Array.from(text).length * 10 }), fillText: (...args) => operations.push(['text', ...args]), drawImage: () => assert.fail('no source image draw') }
  const canvas = { width: 0, height: 0, getContext: kind => kind === '2d' ? context : null,
    toBlob: callback => callback(new Blob(['png'], { type: 'image/png' })) }
  const data = blogShareCardData(article())
  drawBlogShareCard(canvas, data)
  assert.equal(canvas.width, 1200)
  assert.equal(canvas.height, 630)
  assert.ok(operations.every(([kind]) => kind === 'rect' || kind === 'text'))
  assert.ok(operations.some(([kind, text]) => kind === 'text' && text === data.title))
  assert.equal((await blogShareCardBlob(canvas)).type, 'image/png')
  await assert.rejects(blogShareCardBlob({ ...canvas, toBlob: callback => callback(null) }))
})

test('Block69 article fetch races cannot replace the current page’s share image', async () => {
  let release
  const delayed = new Promise(resolve => { release = resolve })
  const result = slug => ({ post: { ...post, slug, content_md: `![${slug}](/img/${slug}.png "tangwz-image-size:1200x630")` }, previous: null, next: null })
  const h = articleHarness(slug => slug === 'old' ? delayed : Promise.resolve(result(slug)))
  try {
    await h.navigate('old')
    await h.navigate('current')
    release(result('old'))
    await settle()
    assert.equal(metadataFields(h.updates.at(-1))['og:image'], `${SITE_ORIGIN}/img/current.png`)
    assert.equal(h.updates.some(meta => meta.path === '/blog/old'), false)
    await h.navigate('last')
    assert.equal(metadataFields(h.updates.at(-1))['og:image'], `${SITE_ORIGIN}/img/last.png`)
  } finally { h.dispose() }
})
