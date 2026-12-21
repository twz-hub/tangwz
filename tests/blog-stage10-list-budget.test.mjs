import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { collectClosure } from '../scripts/check-performance-budget.mjs'
import { privateManifestPath } from '../scripts/private-build-manifest.mjs'

const index = 'index.html'
const list = 'src/views/BlogListView.vue'
const archive = 'src/components/BlogAnnualArchive.vue'
const limit = 76_500
const block69Target = 74_500
// npm test runs before build; validate emitted artifacts only after a fresh build.
const builtOnly = { skip: process.env.BLOG_STAGE10_BUILD !== '1' && 'Run after integration build with BLOG_STAGE10_BUILD=1' }

test('annual archive has an explicit user-opened lazy boundary in list source', async () => {
  const source = await readFile(new URL('../src/views/BlogListView.vue', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /^import\s+BlogAnnualArchive/m)
  assert.match(source, /import\('@\/components\/BlogAnnualArchive\.vue'\)/)
  assert.match(source, /<details[^>]+class="archive-disclosure"[^>]+@toggle="openArchive"/)
  assert.match(source, /<component :is="archivePanel" v-if="archivePanel" v-model="archiveFilter" :posts="posts" :partial="hasMore"/)
})

async function readManifest() {
  return JSON.parse(await readFile(privateManifestPath, 'utf8'))
}

async function measure(manifest, entry) {
  const files = collectClosure(manifest, entry)
  let js = 0
  for (const file of files) {
    if (file.endsWith('.js')) js += gzipSync(await readFile(resolve('site-dist', file))).byteLength
  }
  return { files, js }
}

test('archive chart stays outside the cold BlogList route closure and can load only as a dynamic chunk', builtOnly, async () => {
  const manifest = await readManifest()
  assert.equal(manifest[list]?.isDynamicEntry, true, 'BlogList remains an independent lazy route')
  const coldFiles = new Set([...collectClosure(manifest, index), ...collectClosure(manifest, list)])
  const archiveEntry = manifest[archive]
  assert.ok(archiveEntry, 'the archive component is emitted and measurable')
  assert.equal(coldFiles.has(archiveEntry.file), false, 'the archive chart is absent from the cold route closure')

  const listAsset = await readFile(resolve('site-dist', manifest[list].file), 'utf8')
  assert.match(listAsset, /import\(/, 'the route contains an explicit async import edge')
  assert.doesNotMatch(listAsset, /年度归档 · 每月文章数/, 'chart interface is not embedded in the cold route chunk')

  const cold = await measure(manifest, list)
  assert.ok(cold.js <= limit, `BlogList cold JavaScript ${cold.js} gzip bytes exceeds ${limit}`)
  assert.ok(cold.js <= block69Target, `Block69 BlogList cold JavaScript ${cold.js} gzip bytes must be <= ${block69Target} with at least 2 KB headroom`)
})

test('Block112/113 loaded-filter suggestions and single-clause recovery stay inside the existing lazy empty-state chunk', builtOnly, async () => {
  const manifest = await readManifest()
  const key = 'src/components/BlogListEmpty.vue'
  const empty = manifest[key]
  assert.ok(empty && manifest[list].dynamicImports.includes(key), 'the existing empty-state import edge remains explicit')
  const cold = new Set([...collectClosure(manifest, index), ...collectClosure(manifest, list)])
  for (const file of [empty.file, ...(empty.css ?? [])]) assert.equal(cold.has(file), false, `${file} stays outside the cold list`)
  const routeCode = await readFile(resolve('site-dist', manifest[list].file), 'utf8')
  const emptyCode = await readFile(resolve('site-dist', empty.file), 'utf8')
  assert.doesNotMatch(routeCode, /suggestion-chip|search-suggestions|clause-recovery|recoveries|按已加载|仅移除/)
  assert.match(emptyCode, /suggestion-chip/)
  assert.match(emptyCode, /clause-recovery/)
  assert.match(emptyCode, /按已加载/)
  assert.match(emptyCode, /仅移除/)
})

test('archive-open dependency closure is reported separately from the cold list closure', builtOnly, async () => {
  const manifest = await readManifest()
  const coldFiles = new Set([...collectClosure(manifest, index), ...collectClosure(manifest, list)])
  const archive = manifest['src/components/BlogAnnualArchive.vue']
  assert.ok(archive)
  assert.equal(coldFiles.has(archive.file), false)
  const opened = collectClosure(manifest, 'src/components/BlogAnnualArchive.vue')
  assert.ok(opened.has(archive.file))
  const bytes = await readFile(resolve('site-dist', archive.file))
  assert.ok(gzipSync(bytes).byteLength > 0, 'archive chunk is sized from the real emitted artifact')
})
