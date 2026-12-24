import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { measureClosure, ROUTE_BUDGETS } from '../scripts/check-performance-budget.mjs'
import { privateManifestPath } from '../scripts/private-build-manifest.mjs'

const targets = {
  initial: { js: 76_500, css: 13_600 },
  list: { js: 74_500, css: Math.floor(ROUTE_BUDGETS.BlogListView.css * 0.85) },
  article: { js: Math.floor(ROUTE_BUDGETS.BlogPostView.js * 0.85), css: Math.floor(ROUTE_BUDGETS.BlogPostView.css * 0.85) },
}

function assertHeadroom(name, measured) {
  for (const type of ['js', 'css']) {
    const budgetNote = name === 'list' && type === 'js' ? 'explicit gzip cap' : '15% headroom'
    assert.ok(measured[type] <= targets[name][type],
      `${name} ${type}: ${measured[type]} gzip bytes must be <= ${targets[name][type]} for ${budgetNote}`)
  }
}

test('stage-four route caps check each resource type', () => {
  assert.deepEqual(targets, {
    initial: { js: 76_500, css: 13_600 },
    list: { js: 74_500, css: 12_750 },
    article: { js: 114_750, css: 12_750 },
  })
  for (const name of Object.keys(targets)) {
    assert.doesNotThrow(() => assertHeadroom(name, targets[name]))
    for (const type of ['js', 'css']) {
      assert.throws(() => assertHeadroom(name, { ...targets[name], [type]: targets[name][type] + 1 }),
        new RegExp(`${name} ${type}:.*${name === 'list' && type === 'js' ? 'explicit gzip cap' : '15% headroom'}`))
    }
  }
})

test('stage-four measurements include the transitive static closure and deduplicate shared assets', async () => {
  const manifest = {
    route: { file: 'route.js', imports: ['left', 'right'], css: ['route.css'] },
    left: { file: 'left.js', imports: ['shared'], css: ['shared.css'] },
    right: { file: 'right.js', imports: ['shared'], css: ['shared.css'] },
    shared: { file: 'shared.js', imports: ['left'], css: ['shared.css'] },
  }
  const reads = new Map()
  const measured = await measureClosure(manifest, 'route', async file => {
    reads.set(file, (reads.get(file) ?? 0) + 1)
    return Buffer.from(file)
  })
  const files = ['route.js', 'left.js', 'right.js', 'shared.js', 'route.css', 'shared.css']
  assert.deepEqual(new Set(measured.files), new Set(files))
  assert.equal(reads.size, files.length)
  assert.ok([...reads.values()].every(count => count === 1))
  for (const type of ['js', 'css']) {
    assert.equal(measured[type], files.filter(file => file.endsWith(`.${type}`))
      .reduce((total, file) => total + gzipSync(Buffer.from(file)).byteLength, 0))
  }
})

// npm test runs before building. Only an explicit post-build invocation may
// inspect build artifacts: BLOG_STAGE4_BUILD=1 node --test tests/blog-stage4-budget.test.mjs
// This reads the actual private manifest/assets, never an old budget report.
test('fresh build keeps list under its explicit cap and other closures retain 15% headroom', {
  skip: process.env.BLOG_STAGE4_BUILD !== '1' && 'Run explicitly after building with BLOG_STAGE4_BUILD=1',
}, async () => {
  const manifest = JSON.parse(await readFile(privateManifestPath, 'utf8'))
  const entries = {
    initial: 'index.html',
    list: 'src/views/BlogListView.vue',
    article: 'src/views/BlogPostView.vue',
  }
  assert.equal(manifest[entries.initial]?.isEntry, true)
  for (const name of ['list', 'article']) assert.equal(manifest[entries[name]]?.isDynamicEntry, true)
  for (const [name, entry] of Object.entries(entries)) {
    const measured = await measureClosure(manifest, entry, file => readFile(resolve('site-dist', file)))
    assertHeadroom(name, measured)
  }
})
