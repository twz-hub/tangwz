import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { compileScript, parse } from '@vue/compiler-sfc'
import { renderToString } from '@vue/server-renderer'
import ts from 'typescript'
import vm from 'node:vm'
import * as vue from 'vue'

const source = readFileSync(new URL('../src/components/BlogOfflineLibrary.vue', import.meta.url), 'utf8')
const parent = readFileSync(new URL('../src/components/BlogOfflinePackage.vue', import.meta.url), 'utf8')
const compiled = compileScript(parse(source).descriptor, { id: 'offline-library-test', inlineTemplate: true }).content
const code = ts.transpileModule(compiled, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

test('library is loaded only after explicit user activation and storage is not touched during import or SSR', async () => {
  assert.match(parent, /import\('@\/components\/BlogOfflineLibrary\.vue'\)/)
  assert.match(parent, /@click="openLibrary"/)
  assert.doesNotMatch(parent, /localStorage|sessionStorage|serviceWorker/)
  const module = { exports: {} }
  const forbidden = name => { throw new Error(`Unexpected side effect: ${name}`) }
  const globals = { module, exports: module.exports, require(id) {
    if (id === 'vue') return vue
    if (id === '@/lib/blog-offline-storage') return {
      BLOG_OFFLINE_STORAGE_COUNT: 10, BLOG_OFFLINE_STORAGE_LIMIT: 4_000_000, BLOG_OFFLINE_STORAGE_TTL: 30 * 86_400_000,
      clearBlogOfflineArticles() { throw new Error('SSR storage access') }, listBlogOfflineArticles() { throw new Error('SSR storage access') },
      removeBlogOfflineArticle() { throw new Error('SSR storage access') }, retrieveBlogOfflineArticle() { throw new Error('SSR storage access') },
      saveBlogOfflineArticle() { throw new Error('SSR storage access') },
    }
    throw new Error(`Unexpected eager import: ${id}`)
  } }
  for (const name of ['window', 'document', 'localStorage', 'sessionStorage', 'navigator', 'indexedDB']) {
    Object.defineProperty(globals, name, { get: () => forbidden(name) })
  }
  vm.runInNewContext(code, globals)
  const component = module.exports.default
  const html = await renderToString(vue.createSSRApp({ render: () => vue.h(component, {
    slug: 'sample', title: '示例文章', content: '# 正文', author: 'author', createdAt: 1_700_000_000_000,
  }) }))
  assert.match(html, /本机离线阅读库/)
  assert.match(html, /估算容量上限/)
  assert.match(html, /过期条目仍列出/)
  assert.doesNotMatch(html, /<iframe/)
})

test('all library controls retain 44px targets, visible keyboard focus, labels and restoration hooks', () => {
  assert.match(source, /currentEntry = computed\(\(\) => entries\.value\.find\(entry => entry\.slug === props\.slug\)\)/)
  assert.match(source, /currentEntry \? '更新本机文章副本' : '保存当前文章到本机'/)
  assert.match(source, /更新会用当前页面内容替换旧快照，并从现在重新计算有效期/)
  assert.match(source, /已用当前文章内容更新本机快照，有效期已重新计算/)
  assert.match(source, /min-height:\s*44px/)
  assert.match(source, /min-width:\s*44px/)
  assert.match(source, /button:focus-visible[^}]*outline/)
  assert.match(source, /aria-label="`阅读本机副本：\$\{entry\.title\}`"/)
  assert.match(source, /aria-label="`移除本机副本：\$\{entry\.title\}`"/)
  assert.match(source, /closeReaderButton\.value\?\.focus\(\)/)
  assert.match(source, /refreshButton\.value\?\.focus\(\)/)
  assert.match(source, /iframe[^>]*sandbox=""/)
  assert.match(source, /referrerpolicy="no-referrer"/)
})
