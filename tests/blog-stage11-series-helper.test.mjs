import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { parseBlogCollectionTag } from '../src/lib/blog-collections-minimal.ts'

const transpile = text => ts.transpileModule(text, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} }).outputText
const helperSource = readFileSync(new URL('../src/lib/blog-series-navigation.ts', import.meta.url), 'utf8')
const helperModule = { exports: {} }
vm.runInNewContext(transpile(helperSource), {
  module: helperModule,
  exports: helperModule.exports,
  require(id) {
    if (id === '@/lib/blog-collections-minimal') return { parseBlogCollectionTag }
    if (id === './blog-recommendations.ts') return { rankLoadedBlogRecommendations: () => [] }
    assert.fail(`Unexpected import ${id}`)
  },
})
const { deriveBlogSeries } = helperModule.exports

const plain = value => JSON.parse(JSON.stringify(value))
const summary = (slug, title, tags, created_at) => ({
  slug, title, tags, created_at, updated_at: created_at ?? 0, summary: '', author: 'tangwz',
})
const current = (slug, title, tags, created_at) => ({
  slug, title, tags, created_at, updated_at: created_at, summary: '', author: 'tangwz',
  content_md: '', status: 'published',
})

test('series names have visible display labels without rewriting exact membership or filter tags', () => {
  const tags = '系列:⁠,系列:First⁠Second'
  const groups = deriveBlogSeries(current('current', 'Current', tags, 2), [summary('other', 'Other', tags, 1)])
  assert.deepEqual(plain(groups.map(group => group.label)), ['未命名系列', 'First Second'])
  assert.deepEqual(plain(groups.map(group => group.collectionTo.query.collection)), tags.split(','))
  assert.ok(groups.every(group => group.posts.length === 2))
})

test('copied BOM separators preserve series label word boundaries without rewriting slugs', () => {
  const [group] = deriveBlogSeries(current('current', 'First﻿Second', '系列:Notes', 2), [
    summary('original﻿slug', '', '系列:Notes', 1),
  ])
  assert.deepEqual(plain(group.posts.map(item => item.title)), ['First Second', 'original slug'])
  assert.deepEqual(plain(group.posts.map(item => item.to.params.slug)), ['current', 'original﻿slug'])
})

test('series fallback labels clean slug formatting without rewriting article destinations', () => {
  const [group] = deriveBlogSeries(current('report‮fdp', '', '系列:Notes', 2), [
    summary('­', '', '系列:Notes', 1),
  ])
  assert.deepEqual(plain(group.posts.map(item => item.title)), ['reportfdp', '未命名文章'])
  assert.deepEqual(plain(group.posts.map(item => item.to.params.slug)), ['report‮fdp', '­'])
})

test('word-joiner-only series labels fall back while internal joiners preserve visible word boundaries', () => {
  const [group] = deriveBlogSeries(current('current', '⁠', '系列:Notes', 2), [
    summary('earlier', 'First⁠Second', '系列:Notes', 1),
    summary('⁠', '', '系列:Notes', 0),
  ])
  assert.deepEqual(plain(group.posts.map(item => item.title)), ['current', 'First Second', '未命名文章'])
  assert.deepEqual(plain(group.posts.map(item => item.to.params.slug)), ['current', 'earlier', '⁠'])
})

test('zero-width-space series titles retain readable words or fall back to their slugs', () => {
  const [group] = deriveBlogSeries(current('current', '​', '系列:Notes', 2), [
    summary('earlier', 'First​Second', '系列:Notes', 1),
  ])
  assert.deepEqual(plain(group.posts.map(item => item.title)), ['current', 'First Second'])
})

test('series titles fold repeated display spaces before their cap so visible suffixes survive', () => {
  const [group] = deriveBlogSeries(current('current', 'First' + ' '.repeat(199) + 'Last', '系列:Notes', 2), [
    summary('earlier', 'One \t\r\n Two', '系列:Notes', 1),
  ])
  assert.deepEqual(plain(group.posts.map(item => item.title)), ['First Last', 'One Two'])
})

test('soft-hyphen-only series titles fall back to visible slugs without breaking real word labels', () => {
  const [group] = deriveBlogSeries(current('current', '­', '系列:Notes', 2), [
    summary('earlier', 'read­able', '系列:Notes', 1),
    summary('fallback', '­', '系列:Notes', 0),
  ])
  assert.deepEqual(plain(group.posts.map(item => item.title)), ['current', 'readable', 'fallback'])
})

test('derives exact series groups from a bounded loaded window and preserves current article', () => {
  const groups = deriveBlogSeries(current('current', 'Current', 'Topic, 系列：Road,系列:Road,系列:Other', 200), [
    summary('older', 'Older', '系列：Road', 100),
    summary('newer', 'Newer', '系列:Road, 系列:Other', 300),
    summary('older', 'Duplicate slug', '系列：Road', 50),
    summary('unrelated', 'Unrelated', 'ordinary', 400),
  ])

  assert.deepEqual(plain(groups.map(({ tag, label }) => [tag, label])), [
    ['系列：Road', 'Road（全角冒号）'], ['系列:Road', 'Road（半角冒号）'], ['系列:Other', 'Other'],
  ])
  assert.deepEqual(plain(groups[0].posts.map(item => [item.slug, item.isCurrent])), [['current', true], ['older', false]])
  assert.deepEqual(plain(groups[1].posts.map(item => [item.slug, item.isCurrent])), [['newer', false], ['current', true]])
  assert.equal(groups[0].collectionTo.path, '/blog')
  assert.deepEqual(plain(groups[0].collectionTo.query), { collection: '系列：Road' })
  assert.equal(parseBlogCollectionTag(groups[0].collectionTo.query.collection).tag, '系列：Road', 'the generated filter URL remains parseable')
  assert.equal(groups[0].scopeLabel, '仅含当前文章与已加载文章，不代表完整系列')
  assert.equal(groups[0].orderLabel, '按发布日期排序，非章节顺序')
  assert.deepEqual(plain(groups[1].posts[0].to), { name: 'blog-post', params: { slug: 'newer' } })
})

test('dot-segment slugs cannot produce series links outside article routes', () => {
  for (const slug of ['.', '..']) {
    assert.deepEqual(plain(deriveBlogSeries(current(slug, 'Bad', '系列:Notes', 1), [])), [])
  }
  const [group] = deriveBlogSeries(current('now', 'Now', '系列:Notes', 4), [
    summary('.', 'Dot', '系列:Notes', 3), summary('..', 'Parent', '系列:Notes', 2),
    summary('chapter..one', 'Valid', '系列:Notes', 1),
  ])
  assert.deepEqual(plain(group.posts.map(item => item.slug)), ['now', 'chapter..one'])
})

test('accepts series tags at the shared maximum collection-name length', () => {
  const name = '长'.repeat(80)
  const groups = deriveBlogSeries(current('current', 'Current', `系列:${name}`, 10), [])
  assert.equal(groups.length, 1)
  assert.equal(groups[0].tag, `系列:${name}`)
})

test('uses newest-first date order, stable slug ties, and invalid dates last', () => {
  const groups = deriveBlogSeries(current('current', 'Current', '系列:Timeline', 100), [
    summary('tie-b', 'Tie B', '系列:Timeline', 200),
    summary('tie-a', 'Tie A', '系列:Timeline', 200),
    summary('fractional', 'Fractional', '系列:Timeline', 300.5),
    summary('unsafe', 'Unsafe', '系列:Timeline', Number.MAX_SAFE_INTEGER + 1),
    summary('invalid-z', 'Invalid Z', '系列:Timeline', Number.NaN),
    summary('invalid-a', 'Invalid A', '系列:Timeline', Number.POSITIVE_INFINITY),
  ])
  assert.deepEqual(plain(groups[0].posts.map(({ slug, createdAt }) => [slug, createdAt])), [
    ['tie-a', 200], ['tie-b', 200], ['current', 100], ['fractional', null], ['invalid-a', null], ['invalid-z', null], ['unsafe', null],
  ])
})

test('caps summaries, title, tags, and group count without mutating inputs', () => {
  const currentPost = current('current', 'C'.repeat(300), Array.from({ length: 15 }, (_, i) => `系列:S${i}`).join(','), 500)
  const rows = Array.from({ length: 14 }, (_, index) => summary(`p${index}`, `Title ${index}`, '系列:S0', 400 - index))
  rows.push(summary('too-late', 'Beyond window', '系列:S0', 999))
  const beforeCurrent = structuredClone(currentPost)
  const beforeRows = structuredClone(rows)
  const groups = deriveBlogSeries(currentPost, rows)

  assert.equal(groups.length, 12)
  assert.equal(groups[0].posts.length, 13, 'current plus at most twelve loaded summary positions')
  assert.ok(groups[0].posts.every(item => item.slug !== 'too-late'))
  assert.equal(groups[0].posts.find(item => item.isCurrent).title.length, 200)
  assert.deepEqual(currentPost, beforeCurrent)
  assert.deepEqual(rows, beforeRows)
})

test('series titles keep complete Unicode characters and preserve word boundaries within the title limit', () => {
  const [group] = deriveBlogSeries(current('now', 'a'.repeat(199) + '🌙', '系列:文字', 2), [
    summary('other', '晚霞\r\n落日\t🌙\ud800', '系列:文字', 1),
    summary('exact', 'b'.repeat(198) + '🌙', '系列:文字', 3),
  ])
  assert.deepEqual(plain(group.posts.map(item => item.title)), ['b'.repeat(198) + '🌙', 'a'.repeat(199), '晚霞 落日 🌙'])
})

test('series title C1 controls cannot hide labels and next-line controls preserve word boundaries', () => {
  const [group] = deriveBlogSeries(current('now', '\u009b', '系列:文字', 2), [
    summary('other', '晚霞\u0085落日\u009b 🌙', '系列:文字', 1),
  ])
  assert.deepEqual(plain(group.posts.map(item => item.title)), ['now', '晚霞 落日 🌙'])
})

test('series links omit unencodable slugs and tags while retaining valid supplementary characters', () => {
  const [group] = deriveBlogSeries(current('🌙', 'now', '系列:夜,系列:坏\ud800', 2), [
    summary('bad\udfff', 'invalid', '系列:夜', 3), summary('星🌟', 'valid', '系列:夜', 1),
  ])
  assert.deepEqual(plain(group.posts.map(item => item.slug)), ['🌙', '星🌟'])
  assert.equal(deriveBlogSeries(current('now', 'title', '系列:坏\ud800', 1), []).length, 0)
})

test('directional formatting controls cannot create deceptive series labels or collection links', () => {
  assert.deepEqual(plain(deriveBlogSeries(current('now', 'title', '系列:alpha‮beta', 1), [])), [])
})

test('blank legacy titles fall back to safe article slugs in both navigation labels', () => {
  const [group] = deriveBlogSeries(current('current', '  ', '系列:Notes', 2), [
    summary('other', '\u0001\t', '系列:Notes', 1),
  ])
  assert.deepEqual(plain(group.posts.map(({ slug, title }) => [slug, title])), [
    ['current', 'current'], ['other', 'other'],
  ])
})

test('bidi-only titles fall back to slugs and directional overrides cannot reorder visible series labels', () => {
  const [group] = deriveBlogSeries(current('current', '‮', '系列:Notes', 2), [
    summary('other', 'Chapter ‮1⁦ hidden ⁩', '系列:Notes', 1),
  ])
  assert.deepEqual(plain(group.posts.map(({ slug, title }) => [slug, title])), [
    ['current', 'current'], ['other', 'Chapter 1 hidden'],
  ])
})

test('handles missing current summary membership and rejects malformed/oversized inputs safely', () => {
  const groups = deriveBlogSeries(current('current', 'Current', '系列:Present,系列:bad\u0001tag', 10), [
    summary('x'.repeat(201), 'Invalid slug', '系列:Present', 20),
    summary('oversized-tags', 'Oversized', 'x'.repeat(1001), 30),
    summary('valid', 'Valid', '系列:Present', 20),
  ])
  assert.equal(groups.length, 1)
  assert.deepEqual(plain(groups[0].posts.map(item => item.slug)), ['valid', 'current'])
  assert.deepEqual(plain(deriveBlogSeries(current('bad', 'Bad', '普通标签', 1), [])), [])
  assert.deepEqual(plain(deriveBlogSeries(current('bad', 'Bad', 'x'.repeat(1001), 1), [])), [])
})
