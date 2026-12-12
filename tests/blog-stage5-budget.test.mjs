import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { measureClosure, ROUTE_BUDGETS } from '../scripts/check-performance-budget.mjs'
import { privateManifestPath } from '../scripts/private-build-manifest.mjs'
import vm from 'node:vm'
import ts from 'typescript'

function preloadHarness(connection = {}) {
  const calls = []
  const pending = new Map()
  const routes = { '/': 'hub', '/tangwz': 'home', '/lixq': 'lixq-home', '/blog': 'blog', '/admin': 'admin', '/nest': 'nest' }
  const noop = () => {}
  const module = { exports: {} }
  const code = ts.transpileModule(routerSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInNewContext(code, {
    exports: module.exports, module, URL,
    navigator: { connection }, window: { location: { href: 'https://example.test/', origin: 'https://example.test' } },
    require(id) {
      if (id === 'vue') return { nextTick: async () => {} }
      if (id === 'vue-router') return {
        createWebHistory: noop,
        createRouter: () => ({ resolve: path => ({ name: routes[path] }), afterEach: noop }),
      }
      if (id === '@/composables/useProfileHome') return { trackProfileHome: noop }
      if (id === '@/lib/site-metadata') return { pageMetadata: noop }
      if (id === '@/lib/seo') return { applyMetadata: noop }
      if (id.endsWith('.vue')) {
        calls.push(id)
        const failure = pending.get(id)
        if (failure) { pending.delete(id); throw failure }
        return {}
      }
      throw new Error(`Unexpected dependency ${id}`)
    },
  })
  return { preload: module.exports.preloadRoute, calls, pending }
}

async function settlePreload() {
  await new Promise(resolve => setImmediate(resolve))
}

test('public intent preload deduplicates personal homes and the lazy portal, ignoring private/external routes', async () => {
  const h = preloadHarness()
  for (const path of ['/tangwz', '/lixq', '/tangwz', '/', '/', '/admin', '/nest', 'https://other.test/blog']) h.preload(path)
  await settlePreload()
  assert.deepEqual(h.calls, ['@/views/HomeView.vue', '@/views/HubView.vue'])
})

test('intent preload respects connection limits and allows retry after a failed chunk', async () => {
  for (const connection of [{ saveData: true }, { effectiveType: '2g' }, { effectiveType: 'slow-2g' }]) {
    const h = preloadHarness(connection)
    for (const path of ['/', '/tangwz', '/lixq', '/blog']) h.preload(path)
    await settlePreload()
    assert.equal(h.calls.length, 0)
  }
  const h = preloadHarness()
  h.pending.set('@/views/HomeView.vue', new Error('chunk unavailable'))
  h.preload('/tangwz')
  await settlePreload()
  h.preload('/lixq')
  await settlePreload()
  assert.deepEqual(h.calls, ['@/views/HomeView.vue', '@/views/HomeView.vue'])

  h.pending.set('@/views/HubView.vue', new Error('portal chunk unavailable'))
  h.preload('/')
  await settlePreload()
  h.preload('/')
  h.preload('/')
  await settlePreload()
  assert.deepEqual(h.calls.slice(2), ['@/views/HubView.vue', '@/views/HubView.vue'])
})

const routerSource = readFileSync(new URL('../src/router/index.ts', import.meta.url), 'utf8')

const targets = {
  initial: { js: 76_500, css: 13_600 },
  BlogListView: {
    js: Math.floor(ROUTE_BUDGETS.BlogListView.js * 0.85),
    css: Math.floor(ROUTE_BUDGETS.BlogListView.css * 0.85),
  },
  BlogPostView: {
    js: Math.floor(ROUTE_BUDGETS.BlogPostView.js * 0.85),
    css: Math.floor(ROUTE_BUDGETS.BlogPostView.css * 0.85),
  },
}

function assertHeadroom(name, measured) {
  for (const type of ['js', 'css']) {
    assert.ok(
      measured[type] <= targets[name][type],
      `${name} ${type}: ${measured[type]} gzip bytes must be <= ${targets[name][type]} for 15% headroom`,
    )
  }
}

function collectStaticImportKeys(manifest, entryKey) {
  const seen = new Set()
  function walk(key) {
    if (seen.has(key)) return
    const item = manifest[key]
    assert.ok(item, `Missing manifest dependency: ${key}`)
    seen.add(key)
    for (const dep of item.imports ?? []) walk(dep)
  }
  walk(entryKey)
  return seen
}

async function measureClosureUnion(manifest, entryKeys, readAsset) {
  const files = new Set()
  for (const entryKey of entryKeys) {
    for (const key of collectStaticImportKeys(manifest, entryKey)) {
      const item = manifest[key]
      files.add(item.file)
      for (const css of item.css ?? []) files.add(css)
    }
  }

  const gzipBytes = {}
  for (const file of files) gzipBytes[file] = gzipSync(await readAsset(file)).byteLength
  return {
    files: [...files],
    gzipBytes,
    js: Object.entries(gzipBytes).filter(([file]) => file.endsWith('.js')).reduce((sum, [, value]) => sum + value, 0),
    css: Object.entries(gzipBytes).filter(([file]) => file.endsWith('.css')).reduce((sum, [, value]) => sum + value, 0),
  }
}

test('combined entry and route closure deduplicates shared files', async () => {
  const manifest = {
    entry: { file: 'entry.js', imports: ['shared'], css: ['entry.css'] },
    route: { file: 'route.js', imports: ['shared'], css: ['route.css'] },
    shared: { file: 'shared.js', css: ['shared.css'] },
  }
  const assetReads = new Map()
  const readAsset = async file => {
    assetReads.set(file, (assetReads.get(file) ?? 0) + 1)
    return Buffer.from(file)
  }
  const measured = await measureClosureUnion(manifest, ['entry', 'route'], readAsset)

  assert.deepEqual(new Set(measured.files), new Set([
    'entry.js', 'shared.js', 'entry.css', 'shared.css', 'route.js', 'route.css',
  ]))
  assert.ok([...assetReads.values()].every(count => count === 1))
  assert.equal(measured.js, ['entry.js', 'shared.js', 'route.js']
    .reduce((total, file) => total + gzipSync(Buffer.from(file)).byteLength, 0))
  assert.equal(measured.css, ['entry.css', 'shared.css', 'route.css']
    .reduce((total, file) => total + gzipSync(Buffer.from(file)).byteLength, 0))
})

test('router keeps personal homes and portal lazy with intent preload support', () => {
  assert.doesNotMatch(routerSource, /^\s*import\s+.*from\s+['"]@\/views\/(?:HomeView|HubView)\.vue['"]/m)
  assert.doesNotMatch(routerSource, /^\s*import\s+.*\b(?:HomeView|HubView)\b/m)

  for (const view of ['HomeView.vue', 'HubView.vue', 'BlogListView.vue', 'BlogPostView.vue']) {
    assert.match(routerSource, new RegExp(`import\\(['"]@/views/${view.replace('.', '\\.')}['"]\\)`))
  }

  const lazyBlockMatch = routerSource.match(/const\s+lazyViews\s*=\s*\{([\s\S]*?)\n\}/)
  assert.ok(lazyBlockMatch, 'lazyViews map must exist in src/router/index.ts')
  const lazyBlock = lazyBlockMatch[1]
  assert.match(lazyBlock, /\bhome:\s*\(\)\s*=>\s*import\(['"]@\/views\/HomeView\.vue['"]\)/)
  assert.match(lazyBlock, /'lixq-home':\s*\(\)\s*=>\s*import\(['"]@\/views\/HomeView\.vue['"]\)/)
  assert.match(lazyBlock, /\bblog:\s*\(\)\s*=>\s*import\(['"]@\/views\/BlogListView\.vue['"]\)/)
  assert.match(lazyBlock, /'blog-post':\s*\(\)\s*=>\s*import\(['"]@\/views\/BlogPostView\.vue['"]\)/)

  assert.match(routerSource, /export\s+function\s+preloadRoute\b[\s\S]*?if\s*\(!\(name\s+in\s+lazyViews\)\)\s*return/)
  assert.match(routerSource, /cacheKey\s*=\s*name\s*===\s*'lixq-home'\s*\?\s*'home'\s*:\s*name/)
  assert.match(routerSource, /name:\s*'hub',\s*component:\s*lazyViews\.hub\b/)
  assert.match(routerSource, /name:\s*'home',\s*component:\s*lazyViews\.home\b/)
  assert.match(routerSource, /name:\s*'lixq-home',\s*component:\s*lazyViews\['lixq-home'\]/)
})

test('stage-five headroom keeps unchanged ROUTE_BUDGETS with 15% margins', () => {
  assert.deepEqual(targets, {
    initial: { js: 76_500, css: 13_600 },
    BlogListView: { js: 76_500, css: 12_750 },
    BlogPostView: { js: 114_750, css: 12_750 },
  })
})

// npm test runs before building. Run post-build verification explicitly after `npm run build`:
// BLOG_STAGE5_BUILD=1 node --test tests/blog-stage5-budget.test.mjs
test('fresh build defers personal homes and entry-plus-route closures retain 15% headroom', {
  skip: process.env.BLOG_STAGE5_BUILD !== '1' && 'Run explicitly after building with BLOG_STAGE5_BUILD=1',
}, async () => {
  const manifest = JSON.parse(await readFile(privateManifestPath, 'utf8'))
  const deferredViews = [
    'src/views/HomeView.vue',
    'src/views/HubView.vue',
    'src/views/BlogListView.vue',
    'src/views/BlogPostView.vue',
    'src/views/NestView.vue',
  ]

  assert.equal(manifest['index.html']?.isEntry, true)
  for (const key of deferredViews) {
    assert.equal(manifest[key]?.isDynamicEntry, true, `${key} must be a dynamic entry`)
  }

  const initialKeys = collectStaticImportKeys(manifest, 'index.html')
  for (const key of deferredViews) {
    assert.equal(initialKeys.has(key), false, `index.html initial closure must not statically import ${key}`)
  }

  const entries = {
    initial: 'index.html',
    BlogListView: 'src/views/BlogListView.vue',
    BlogPostView: 'src/views/BlogPostView.vue',
  }
  const initialMeasured = await measureClosure(manifest, entries.initial, file => readFile(resolve('site-dist', file)))
  for (const key of deferredViews) {
    assert.equal(
      initialMeasured.files.includes(manifest[key].file),
      false,
      `index.html initial closure must not include ${manifest[key].file}`,
    )
  }
  assert.equal(
    initialMeasured.files.some(file => /\/(HomeView|BlogListView|BlogPostView|NestView)-/.test(file)),
    false,
    'index.html initial closure must not include deferred view chunks',
  )

  // Shared viewer/runtime helpers must not pull the Markdown article chunk into other routes.
  for (const key of ['src/views/CoupleAdminView.vue', 'src/views/NestView.vue']) {
    assert.equal(collectStaticImportKeys(manifest, key).has(entries.BlogPostView), false,
      `${key} must not statically import BlogPostView through shared viewer helpers`)
  }

  assertHeadroom('initial', initialMeasured)
  for (const name of ['BlogListView', 'BlogPostView']) {
    // A cold route visit needs the application entry as well as the route chunk.
    const measured = await measureClosureUnion(manifest, [entries.initial, entries[name]],
      file => readFile(resolve('site-dist', file)))
    assertHeadroom(name, measured)
  }
})
