import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { parse, compileStyle, compileTemplate } from '@vue/compiler-sfc'
import { collectClosure, measureClosure, ROUTE_BUDGETS, ROUTE_ENTRIES } from '../scripts/check-performance-budget.mjs'
import { privateManifestPath } from '../scripts/private-build-manifest.mjs'

const ordinaryViews = ['HomeView', 'HubView', ...ROUTE_ENTRIES.filter(name => name !== 'NestView')]
const keyFor = name => `src/views/${name}.vue`
const coldTargets = {
  initial: { js: 76_500, css: 13_600 },
  BlogListView: { js: 74_500, css: 12_750 },
  BlogPostView: { js: 114_750, css: 12_750 },
}

async function measureCold(manifest, routeKey, readAsset) {
  const files = new Set([...collectClosure(manifest, 'index.html'), ...collectClosure(manifest, routeKey)])
  const totals = { js: 0, css: 0 }
  for (const file of files) {
    const bytes = gzipSync(await readAsset(file)).byteLength
    if (file.endsWith('.js')) totals.js += bytes
    if (file.endsWith('.css')) totals.css += bytes
  }
  return { ...totals, files: [...files] }
}

function assertIsolated(manifest, routeKey) {
  const files = new Set([...collectClosure(manifest, 'index.html'), ...collectClosure(manifest, routeKey)])
  for (const [key, item] of Object.entries(manifest)) {
    const otherView = key.startsWith('src/views/') && key !== routeKey
    const nestOrThree = /^(?:src\/nest\/|src\/components\/Nest)/.test(key) || item.name === 'three'
    if (otherView || nestOrThree) {
      assert.equal(files.has(item.file), false, `${routeKey} cold closure must not include ${key}`)
      for (const css of item.css ?? []) {
        assert.equal(files.has(css), false, `${routeKey} cold closure must not include ${key} CSS`)
      }
    }
  }
}

function assertLimit(name, measured, limits) {
  for (const type of ['js', 'css']) {
    assert.ok(measured[type] <= limits[type], `${name} ${type}: ${measured[type]} gzip bytes exceeds ${limits[type]}`)
  }
}

test('stage-six cold union reads every transitive shared asset once and excludes nested dynamic imports', async () => {
  const manifest = {
    'index.html': { file: 'app.js', imports: ['runtime'], css: ['shared.css'] },
    route: { file: 'route.js', imports: ['left', 'right'], dynamicImports: ['deferred'], css: ['route.css'] },
    runtime: { file: 'runtime.js', imports: ['left'], css: ['shared.css'] },
    left: { file: 'left.js', imports: ['right'], css: ['shared.css'] },
    right: { file: 'right.js', imports: ['left'] },
    deferred: { file: 'deferred.js', css: ['deferred.css'] },
  }
  const reads = new Map()
  const measured = await measureCold(manifest, 'route', async file => {
    reads.set(file, (reads.get(file) ?? 0) + 1)
    return Buffer.from(file)
  })
  assert.deepEqual(new Set(measured.files), new Set(['app.js', 'runtime.js', 'left.js', 'right.js', 'route.js', 'shared.css', 'route.css']))
  assert.ok([...reads.values()].every(count => count === 1))
  for (const type of ['js', 'css']) {
    assert.equal(measured[type], measured.files.filter(file => file.endsWith(`.${type}`))
      .reduce((sum, file) => sum + gzipSync(Buffer.from(file)).byteLength, 0))
  }
  await assert.rejects(measureCold({ 'index.html': manifest['index.html'] }, 'route', async () => Buffer.from('x')),
    /Missing manifest dependency/)
})

test('ordinary-route isolation rejects article, Nest and Three leaks through entry or transitive helpers', () => {
  const route = keyFor('AboutView')
  const forbidden = [keyFor('BlogPostView'), keyFor('NestView'), 'src/components/NestJournal.vue', 'src/nest/build-cat.ts', '_three.js']
  for (const bad of forbidden) {
    const manifest = {
      'index.html': { file: 'app.js' },
      [route]: { file: 'about.js', imports: ['shared'] },
      shared: { file: 'shared.js' },
      [bad]: { file: 'forbidden.js', name: bad === '_three.js' ? 'three' : bad, css: ['forbidden.css'] },
    }
    assert.doesNotThrow(() => assertIsolated(manifest, route))
    manifest.shared.imports = [bad]
    assert.throws(() => assertIsolated(manifest, route), /cold closure must not include/)
    delete manifest.shared.imports
    manifest['index.html'].imports = [bad]
    assert.throws(() => assertIsolated(manifest, route), /cold closure must not include/)
  }
})

test('cold blog limits preserve the explicit BlogList cap and fail independently for JS and CSS', () => {
  assert.equal(ordinaryViews.length, 13)
  assert.equal(coldTargets.BlogListView.js, ROUTE_BUDGETS.BlogListView.js)
  assert.equal(coldTargets.BlogPostView.js, Math.floor(ROUTE_BUDGETS.BlogPostView.js * 0.85))
  for (const name of ['BlogListView', 'BlogPostView']) assert.equal(coldTargets[name].css, Math.floor(ROUTE_BUDGETS[name].css * 0.85))
  for (const [name, limits] of Object.entries(coldTargets)) {
    assert.doesNotThrow(() => assertLimit(name, limits, limits))
    for (const type of ['js', 'css']) {
      assert.throws(() => assertLimit(name, { ...limits, [type]: limits[type] + 1 }, limits), new RegExp(`${name} ${type}:`))
    }
  }
})

test('BackTop keeps its focusable 44px control without a no-op transition, and reduced-motion wins over active', async () => {
  const source = await readFile(new URL('../src/components/BackTop.vue', import.meta.url), 'utf8')
  const { descriptor } = parse(source)
  assert.doesNotMatch(descriptor.template.content, /<Transition\b/)
  assert.match(descriptor.template.content, /v-if="visible"[^>]*type="button"[^>]*aria-label="回到顶部"/)
  assert.match(descriptor.scriptSetup.content, /observer\?\.disconnect\(\)/)
  assert.match(descriptor.scriptSetup.content, /target\.focus\(\{ preventScroll: true \}\)/)
  assert.match(descriptor.scriptSetup.content, /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/)
  const css = descriptor.styles[0].content
  assert.match(css, /\.back-top\s*\{[^}]*width: 44px;\s*height: 44px;/)
  assert.match(css, /\.back-top:focus-visible\s*\{[^}]*outline: 2px solid/)
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.back-top:active\s*\{\s*transform: none;/)
  assert.deepEqual(compileStyle({ source: css, filename: 'BackTop.vue', id: 'data-v-stage6', scoped: true }).errors, [])
  assert.deepEqual(compileTemplate({ source: descriptor.template.content, filename: 'BackTop.vue', id: 'stage6' }).errors, [])
})

// npm test precedes the build: never accept stale artifacts as source validation.
// After the integration build only:
// BLOG_STAGE6_BUILD=1 node --test tests/blog-stage6-budget.test.mjs
// Set BLOG_STAGE6_REPORT to an ignored output path to save exact cold measurements.
test('fresh build isolates 13 ordinary routes and enforces the explicit cold BlogList cap', {
  skip: process.env.BLOG_STAGE6_BUILD !== '1' && 'Run explicitly after integration build with BLOG_STAGE6_BUILD=1',
}, async () => {
  const manifest = JSON.parse(await readFile(privateManifestPath, 'utf8'))
  const readAsset = file => readFile(resolve('site-dist', file))
  assert.equal(manifest['index.html']?.isEntry, true)
  const initial = await measureClosure(manifest, 'index.html', readAsset)
  assertLimit('initial', initial, coldTargets.initial)
  const report = { initial: { js: initial.js, css: initial.css }, routes: {} }
  for (const name of ordinaryViews) {
    const key = keyFor(name)
    assert.equal(manifest[key]?.isDynamicEntry, true, `${key} must remain a lazy entry`)
    assertIsolated(manifest, key)
    const route = await measureClosure(manifest, key, readAsset)
    const cold = await measureCold(manifest, key, readAsset)
    // NotFound's existing 32KB limit measures the route alone, not the app runtime.
    assertLimit(name, route, ROUTE_BUDGETS[name] ?? coldTargets.initial)
    if (coldTargets[name]) assertLimit(`${name} cold`, cold, coldTargets[name])
    report.routes[name] = { route: { js: route.js, css: route.css }, cold: { js: cold.js, css: cold.css } }
  }
  if (process.env.BLOG_STAGE6_REPORT) {
    const { writeFile } = await import('node:fs/promises')
    await writeFile(resolve(process.env.BLOG_STAGE6_REPORT), JSON.stringify(report, null, 2) + '\n')
  }
})
