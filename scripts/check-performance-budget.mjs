import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { privateManifestPath } from './private-build-manifest.mjs'

export const ROUTE_ENTRIES = [
  'AboutView', 'AdminView', 'BlogListView', 'BlogPostView', 'CoupleAdminView',
  'CoupleView', 'GuestbookView', 'NestView', 'NotFoundView', 'TodosView',
  'TravelView', 'YearbookView',
]

// Current route-closure gzip caps; BlogList is explicitly capped at 74,500 B.
// Common chunks are counted once per route, as the browser needs them on first visit.
export const ROUTE_BUDGETS = {
  AboutView: { js: 80_000, css: 13_000 },
  AdminView: { js: 85_000, css: 14_000 },
  BlogListView: { js: 74_500, css: 15_000 },
  BlogPostView: { js: 135_000, css: 15_000 },
  CoupleAdminView: { js: 90_000, css: 15_000 },
  CoupleView: { js: 90_000, css: 15_000 },
  GuestbookView: { js: 85_000, css: 14_000 },
  NestView: { js: 375_000, css: 20_000 },
  NotFoundView: { js: 32_000, css: 2_000 },
  TodosView: { js: 85_000, css: 14_000 },
  TravelView: { js: 95_000, css: 15_000 },
  YearbookView: { js: 90_000, css: 14_000 },
}

export function collectClosure(manifest, entryKey) {
  const seen = new Set()
  const files = new Set()
  function collect(key) {
    if (seen.has(key)) return
    const item = manifest[key]
    assert.ok(item, `Missing manifest dependency: ${key}`)
    seen.add(key)
    files.add(item.file)
    for (const css of item.css ?? []) files.add(css)
    for (const dependency of item.imports ?? []) collect(dependency)
  }
  collect(entryKey)
  return files
}

export async function measureClosure(manifest, entryKey, readAsset) {
  const files = collectClosure(manifest, entryKey)
  const gzipBytes = {}
  for (const file of files) gzipBytes[file] = gzipSync(await readAsset(file)).byteLength
  return {
    files: [...files],
    gzipBytes,
    js: Object.entries(gzipBytes).filter(([file]) => file.endsWith('.js')).reduce((sum, [, value]) => sum + value, 0),
    css: Object.entries(gzipBytes).filter(([file]) => file.endsWith('.css')).reduce((sum, [, value]) => sum + value, 0),
  }
}

async function run() {
  const manifest = JSON.parse(await readFile(privateManifestPath, 'utf8'))
  const routeEntries = Object.fromEntries(ROUTE_ENTRIES.map((name) => {
    const key = `src/views/${name}.vue`
    assert.ok(manifest[key]?.isDynamicEntry, `Expected lazy route entry ${key}`)
    return [name, key]
  }))
  const entry = Object.keys(manifest).find((key) => manifest[key].isEntry)
  assert.ok(entry, 'Expected one initial application entry')
  const initial = await measureClosure(manifest, entry, (file) => readFile(resolve('site-dist', file)))
  const initialFiles = initial.gzipBytes
  const initialCss = initial.css
  const initialJsBytes = initial.js
  const nestView = Object.values(manifest).find((item) => item.file.includes('/NestView-'))
  const nest = Object.values(manifest).find((item) => item.file.includes('/NestExperience-'))
  const three = Object.values(manifest).find((item) => item.file.includes('/three-'))
  assert.ok(nestView && nest && three, 'Nest shell, experience, and Three.js must remain separate chunks')
  const nestBytes = gzipSync(await readFile(resolve('site-dist', nest.file))).byteLength
  const threeBytes = gzipSync(await readFile(resolve('site-dist', three.file))).byteLength
  const routeBudgets = {}
  for (const [name, key] of Object.entries(routeEntries)) {
    const measured = await measureClosure(manifest, key, (file) => readFile(resolve('site-dist', file)))
    const limits = ROUTE_BUDGETS[name]
    for (const type of ['js', 'css']) {
      assert.ok(measured[type] <= limits[type],
        `${name} ${type}: ${measured[type]} gzip bytes exceeds ${limits[type]}`)
    }
    routeBudgets[name] = { gzipBytes: { js: measured.js, css: measured.css }, limits, files: measured.files }
  }

  const allManifestFiles = new Set()
  for (const item of Object.values(manifest)) {
    if (item.file) allManifestFiles.add(item.file)
    for (const css of item.css ?? []) allManifestFiles.add(css)
  }
  let totalJsGzipBytes = 0
  let totalCssGzipBytes = 0
  let jsCount = 0
  let cssCount = 0
  let otherCount = 0
  for (const file of allManifestFiles) {
    if (file.endsWith('.js')) {
      jsCount += 1
      totalJsGzipBytes += gzipSync(await readFile(resolve('site-dist', file))).byteLength
    } else if (file.endsWith('.css')) {
      cssCount += 1
      totalCssGzipBytes += gzipSync(await readFile(resolve('site-dist', file))).byteLength
    } else {
      otherCount += 1
    }
  }

  const limits = { initialJs: 90_000, initialCss: 16_000, nest: 54_000, three: 200_000 }
  const gzipBytes = { initialJs: initialJsBytes, initialCss, nest: nestBytes, three: threeBytes }
  const checks = [
    ...Object.entries(gzipBytes).map(([name, actual]) => {
      const limit = limits[name]
      return {
        name,
        category: 'bundle',
        actual,
        limit,
        unit: 'bytes',
        headroomBytes: limit - actual,
        utilizationPct: Number(((actual / limit) * 100).toFixed(1)),
        passed: actual <= limit,
      }
    }),
    ...Object.entries(routeBudgets).flatMap(([route, data]) =>
      (['js', 'css']).map((type) => {
        const actual = data.gzipBytes[type]
        const limit = data.limits[type]
        return {
          name: `${route}.${type}`,
          category: 'route',
          actual,
          limit,
          unit: 'bytes',
          headroomBytes: limit - actual,
          utilizationPct: Number(((actual / limit) * 100).toFixed(1)),
          passed: actual <= limit,
        }
      }),
    ),
  ]

  const result = {
    measuredAt: new Date().toISOString(),
    gzipBytes,
    limits,
    summary: {
      totalJsGzipBytes,
      totalCssGzipBytes,
      assetCounts: { total: allManifestFiles.size, js: jsCount, css: cssCount, other: otherCount },
      passed: checks.every((c) => c.passed),
      checks,
    },
    initialFiles,
    routes: routeBudgets,
  }
  for (const [key, value] of Object.entries(result.gzipBytes)) {
    assert.ok(value <= result.limits[key], `${key}: ${value} exceeds ${result.limits[key]}`)
  }
  assert.ok(!initial.files.some((file) => /\/(three|NestView|NestExperience)-/.test(file)), 'Nest must remain lazy loaded')
  await mkdir('output', { recursive: true })
  await writeFile('output/performance-budget.json', JSON.stringify(result, null, 2))
  console.log(JSON.stringify(result, null, 2))
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await run()
