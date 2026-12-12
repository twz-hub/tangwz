import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import MarkdownIt from 'markdown-it/browser'
import ts from 'typescript'

const source = readFileSync(new URL('../src/lib/blog-offline-package.ts', import.meta.url), 'utf8')
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

function loadHelper() {
  const module = { exports: {} }
  const forbidden = name => { throw new Error(`Unexpected side effect: ${name}`) }
  const globals = { module, exports: module.exports, TextEncoder, URL, require(id) {
    assert.equal(id, 'markdown-it/browser')
    return { default: MarkdownIt }
  }, fetch: () => forbidden('fetch'), setTimeout: () => forbidden('timer') }
  for (const name of ['window', 'document', 'localStorage', 'sessionStorage', 'navigator', 'indexedDB']) {
    Object.defineProperty(globals, name, { get: () => forbidden(name) })
  }
  vm.runInNewContext(code, globals)
  return module.exports
}

const helper = loadHelper()
const { createBlogOfflinePackage: create, BlogOfflinePackageError, BLOG_OFFLINE_MARKDOWN_LIMIT, BLOG_OFFLINE_OUTPUT_LIMIT } = helper
const origin = 'https://www.tangwz.cn'
const article = patch => ({ slug: 'offline-test', title: '离线文章', content_md: '# 开始\n\n完整正文。', author: 'Tangwz', created_at: 1_700_000_000_000, ...patch })
const decodedAttribute = value => value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
const actualTags = html => [...html.matchAll(/<\/?([a-z][\w-]*)(?:\s[^<>]*?)?\s*\/?>/gi)].map(match => match[1].toLowerCase())
function fails(patch, errorCode, sourceOrigin = origin) {
  assert.throws(() => create(article(patch), sourceOrigin), error => {
    assert.ok(error instanceof BlogOfflinePackageError)
    assert.equal(error.name, 'BlogOfflinePackageError')
    assert.equal(error.code, errorCode)
    assert.ok(error.message.length > 10)
    return true
  })
}

function assertInactive(html) {
  assert.ok(!actualTags(html).some(tag => ['script', 'a', 'link', 'img', 'picture', 'source', 'video', 'audio', 'iframe', 'object', 'embed', 'svg', 'math', 'form', 'input', 'button', 'base'].includes(tag)))
  assert.doesNotMatch(html, /<(?!meta\b)[^>]*\b(?:href|src|srcset|action|on\w+)\s*=/i)
  assert.doesNotMatch(html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '', /@import|url\s*\(/i)
  const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)
  assert.ok(policy)
  assert.equal(decodedAttribute(policy[1]), "default-src 'none'; style-src 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'")
  assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<style>'))
}

test('generates deterministic self-contained single article without import or generation side effects', () => {
  const fresh = loadHelper()
  const input = Object.freeze(article())
  const result = fresh.createBlogOfflinePackage(input, origin)
  assert.equal(typeof result.html, 'string')
  assert.deepEqual(Object.keys(result).sort(), ['filename', 'html', 'omittedImages'])
  assert.equal(result.filename, '离线文章-offline.html')
  assert.equal(result.omittedImages, 0)
  assert.equal(JSON.stringify(result), JSON.stringify(fresh.createBlogOfflinePackage(input, origin)))
  assert.match(result.html, /^<!doctype html>\n<html lang="zh-CN">/)
  assert.match(result.html, /<h1>离线文章<\/h1>/)
  assert.match(result.html, /<article><h1>开始<\/h1>\n<p>完整正文。<\/p>/)
  assert.match(result.html, /2023-11-14T22:13:20\.000Z/)
  assert.match(result.html, /原文地址：https:\/\/www\.tangwz\.cn\/blog\/offline-test/)
  assert.equal((result.html.match(/<article>/g) ?? []).length, 1)
  assertInactive(result.html)
})

test('hostile metadata is escaped in text and title without breaking out into HTML or CSS', () => {
  const title = '</title><script>alert(1)</script><img src=x onerror=alert(2)> & "\''
  const author = '</p><iframe src="https://attacker.invalid"></iframe><svg onload=alert(3)>'
  const { html, filename } = create(article({ title, author }), origin)
  assert.match(html, /&lt;\/title&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.match(html, /&amp; &quot;&#39;/)
  assert.match(html, /&lt;iframe src=&quot;https:\/\/attacker\.invalid&quot;&gt;/)
  assert.equal((html.match(/<\/title>/g) ?? []).length, 1)
  assert.equal((html.match(/<style>/g) ?? []).length, 1)
  assert.doesNotMatch(filename, /[<>:"/\\|?*\u0000-\u001f]/)
  assertInactive(html)
})

test('raw HTML, XSS, forms, SVG, iframe and closing styles remain readable escaped text', () => {
  const content_md = `<script>alert(document.cookie)</script>\n\n<form action="https://evil.invalid"><input autofocus onfocus=alert(1)></form>\n\n<svg><a href="javascript:alert(1)">attack</a></svg>\n\n<iframe srcdoc="<script>alert(1)</script>"></iframe>\n\n</style><style>@import 'https://evil.invalid/style';</style>\n\n<img src="https://evil.invalid/pixel" onerror=alert(1)>`
  const { html, omittedImages } = create(article({ content_md }), origin)
  assert.equal(omittedImages, 0) // Raw HTML is text, not an actual Markdown image.
  assert.match(html, /&lt;script&gt;alert\(document.cookie\)&lt;\/script&gt;/)
  assert.match(html, /&lt;svg&gt;/)
  assert.match(html, /&lt;img src=/)
  assertInactive(html)
})

test('links and autolinks keep labels only, with no active destinations or titles', () => {
  const content_md = `[normal](https://network.invalid/path?token=secret "destination title") [mail](mailto:person@network.invalid) [local](/admin) [anchor](#heading) [reference][ref] <https://autolink.invalid> <a@b.invalid>\n\n[ref]: https://reference.invalid "reference title"\n\n[**strong label**](//protocol-relative.invalid)\n\n[unsafe](javascript:alert(1))`
  const { html } = create(article({ content_md }), origin)
  assert.match(html, /normal mail local anchor reference https:\/\/autolink\.invalid a@b\.invalid/)
  assert.match(html, /<strong>strong label<\/strong>/)
  for (const hidden of ['network.invalid', 'reference.invalid', 'protocol-relative.invalid', 'destination title', 'reference title']) assert.ok(!html.includes(hidden))
  assertInactive(html)
})

test('remote, relative, embedded data, reference and linked images become escaped readable omissions only', () => {
  const content_md = `![远程照片](https://image.invalid/private.jpg "do not export")\n\n![<svg onload=alert(1)> & "quoted"](data:image/png;base64,SEVMTE8=)\n\n![](/image.webp)\n\n![reference][photo]\n\n[![nested **alt**](https://other.invalid/pic)](https://link.invalid)\n\n[photo]: https://reference-image.invalid/x`
  const { html, omittedImages } = create(article({ content_md }), origin)
  assert.equal(omittedImages, 5)
  assert.match(html, /\[图片已省略：远程照片\]/)
  assert.match(html, /\[图片已省略：&lt;svg onload=alert\(1\)&gt; &amp; &quot;quoted&quot;\]/)
  assert.match(html, /\[图片已省略\]/)
  assert.match(html, /\[图片已省略：nested alt\]/)
  assert.match(html, /图片已省略 5 张/)
  for (const hidden of ['image.invalid', 'SEVMTE8=', 'data:image', 'image.webp', 'other.invalid', 'link.invalid', 'do not export']) assert.ok(!html.includes(hidden))
  assertInactive(html)
})

test('ordinary Markdown structure, code, Unicode and full article ending survive unchanged', () => {
  const content_md = '# 标题\n\n前言😀é𠮷。\n\n> 引用\n\n- 条目\n\n| A | B |\n|---|---|\n| 一 | 二 |\n\n```html\n<script>literal & code</script>\n```\n\n最后一段🙂END'
  const { html } = create(article({ content_md }), origin)
  for (const tag of ['h1', 'blockquote', 'ul', 'li', 'table', 'pre', 'code']) assert.ok(actualTags(html).includes(tag))
  assert.match(html, /前言😀é𠮷。/)
  assert.match(html, /&lt;script&gt;literal &amp; code&lt;\/script&gt;/)
  assert.match(html, /最后一段🙂END<\/p>\n<\/article>/)
  assertInactive(html)
})

test('only canonical trusted HTTP(S) origins are accepted; injected sources and slugs are rejected', () => {
  for (const sourceOrigin of ['', null, {}, 'javascript:alert(1)', 'data:text/html,x', 'file:///tmp/a', '//evil.invalid', 'https://a.invalid/',
    'https://a.invalid/blog/other', 'https://a.invalid?x=1', 'https://a.invalid#x', 'https://user:password@a.invalid',
    'https://a.invalid\\@evil.invalid', 'https://a.invalid\n', ' https://a.invalid', 'https://A.INVALID', 'https://a.invalid:443',
    'https://a.invalid/\"><script>alert(1)</script>', 'x'.repeat(2049)]) fails({}, 'invalid_source', sourceOrigin)
  for (const slug of ['../other', 'a/b', 'a?token=secret', 'a#hash', '//evil.invalid', '<script>', 'a%2Fb', 'UPPER', '', 'x'.repeat(201), 'a\u0000b']) fails({ slug }, 'invalid_article')
  for (const sourceOrigin of ['http://localhost:5173', 'https://xn--fsqu00a.xn--0zwm56d', 'http://[::1]:5173']) {
    const result = create(article({ slug: 'valid-123' }), sourceOrigin)
    assert.ok(result.html.includes(`${sourceOrigin}/blog/valid-123`))
    assertInactive(result.html)
  }
})

test('validates article metadata types and bounds rather than coercing or truncating them', () => {
  for (const input of [null, undefined, [], {}]) {
    assert.throws(() => create(input, origin), error => error.code === 'invalid_article')
  }
  for (const patch of [{ title: null }, { title: '' }, { title: '  ' }, { title: 'a'.repeat(4001) }, { author: 1 },
    { author: 'x'.repeat(4001) }, { content_md: {} }, { created_at: '2023-01-01' }, { created_at: NaN }, { created_at: Infinity },
    { created_at: -1 }, { created_at: .5 }, { created_at: 8_640_000_000_000_001 }]) fails(patch, 'invalid_article')
  assert.match(create(article({ created_at: 0 }), origin).html, /1970-01-01T00:00:00\.000Z/)
  assert.match(create(article({ created_at: 8_640_000_000_000_000 }), origin).html, /\+275760-09-13T00:00:00\.000Z/)
})

test('checks UTF-16 and UTF-8 Markdown limits independently, preserving exact accepted boundaries', () => {
  assert.equal(BLOG_OFFLINE_MARKDOWN_LIMIT, 1_500_000)
  fails({ content_md: 'a'.repeat(BLOG_OFFLINE_MARKDOWN_LIMIT + 1) }, 'article_too_large')
  fails({ content_md: '中'.repeat(500_001) }, 'article_too_large')
  fails({ content_md: '😀'.repeat(375_001) }, 'article_too_large')
  for (const content_md of ['a'.repeat(1_500_000), '中'.repeat(500_000), '😀'.repeat(375_000)]) {
    const { html } = create(article({ content_md }), origin)
    assert.ok(html.includes(`<p>${content_md}</p>`))
    assert.ok(new TextEncoder().encode(html).byteLength <= BLOG_OFFLINE_OUTPUT_LIMIT)
  }
})

test('rejects excessive rendered body and complete-file expansion without returning partial content', () => {
  assert.equal(BLOG_OFFLINE_OUTPUT_LIMIT, 4_500_000)
  // The first body itself exceeds the cap; the second fits until fixed metadata/CSS is added.
  fails({ content_md: '&'.repeat(900_000) }, 'output_too_large')
  fails({ content_md: '&'.repeat(899_998) }, 'output_too_large')
  const accepted = create(article({ content_md: '&'.repeat(890_000) + 'FINAL' }), origin)
  assert.match(accepted.html, /FINAL<\/p>\n<\/article>/)
  assert.ok(new TextEncoder().encode(accepted.html).byteLength <= BLOG_OFFLINE_OUTPUT_LIMIT)
})

test('filename normalization is deterministic, Unicode-safe, byte-bounded and portable', () => {
  const cases = [['  hello / world: ?*  ', 'hello-world-offline.html'], ['CON', 'article-CON-offline.html'],
    ['con.txt', 'article-con.txt-offline.html'], ['ＡＢＣ', 'ABC-offline.html'], ['...<>', 'article-offline.html'],
    ['😀😀', 'article-offline.html'], ['LPT9', 'article-LPT9-offline.html'], ['é', 'é-offline.html']]
  for (const [title, expected] of cases) {
    assert.equal(create(article({ title }), origin).filename, expected)
    assert.equal(create(article({ title }), origin).filename, create(article({ title }), origin).filename)
  }
  for (const title of ['中'.repeat(1000), '𠮷'.repeat(1000), 'a'.repeat(4000), 'a\u0000b‮c/d\\e']) {
    const { filename } = create(article({ title }), origin)
    assert.ok(new TextEncoder().encode(filename).byteLength <= 121)
    assert.doesNotMatch(filename, /[<>:"/\\|?*\u0000-\u001f\u007f‮]/)
    assert.ok(!/[\uD800-\uDBFF]$/.test(filename.slice(0, -'-offline.html'.length)))
    assert.ok(!filename.startsWith('.'))
    assert.ok(filename.endsWith('-offline.html'))
  }
})
