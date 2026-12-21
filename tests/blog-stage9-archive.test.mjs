import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import {
  archiveMonths,
  getBlogArchiveDate,
  matchesBlogArchiveFilter,
  summarizeBlogArchive,
} from '../src/lib/blog-archive.ts'

const source = readFileSync(new URL('../src/views/BlogListView.vue', import.meta.url), 'utf8')
const archive = readFileSync(new URL('../src/components/BlogAnnualArchive.vue', import.meta.url), 'utf8')

test('annual archive counts only valid, unique loaded summary dates by local year and month', () => {
  const jan = new Date(2024, 0, 2).getTime()
  const feb = new Date(2024, 1, 2).getTime()
  const old = new Date(2023, 11, 31).getTime()
  assert.deepEqual(summarizeBlogArchive([
    { slug: 'a', created_at: jan },
    { slug: 'a', created_at: feb },
    { slug: 'b', created_at: feb },
    { slug: 'c', created_at: old },
    { slug: 'bad', created_at: 0 },
    { slug: 'bad-2', created_at: '2024-01-01' },
  ]), [
    { year: 2024, count: 2, months: [
      { month: 1, count: 1 }, { month: 2, count: 1 },
      ...Array.from({ length: 10 }, (_, index) => ({ month: index + 3, count: 0 })),
    ] },
    { year: 2023, count: 1, months: [
      ...Array.from({ length: 11 }, (_, index) => ({ month: index + 1, count: 0 })),
      { month: 12, count: 1 },
    ] },
  ])
  assert.deepEqual(getBlogArchiveDate(jan), { year: 2024, month: 1 })
  assert.equal(getBlogArchiveDate(Number.NaN), null)
})

test('archive month aggregation and filtering stay bounded to supplied summaries', () => {
  const posts = [
    { slug: 'jan', created_at: new Date(2024, 0, 1).getTime() },
    { slug: 'feb', created_at: new Date(2024, 1, 1).getTime() },
    { slug: 'other', created_at: new Date(2023, 1, 1).getTime() },
  ]
  assert.equal(archiveMonths(posts, 2024).find(item => item.month === 1)?.count, 1)
  assert.equal(archiveMonths(posts, null).find(item => item.month === 2)?.count, 2)
  assert.equal(matchesBlogArchiveFilter(posts[0], { year: 2024, month: 1 }), true)
  assert.equal(matchesBlogArchiveFilter(posts[1], { year: 2024, month: 1 }), false)
  assert.equal(matchesBlogArchiveFilter(posts[2], { year: null, month: 2 }), true)
  assert.equal(matchesBlogArchiveFilter({ slug: 'missing', created_at: null }, { year: null, month: null }), false)
})

test('archive component is a native accessible table with zero baseline and hover/focus titles', () => {
  const descriptor = parse(archive).descriptor
  const script = compileScript(descriptor, { id: 'stage9-archive' })
  const compiled = compileTemplate({
    source: descriptor.template.content,
    filename: 'BlogAnnualArchive.vue',
    id: 'stage9-archive',
    compilerOptions: { bindingMetadata: script.bindings },
  })
  assert.deepEqual(compiled.errors, [])
  assert.match(descriptor.template.content, /<select/)
  assert.match(descriptor.template.content, /aria-pressed/)
  assert.match(descriptor.template.content, /:title=/)
  assert.match(descriptor.template.content, />0<\/span>/)
  assert.match(archive, /:style.*width.*item\.count.*maximum/)
  assert.match(archive, /focus-visible.*archive-tooltip/)
})

test('blog list no longer imports or applies the removed archive drilldown', () => {
  assert.doesNotMatch(source, /BlogAnnualArchive|archivePanel|archiveFilter|openArchive|archive-disclosure/)
})
