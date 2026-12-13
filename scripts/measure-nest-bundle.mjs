import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { collectClosure } from './check-performance-budget.mjs'

export const NEST_ENTRY = 'src/views/NestView.vue'

function assetPath(file) {
  assert.ok(typeof file === 'string' && file.length > 0 && !file.includes('\\') &&
    !file.includes('\0') && !file.includes('?') && !file.includes('#') &&
    !isAbsolute(file) && !/^[a-z][a-z\d+.-]*:/i.test(file) &&
    file.split('/').every(part => part && part !== '.' && part !== '..'),
  `Invalid manifest asset path: ${file}`)
  return file
}

export function validateManifest(manifest) {
  assert.ok(manifest && typeof manifest === 'object' && !Array.isArray(manifest), 'Expected a Vite manifest object')
  assert.ok(Object.keys(manifest).length > 0, 'Manifest must not be empty')
  for (const [key, item] of Object.entries(manifest)) {
    assert.ok(item && typeof item === 'object' && !Array.isArray(item), `Invalid manifest entry: ${key}`)
    assetPath(item.file)
    for (const field of ['imports', 'dynamicImports', 'css', 'assets']) {
      assert.ok(item[field] === undefined || Array.isArray(item[field]), `Expected ${key}.${field} array`)
      for (const value of item[field] ?? []) {
        if (field === 'imports' || field === 'dynamicImports') {
          assert.ok(typeof value === 'string' && Object.hasOwn(manifest, value), `Missing manifest dependency: ${value}`)
        } else assetPath(value)
      }
    }
  }
}

function staticKeys(manifest, entry) {
  const seen = new Set()
  function visit(key) {
    if (seen.has(key)) return
    assert.ok(Object.hasOwn(manifest, key), `Missing manifest dependency: ${key}`)
    seen.add(key)
    for (const dependency of manifest[key].imports ?? []) visit(dependency)
  }
  visit(entry)
  return [...seen].sort()
}

function closureFiles(manifest, entry) {
  // Reuse the same JS/CSS traversal as the enforced route budgets. Manifest
  // assets (fonts/images) are extra here, not a change to those budgets.
  const files = collectClosure(manifest, entry)
  for (const key of staticKeys(manifest, entry)) {
    for (const file of manifest[key].assets ?? []) files.add(file)
  }
  return [...files].sort()
}

function summary(files, inventory) {
  const sorted = [...new Set(files)].sort()
  const result = { files: sorted, count: sorted.length, rawBytes: 0, gzipBytes: 0,
    estimatedTransferBytes: 0,
    js: { rawBytes: 0, gzipBytes: 0, estimatedTransferBytes: 0 },
    css: { rawBytes: 0, gzipBytes: 0, estimatedTransferBytes: 0 },
    other: { rawBytes: 0, gzipBytes: 0, estimatedTransferBytes: 0 } }
  for (const file of sorted) {
    const item = inventory[file]
    const kind = file.endsWith('.js') ? 'js' : file.endsWith('.css') ? 'css' : 'other'
    for (const field of ['rawBytes', 'gzipBytes']) {
      result[field] += item[field]
      result[kind][field] += item[field]
    }
    const estimatedTransferBytes = kind === 'other' ? item.rawBytes : item.gzipBytes
    result.estimatedTransferBytes += estimatedTransferBytes
    result[kind].estimatedTransferBytes += estimatedTransferBytes
  }
  return result
}

export async function measureNestBundle(manifest, readAsset, nestEntry = NEST_ENTRY) {
  validateManifest(manifest)
  assert.ok(manifest[nestEntry]?.isDynamicEntry, `Expected lazy Nest entry: ${nestEntry}`)
  const initialEntries = Object.keys(manifest).filter(key => manifest[key].isEntry).sort()
  assert.ok(initialEntries.length > 0, 'Expected an initial application entry')
  const allFiles = [...new Set(Object.values(manifest).flatMap(item =>
    [item.file, ...(item.css ?? []), ...(item.assets ?? [])]))].sort()
  const inventory = {}
  // Always check the full manifest, including optional and unrelated chunks.
  for (const file of allFiles) {
    const bytes = await readAsset(file)
    assert.ok(Buffer.isBuffer(bytes) || bytes instanceof Uint8Array, `Expected bytes for ${file}`)
    inventory[file] = {
      rawBytes: bytes.byteLength,
      gzipBytes: gzipSync(bytes).byteLength,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    }
  }
  const nestFiles = closureFiles(manifest, nestEntry)
  const nestSet = new Set(nestFiles)
  const topLevelRoutes = new Set(Object.keys(manifest).filter(key => /^src\/views\/.+\.vue$/.test(key)))
  const deferredEntries = new Set()
  const scanned = new Set()
  function discover(entry) {
    for (const key of staticKeys(manifest, entry)) {
      if (scanned.has(key)) continue
      scanned.add(key)
      for (const deferred of manifest[key].dynamicImports ?? []) {
        if (!topLevelRoutes.has(deferred) && !deferredEntries.has(deferred)) {
          deferredEntries.add(deferred)
          discover(deferred)
        }
      }
    }
  }
  discover(nestEntry)
  // The application shell contains the router's entire dynamic route table.
  // Other top-level routes are not optional Nest features.
  const optionalEntries = [...deferredEntries].filter(key => !topLevelRoutes.has(key)).sort()
  const optional = Object.fromEntries(optionalEntries.map(key => [key, {
    staticKeys: staticKeys(manifest, key),
    standalone: summary(closureFiles(manifest, key), inventory),
    additionalOverNest: summary(closureFiles(manifest, key).filter(file => !nestSet.has(file)), inventory),
  }]))
  const optionalFiles = optionalEntries.flatMap(key => closureFiles(manifest, key)).filter(file => !nestSet.has(file))
  return {
    schemaVersion: 1,
    compression: 'gzip uses node:zlib defaults (level 6), summed per file; estimatedTransferBytes assumes JS/CSS are gzip-served and other assets are raw. This is a size estimate, not observed Pages Content-Encoding or transfer timing.',
    scope: 'Manifest static imports only per closure; optional chunks are recursive dynamic descendants excluding top-level routes. Shared files counted once per summary; optional rows overlap.',
    runtime: { node: process.versions.node, zlib: process.versions.zlib },
    initial: summary(initialEntries.flatMap(key => closureFiles(manifest, key)), inventory),
    nest: { entry: nestEntry, staticKeys: staticKeys(manifest, nestEntry), ...summary(nestFiles, inventory) },
    optional,
    optionalUnionAdditionalOverNest: summary(optionalFiles, inventory),
    routes: Object.fromEntries([...topLevelRoutes].sort().map(key => [key, summary(closureFiles(manifest, key), inventory)])),
    manifestTotals: summary(allFiles, inventory),
    inventory,
  }
}

async function main(args) {
  const options = { '--dist': 'site-dist', '--manifest': 'output/build/manifest.json' }
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index]
    assert.ok(['--dist', '--manifest', '--output', '--label'].includes(key) && args[index + 1] &&
      !args[index + 1].startsWith('--'), 'Usage: node scripts/measure-nest-bundle.mjs [--dist DIR] [--manifest FILE] [--output JSON] [--label NAME]')
    options[key] = args[index + 1]
  }
  const root = await realpath(resolve(options['--dist']))
  const manifest = JSON.parse(await readFile(resolve(options['--manifest']), 'utf8'))
  const result = await measureNestBundle(manifest, async file => {
    const fullPath = await realpath(resolve(root, assetPath(file)))
    const fromRoot = relative(root, fullPath)
    assert.ok(fromRoot && fromRoot !== '..' && !fromRoot.startsWith(`..${sep}`) && !isAbsolute(fromRoot),
      `Asset escapes build directory: ${file}`)
    return readFile(fullPath)
  })
  if (options['--label']) result.label = options['--label']
  const json = JSON.stringify(result, null, 2) + '\n'
  if (options['--output']) {
    await mkdir(dirname(resolve(options['--output'])), { recursive: true })
    await writeFile(resolve(options['--output']), json)
  } else process.stdout.write(json)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main(process.argv.slice(2))
