import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

const source = readFileSync(new URL('../src/lib/home-activity-wall.ts', import.meta.url), 'utf8')
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const module = { exports: {} }
vm.runInNewContext(code, { module, exports: module.exports })
const { buildHomeActivityWall, filterHomeActivityWall } = module.exports

const post = (slug, created_at, extra = {}) => ({
  slug, author: 'tangwz', title: `Title ${slug}`, summary: `Summary ${slug}`,
  tags: '', created_at, updated_at: created_at, ...extra,
})
const moment = (id, created_at, extra = {}) => ({
  id, author: 'lixq', content: `Moment ${id}`, created_at, ...extra,
})

test('normalizes bounded recent inputs with exact source-qualified keys and stable time ordering', () => {
  const posts = [post('same', 100), post('newer', 300), post('same', 400), post('not-read', 900)]
  const moments = [moment(1, 200), moment(2, 250), moment(3, 1000)]
  const items = buildHomeActivityWall(posts, moments)
  assert.deepEqual(Array.from(items, item => item.key), [
    'post:newer', 'moment:2', 'moment:1', 'post:same',
  ])
  assert.deepEqual(Array.from(items, item => item.kind), ['post', 'moment', 'moment', 'post'])
  assert.equal(items.some(item => item.key === 'moment:3' || item.key === 'post:not-read'), false)
})

test('rejects malformed entries, invalid timestamps, and unsupported authors safely', () => {
  const posts = [
    post('no-author', 1, { author: 'admin' }),
    post('bad-time', Infinity),
    post('valid', 4),
  ]
  const moments = [
    moment(0, 1),
    moment(5, 5),
  ]
  assert.deepEqual(Array.from(buildHomeActivityWall(posts, moments), item => item.key), ['moment:5', 'post:valid'])
  assert.deepEqual(Array.from(buildHomeActivityWall(null, undefined)), [])
})

test('retains a published post with an empty summary and displays a truthful fallback', () => {
  const items = buildHomeActivityWall([post('empty-summary', 60, { summary: '' })], [])
  assert.equal(items.length, 1)
  assert.equal(items[0].key, 'post:empty-summary')
  assert.equal(items[0].text, '本文暂无摘要。')
})

test('accepts the full API slug limit on the home activity wall', () => {
  const slug = 'a'.repeat(200)
  const items = buildHomeActivityWall([post(slug, 60)], [])
  assert.equal(items.length, 1)
  assert.equal(items[0].href, `/blog/${slug}`)
})

test('retains a public moment with empty text and explains that photos are not shown', () => {
  const items = buildHomeActivityWall([], [moment(9, 50, { content: ' \n\t' })])
  assert.equal(items.length, 1)
  assert.equal(items[0].key, 'moment:9')
  assert.match(items[0].text, /没有文字/)
  assert.match(items[0].text, /不展示照片/)
})

test('filters independently by activity kind and author without changing source items', () => {
  const items = buildHomeActivityWall([
    post('tangwz-post', 10), post('lixq-post', 20, { author: 'lixq' }),
  ], [moment(1, 30), moment(2, 40, { author: 'tangwz' })])
  assert.deepEqual(Array.from(filterHomeActivityWall(items, { kind: 'posts', author: 'all' }), item => item.key), [
    'post:lixq-post', 'post:tangwz-post',
  ])
  assert.deepEqual(Array.from(filterHomeActivityWall(items, { kind: 'all', author: 'tangwz' }), item => item.key), [
    'moment:2', 'post:tangwz-post',
  ])
  assert.deepEqual(Array.from(filterHomeActivityWall(items, { kind: 'moments', author: 'lixq' }), item => item.key), [
    'moment:1',
  ])
  assert.deepEqual(Array.from(filterHomeActivityWall(items, { kind: 'unknown', author: 'all' })), [])
  assert.equal(items.length, 4)
})

test('bounds Unicode excerpts by code point and does not mutate input arrays or records', () => {
  const long = '🙂漢字'.repeat(100)
  const posts = [post('unicode', 20, { title: long, summary: long })]
  const moments = [moment(7, 30, { content: long })]
  const beforePosts = structuredClone(posts)
  const beforeMoments = structuredClone(moments)
  const items = buildHomeActivityWall(posts, moments)
  const title = items.find(item => item.kind === 'post').title
  const summary = items.find(item => item.kind === 'post').text
  const excerpt = items.find(item => item.kind === 'moment').text
  assert.equal(Array.from(title).length, 121)
  assert.equal(Array.from(summary).length, 281)
  assert.equal(Array.from(excerpt).length, 281)
  assert.ok(summary.endsWith('…'))
  assert.deepEqual(posts, beforePosts)
  assert.deepEqual(moments, beforeMoments)
})
