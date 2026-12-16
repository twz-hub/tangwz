import assert from 'node:assert/strict'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { measureNestBundle, NEST_ENTRY, validateManifest } from '../scripts/measure-nest-bundle.mjs'

function fixture() {
  const manifest = {
    'index.html': { file: 'assets/index.js', isEntry: true, imports: ['shared'], dynamicImports: [NEST_ENTRY, 'src/views/OtherView.vue'] },
    [NEST_ENTRY]: { file: 'assets/nest.js', isDynamicEntry: true, imports: ['index.html', 'shared'], dynamicImports: ['photo', 'diary'], css: ['assets/nest.css'] },
    shared: { file: 'assets/shared.js', imports: ['cycle'], assets: ['assets/font.woff2'] },
    cycle: { file: 'assets/cycle.js', imports: ['shared'], css: ['assets/nest.css'] },
    photo: { file: 'assets/photo.js', imports: ['shared'], dynamicImports: ['encoder'], css: ['assets/optional.css'] },
    diary: { file: 'assets/diary.js', imports: ['shared'], dynamicImports: ['encoder'], css: ['assets/optional.css'] },
    encoder: { file: 'assets/encoder.js', imports: ['photo'] },
    'src/views/OtherView.vue': { file: 'assets/other.js', isDynamicEntry: true, dynamicImports: ['not-nest'] },
    'not-nest': { file: 'assets/not-nest.js' },
  }
  const files = [...new Set(Object.values(manifest).flatMap(item => [item.file, ...(item.css ?? []), ...(item.assets ?? [])]))]
  const assets = Object.fromEntries(files.map(file => [file, Buffer.from(file.repeat(12))]))
  return { manifest, assets }
}

async function measure({ manifest, assets }) {
  return measureNestBundle(manifest, async file => {
    assert.ok(Object.hasOwn(assets, file), `Missing file: ${file}`)
    return assets[file]
  })
}

test('Nest bundle static closure deduplicates cycles, shared CSS and font assets without dynamic imports', async () => {
  const f = fixture()
  const result = await measure(f)
  assert.deepEqual(result.nest.staticKeys, ['cycle', 'index.html', 'shared', NEST_ENTRY].sort())
  const expected = ['assets/index.js', 'assets/nest.js', 'assets/shared.js', 'assets/cycle.js', 'assets/nest.css', 'assets/font.woff2'].sort()
  assert.deepEqual(result.nest.files, expected)
  assert.equal(result.nest.rawBytes, expected.reduce((sum, file) => sum + f.assets[file].byteLength, 0))
  assert.equal(result.nest.gzipBytes, expected.reduce((sum, file) => sum + gzipSync(f.assets[file]).byteLength, 0))
  assert.equal(result.nest.other.rawBytes, f.assets['assets/font.woff2'].byteLength)
  assert.equal(result.nest.js.estimatedTransferBytes, result.nest.js.gzipBytes)
  assert.equal(result.nest.css.estimatedTransferBytes, result.nest.css.gzipBytes)
  assert.equal(result.nest.other.estimatedTransferBytes, result.nest.other.rawBytes)
  assert.equal(result.nest.estimatedTransferBytes,
    result.nest.js.estimatedTransferBytes + result.nest.css.estimatedTransferBytes + result.nest.other.estimatedTransferBytes)
  assert.equal(result.nest.files.includes('assets/photo.js'), false)
})

test('optional chunks follow recursive dynamic imports, break cycles and exclude the router other-route subtree', async () => {
  const result = await measure(fixture())
  assert.deepEqual(Object.keys(result.optional), ['diary', 'encoder', 'photo'])
  assert.deepEqual(result.optionalUnionAdditionalOverNest.files,
    ['assets/diary.js', 'assets/encoder.js', 'assets/optional.css', 'assets/photo.js'])
  assert.deepEqual(result.optional.photo.additionalOverNest.files, ['assets/optional.css', 'assets/photo.js'])
  assert.equal(result.optional.encoder.additionalOverNest.files.includes('assets/photo.js'), true)
  assert.equal(result.optional['not-nest'], undefined)
  assert.ok(result.manifestTotals.files.includes('assets/not-nest.js'))
})

test('totals measure each manifest file once and preserve content hashes deterministically', async () => {
  const f = fixture()
  const reads = []
  const a = await measureNestBundle(f.manifest, async file => { reads.push(file); return f.assets[file] })
  const b = await measure(f)
  assert.equal(reads.length, Object.keys(f.assets).length)
  assert.deepEqual(a, b)
  assert.match(a.inventory['assets/nest.js'].sha256, /^[a-f\d]{64}$/)
  assert.equal(a.manifestTotals.gzipBytes, Object.values(f.assets).reduce((sum, bytes) => sum + gzipSync(bytes).byteLength, 0))
  assert.equal(a.manifestTotals.gzipBytes, a.manifestTotals.js.gzipBytes + a.manifestTotals.css.gzipBytes + a.manifestTotals.other.gzipBytes)
  assert.equal(a.manifestTotals.js.estimatedTransferBytes, a.manifestTotals.js.gzipBytes)
  assert.equal(a.manifestTotals.css.estimatedTransferBytes, a.manifestTotals.css.gzipBytes)
  assert.equal(a.manifestTotals.other.estimatedTransferBytes, a.manifestTotals.other.rawBytes)
  assert.equal(a.manifestTotals.estimatedTransferBytes,
    a.manifestTotals.js.estimatedTransferBytes + a.manifestTotals.css.estimatedTransferBytes + a.manifestTotals.other.estimatedTransferBytes)
  const summaries = [a.initial, a.nest, a.optionalUnionAdditionalOverNest, a.manifestTotals,
    ...Object.values(a.routes),
    ...Object.values(a.optional).flatMap(item => [item.standalone, item.additionalOverNest])]
  for (const summary of summaries) {
    for (const kind of ['js', 'css', 'other']) {
      for (const field of ['rawBytes', 'gzipBytes', 'estimatedTransferBytes']) {
        assert.ok(Number.isFinite(summary[kind][field]) && summary[kind][field] >= 0, `${kind}.${field}`)
      }
      assert.equal(summary[kind].estimatedTransferBytes,
        kind === 'other' ? summary[kind].rawBytes : summary[kind].gzipBytes)
    }
    assert.equal(summary.estimatedTransferBytes,
      summary.js.estimatedTransferBytes + summary.css.estimatedTransferBytes + summary.other.estimatedTransferBytes)
  }
})

test('all static and dynamic manifest edges are validated, including unrelated entries', async () => {
  for (const field of ['imports', 'dynamicImports']) {
    const f = fixture()
    f.manifest['not-nest'][field] = ['missing']
    await assert.rejects(measure(f), /Missing manifest dependency: missing/)
  }
})

test('missing optional assets fail measurement instead of understating totals', async () => {
  const f = fixture()
  delete f.assets['assets/encoder.js']
  await assert.rejects(measure(f), /Missing file: assets\/encoder.js/)
})

test('invalid manifest paths and field shapes fail before asset reads', () => {
  for (const file of ['../secret', '/absolute.js', 'https://host/file.js', 'assets/../bad.js', 'assets\\bad.js', 'assets/a.js?query', 'assets//a.js', 'assets/a.js\0']) {
    assert.throws(() => validateManifest({ entry: { file } }), /Invalid manifest asset path/)
  }
  for (const field of ['imports', 'dynamicImports', 'css', 'assets']) {
    assert.throws(() => validateManifest({ entry: { file: 'assets/a.js', [field]: 'bad' } }), /Expected entry\./)
  }
  for (const value of [null, [], {}, { entry: null }]) assert.throws(() => validateManifest(value))
})

test('Nest must remain lazy and the application must have an initial entry', async () => {
  const f = fixture()
  f.manifest[NEST_ENTRY].isDynamicEntry = false
  await assert.rejects(measure(f), /Expected lazy Nest entry/)
  f.manifest[NEST_ENTRY].isDynamicEntry = true
  f.manifest['index.html'].isEntry = false
  await assert.rejects(measure(f), /Expected an initial application entry/)
})

test('fileURLToPath decodes Windows Unicode drive paths without duplicating the drive', () => {
  assert.equal(
    fileURLToPath(new URL('file:///D:/测试%20项目/小窝%20空间/run%20me.mjs'), { windows: true }),
    'D:\\测试 项目\\小窝 空间\\run me.mjs',
  )
  assert.equal(
    fileURLToPath(new URL('file://server/share/中文%20目录/test.mjs'), { windows: true }),
    '\\\\server\\share\\中文 目录\\test.mjs',
  )
})

test('execFile launches a decoded file URL script in a Unicode and space path', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'windows path 测试 '))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const script = join(directory, '脚本 名称.mjs')
  await writeFile(script, 'process.stdout.write(JSON.stringify({ cwd: process.cwd(), argv: process.argv[1] }))')
  const scriptPath = fileURLToPath(pathToFileURL(script))
  const { stdout } = await promisify(execFile)(process.execPath, [scriptPath], { cwd: directory, encoding: 'utf8' })
  assert.deepEqual(JSON.parse(stdout), { cwd: directory, argv: scriptPath })
})

test('CLI writes repeatable JSON and rejects asset symlinks outside the build', async () => {
  const root = await mkdtemp(join(tmpdir(), 'nest-bundle-中文 space-'))
  const command = fileURLToPath(new URL('../scripts/measure-nest-bundle.mjs', import.meta.url))
  try {
    const f = fixture()
    const dist = join(root, 'dist')
    await mkdir(join(dist, 'assets'), { recursive: true })
    for (const [file, bytes] of Object.entries(f.assets)) await writeFile(join(dist, file), bytes)
    const manifest = join(root, 'manifest.json')
    await writeFile(manifest, JSON.stringify(f.manifest))
    const output = join(root, 'report.json')
    const args = [command, '--dist', dist, '--manifest', manifest, '--output', output, '--label', 'fixture']
    await promisify(execFile)(process.execPath, args)
    const first = await readFile(output, 'utf8')
    assert.equal(JSON.parse(first).label, 'fixture')
    await promisify(execFile)(process.execPath, args)
    assert.equal(await readFile(output, 'utf8'), first)
    await writeFile(join(root, 'outside.js'), 'outside')
    await rm(join(dist, 'assets/encoder.js'))
    await symlink(join(root, 'outside.js'), join(dist, 'assets/encoder.js'))
    await assert.rejects(promisify(execFile)(process.execPath, args), /Asset escapes build directory/)
    await assert.rejects(promisify(execFile)(process.execPath, [command, '--unknown']), /Usage:/)
  } finally { await rm(root, { recursive: true, force: true }) }
})
