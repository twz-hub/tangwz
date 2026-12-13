import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { checkPublicBuildFiles, privatizeBuildManifest } from '../scripts/private-build-manifest.mjs'

test('build keeps its dependency graph private and bypasses Pages Functions for known assets', async () => {
  const temporary = await mkdtemp(join(tmpdir(), 'tangwz-build-metadata-'))
  try {
    const directory = join(temporary, 'site-dist')
    const destination = join(temporary, 'output/build/manifest.json')
    await mkdir(join(directory, '.vite'), { recursive: true })
    const manifest = { 'index.html': { file: 'assets/index.js', isEntry: true, dynamicImports: ['src/views/AdminView.vue'] } }
    await writeFile(join(directory, '.vite/manifest.json'), JSON.stringify(manifest))
    await writeFile(join(directory, '_routes.json'), JSON.stringify({ version: 1, include: ['/*'], exclude: ['/assets/*', '/manifest.webmanifest'] }))
    await writeFile(join(directory, 'index.html'), '<script type="module" src="/assets/index.js"></script>')
    await writeFile(join(directory, 'manifest.webmanifest'), '{"name":"Site"}')
    await privatizeBuildManifest(directory, destination)
    assert.deepEqual(JSON.parse(await readFile(destination, 'utf8')), manifest)
    assert.deepEqual((await readdir(directory)).sort(), ['_routes.json', 'index.html', 'manifest.webmanifest'])
    assert.deepEqual(JSON.parse(await readFile(join(directory, '_routes.json'), 'utf8')).exclude, ['/assets/index.js', '/manifest.webmanifest'])
    assert.equal(await readFile(join(directory, 'index.html'), 'utf8'), '<script type="module" src="/assets/index.js"></script>')
    await checkPublicBuildFiles(directory)
  } finally { await rm(temporary, { recursive: true, force: true }) }
})

test('route generation caps exact assets and leaves overflow routed through the metadata guard', async () => {
  const temporary = await mkdtemp(join(tmpdir(), 'tangwz-route-cap-'))
  try {
    const directory = join(temporary, 'site-dist')
    const destination = join(temporary, 'private/manifest.json')
    await mkdir(join(directory, '.vite'), { recursive: true })
    const manifest = { 'index.html': { file: 'assets/index.js', isEntry: true, css: ['assets/index.css'] } }
    for (let i = 0; i < 110; i++) manifest[`asset-${i}`] = { file: `assets/chunk-${i}.js` }
    manifest['asset-overflow'] = { file: 'assets/z-last.js' }
    await writeFile(join(directory, '.vite/manifest.json'), JSON.stringify(manifest))
    await writeFile(join(directory, '_routes.json'), JSON.stringify({ version: 1, include: ['/*'], exclude: ['/assets/*', '/manifest.webmanifest'] }))
    await privatizeBuildManifest(directory, destination)
    const routes = JSON.parse(await readFile(join(directory, '_routes.json'), 'utf8'))
    assert.equal(routes.include.length + routes.exclude.length, 100)
    assert.ok(routes.exclude.includes('/assets/chunk-0.js'))
    assert.ok(!routes.exclude.includes('/assets/z-last.js'))
    assert.ok(!routes.exclude.includes('/assets/.vite/manifest.json'))
  } finally { await rm(temporary, { recursive: true, force: true }) }
})

test('release checks reject internal metadata and source maps anywhere in public output', async () => {
  const temporary = await mkdtemp(join(tmpdir(), 'tangwz-private-assets-'))
  try {
    for (const name of ['assets/index.js.map', '.vite/manifest.json', 'stats.html', 'assets/debug.js']) {
      const directory = join(temporary, name.replaceAll('/', '-'))
      const file = join(directory, name)
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, name === 'assets/debug.js' ? '//# sourceMappingURL=data:application/json;base64,e30=' : '{}')
      await assert.rejects(checkPublicBuildFiles(directory), /must not be published/)
    }
  } finally { await rm(temporary, { recursive: true, force: true }) }
})

test('unexpected Vite metadata aborts packaging before the manifest can be published', async () => {
  const temporary = await mkdtemp(join(tmpdir(), 'tangwz-extra-metadata-'))
  try {
    await mkdir(join(temporary, '.vite'))
    await writeFile(join(temporary, '.vite/manifest.json'), '{"index.html":{"isEntry":true}}')
    await writeFile(join(temporary, '.vite/debug.json'), '{}')
    await assert.rejects(privatizeBuildManifest(temporary, temporary + '-private/manifest.json'), /Unexpected Vite metadata/)
  } finally { await rm(temporary, { recursive: true, force: true }) }
})
