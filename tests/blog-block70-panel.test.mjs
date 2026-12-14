import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parse } from '@vue/compiler-sfc'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('Block70 series location filters are client-only, distinguish unavailable storage, and preserve the 13-item bound', () => {
  const source = read('src/components/BlogSeriesProgress.vue')
  assert.match(source, /visibleItems = computed\(\(\) => progress\.value\?\.items\.filter/)
  assert.match(source, /value="unavailable">暂不可读取/)
  assert.match(source, /筛选只改变列表，不会重新读取或写入记录/)
  assert.match(source, /v-for="item in visibleItems"/)
  assert.match(source, /deriveBlogSeriesProgress\(props\.posts, readReadingMemory\)/)
  assert.doesNotMatch(source, /fetch\s*\(|setInterval|localStorage\.set|sessionStorage\.set/)
  assert.match(read('src/lib/blog-series-progress.ts'), /posts\.slice\(0, 13\)/)
  const component = parse(source).descriptor
  assert.deepEqual(component.errors ?? [], [])
})

test('Block70 offline inventory filters latest loaded rows and bulk selection is limited to visible entries', () => {
  const source = read('src/components/BlogOfflineLibrary.vue')
  assert.match(source, /visibleEntries = computed\(\(\) => entries\.value\.filter/)
  assert.match(source, /筛选依据最近读取的有效期，不自动刷新/)
  assert.match(source, /v-for="entry in visibleEntries"/)
  assert.match(source, /\.\.\.visibleEntries\.value\.map\(entry => entry\.slug\)/)
  assert.match(source, /选择当前显示副本/)
  assert.match(source, /确认时重新读取并保留已变化副本/)
  assert.doesNotMatch(source, /setInterval|navigator\.storage|navigator\.storage\.estimate/)
  const component = parse(source).descriptor
  assert.deepEqual(component.errors ?? [], [])
})
