import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { privateManifestPath } from './private-build-manifest.mjs'

const manifest = JSON.parse(await readFile(privateManifestPath, 'utf8'))
const entry = Object.keys(manifest).find((key) => manifest[key].isEntry)
const seen = new Set()
const files = new Set()
function collect(key) {
  if (seen.has(key)) return
  seen.add(key)
  const item = manifest[key]
  files.add(item.file)
  for (const css of item.css ?? []) files.add(css)
  for (const dependency of item.imports ?? []) collect(dependency)
}
collect(entry)
const sizes = {}
for (const file of files) sizes[file] = gzipSync(await readFile(`site-dist/${file}`)).byteLength
const initialJs = Object.entries(sizes).filter(([file]) => file.endsWith('.js')).reduce((sum, [, value]) => sum + value, 0)
const initialCss = Object.entries(sizes).filter(([file]) => file.endsWith('.css')).reduce((sum, [, value]) => sum + value, 0)
const nest = Object.values(manifest).find((item) => item.file.includes('/NestView-'))
const three = Object.values(manifest).find((item) => item.file.includes('/three-'))
const nestBytes = gzipSync(await readFile(`site-dist/${nest.file}`)).byteLength
const threeBytes = gzipSync(await readFile(`site-dist/${three.file}`)).byteLength
const result = { measuredAt: new Date().toISOString(), gzipBytes: { initialJs, initialCss, nest: nestBytes, three: threeBytes }, limits: { initialJs: 90000, initialCss: 16000, nest: 60000, three: 200000 }, initialFiles: sizes }
for (const [key, value] of Object.entries(result.gzipBytes)) assert.ok(value <= result.limits[key], `${key}: ${value} exceeds ${result.limits[key]}`)
assert.ok(![...files].some((file) => /\/(three|NestView)-/.test(file)), 'Nest must remain lazy loaded')
await mkdir('output', { recursive: true })
await writeFile('output/performance-budget.json', JSON.stringify(result, null, 2))
console.log(JSON.stringify(result, null, 2))
