import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { collectClosure } from '../scripts/check-performance-budget.mjs'
import { privateManifestPath } from '../scripts/private-build-manifest.mjs'

const list = 'src/views/BlogListView.vue'
const limit = 76_500
const block69Target = 74_500
// npm test runs before build; validate emitted artifacts only after a fresh build.
const builtOnly = { skip: process.env.BLOG_STAGE10_BUILD !== '1' && 'Run after integration build with BLOG_STAGE10_BUILD=1' }

test('removed archive controls and their route-state bindings stay absent', async () => {
  const source = await readFile(new URL('../src/views/BlogListView.vue', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /BlogAnnualArchive|archivePanel|archiveFilter|openArchive|archive-disclosure/)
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

test('BlogList cold closure remains within the unchanged gzip budget', builtOnly, async () => {
  const manifest = await readManifest()
  assert.equal(manifest[list]?.isDynamicEntry, true, 'BlogList remains an independent lazy route')
  const cold = await measure(manifest, list)
  assert.ok(cold.js <= limit, `BlogList cold JavaScript ${cold.js} gzip bytes exceeds ${limit}`)
  assert.ok(cold.js <= block69Target, `Block69 BlogList cold JavaScript ${cold.js} gzip bytes must be <= ${block69Target} with at least 2 KB headroom`)
})
