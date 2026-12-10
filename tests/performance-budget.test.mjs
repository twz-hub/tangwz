import assert from 'node:assert/strict'
import { test } from 'node:test'
import { measureClosure } from '../scripts/check-performance-budget.mjs'

test('route bundle closure counts shared files once and excludes deferred imports', async () => {
  const manifest = {
    route: {
      file: 'assets/route.js',
      imports: ['shared', 'feature'],
      dynamicImports: ['deferred'],
      css: ['assets/route.css'],
    },
    shared: { file: 'assets/shared.js', css: ['assets/shared.css'] },
    feature: { file: 'assets/feature.js', imports: ['shared'], css: ['assets/shared.css'] },
    deferred: { file: 'assets/deferred.js', css: ['assets/deferred.css'] },
  }
  const assets = new Map([
    ['assets/route.js', 'route'],
    ['assets/shared.js', 'shared'],
    ['assets/feature.js', 'feature'],
    ['assets/route.css', 'route-css'],
    ['assets/shared.css', 'shared-css'],
    ['assets/deferred.js', 'not-loaded'],
    ['assets/deferred.css', 'not-loaded-css'],
  ])

  const measured = await measureClosure(manifest, 'route', async (file) => {
    assert.ok(assets.has(file), `unexpected asset ${file}`)
    return Buffer.from(assets.get(file))
  })

  assert.deepEqual(new Set(measured.files), new Set([
    'assets/route.js', 'assets/shared.js', 'assets/feature.js',
    'assets/route.css', 'assets/shared.css',
  ]))
  assert.ok(measured.js > 0)
  assert.ok(measured.css > 0)
  assert.equal('assets/deferred.js' in measured.gzipBytes, false)
})

test('route bundle analysis fails clearly when a static dependency is absent', async () => {
  await assert.rejects(
    measureClosure({ route: { file: 'assets/route.js', imports: ['missing'] } }, 'route', async () => Buffer.from('x')),
    /Missing manifest dependency: missing/,
  )
})
