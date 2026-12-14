import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { createMemoryHistory, createRouter } from 'vue-router'
import ts from 'typescript'

const source = readFileSync(new URL('../src/lib/home-activity-wall.ts', import.meta.url), 'utf8')
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const module = { exports: {} }
vm.runInNewContext(code, { module, exports: module.exports, TextEncoder, TextDecoder, btoa, atob })
const {
  activityViewConflicts, activityViewPath, buildHomeActivityWall, decodeActivityViews, encodeActivityViews,
  filterHomeActivityWall, homeActivityWallFacets, homeActivityWallDay, planActivityViewImport,
  readActivityViews, readSharedActivityView,
} = module.exports
const view = (patch = {}) => ({ kind: 'all', author: 'all', order: 'newest', month: 'all', day: 'all', query: '', ...patch })

test('Block74 home-view files validate profile ownership and import collisions only by explicit choice', () => {
  const local = [
    { ...view(), id: 'same-id', name: 'Winter', query: 'local', isDefault: true },
    { ...view(), id: 'second', name: 'Summer' },
  ]
  const incoming = [
    { ...view({ kind: 'posts' }), id: 'same-id', name: 'Winter', query: 'incoming', isDefault: true, secret: 'excluded' },
    { ...view({ kind: 'moments' }), id: 'new-id', name: 'Summer' },
    { ...view({ author: 'lixq' }), id: 'fresh', name: 'Fresh' },
  ]
  const encoded = encodeActivityViews('tangwz', incoming)
  assert.equal(Object.hasOwn(JSON.parse(encoded).views[0], 'secret'), false)
  assert.equal(JSON.parse(encoded).views[0].isDefault, true)
  assert.deepEqual(Array.from(decodeActivityViews(encoded, 'tangwz'), row => row.id), incoming.map(row => row.id))
  assert.throws(() => decodeActivityViews(encoded, 'lixq'))
  assert.throws(() => decodeActivityViews(JSON.stringify({ ...JSON.parse(encoded), version: 2 }), 'tangwz'))
  assert.throws(() => decodeActivityViews('x'.repeat(16_001), 'tangwz'))
  assert.deepEqual(activityViewConflicts(local, incoming[0]).map(row => row.name), ['Winter'])

  const skipped = planActivityViewImport(local, incoming, {})
  assert.equal(skipped.added, 0)
  assert.equal(skipped.replaced, 0)
  assert.deepEqual(JSON.parse(JSON.stringify(skipped.views)), local)
  const overflowViews = Array.from({ length: 8 }, (_, index) => ({ ...view(), id: `incoming-${index}`, name: `Incoming ${index}` }))
  const overflow = planActivityViewImport(local, overflowViews, Object.fromEntries(overflowViews.map(row => [row.id, 'copy'])))
  assert.equal(overflow.error, '合并后超过 8 个视图，请减少另存项；不会自动删除已有视图。')
  const bounded = planActivityViewImport(local, incoming.slice(0, 1), { 'same-id': 'copy' })
  assert.equal(bounded.error, '')
  assert.equal(bounded.views.length, 3)
  assert.deepEqual(Array.from(bounded.views.slice(0, 2), row => row.name), ['Winter', 'Summer'])
  assert.equal(bounded.views[2].id, 'same-id-import-1')
  assert.equal(bounded.views[2].name, 'Winter（导入 1）')
  assert.equal(bounded.views[0].isDefault, true, 'the local default survives copying')
  const replaced = planActivityViewImport(local, incoming, { 'same-id': 'replace', 'new-id': 'skip', fresh: 'skip' })
  assert.equal(replaced.error, '')
  assert.deepEqual(JSON.parse(JSON.stringify(replaced.views[0])), { ...local[0], kind: 'posts', query: 'incoming' })
  assert.deepEqual(JSON.parse(JSON.stringify(replaced.views[1])), local[1])
})

test('Block73 view links round-trip literal reserved sequences through the real Vue Router', () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/tangwz', component: {} }, { path: '/lixq', component: {} },
  ] })
  for (const query of ['%', '%20', '%23', '#', '&', '+', '中文 🐈 🌙', '100% # & + %20']) {
    for (const profile of ['tangwz', 'lixq']) {
      const controls = view({ query, month: '2026-02', day: '2026-02-04', order: 'oldest' })
      const path = activityViewPath(profile, controls)
      assert.match(path, new RegExp(`^/${profile}#wall-v1=[A-Za-z0-9_-]+$`))
      const resolved = router.resolve(path)
      assert.equal(JSON.stringify(readSharedActivityView(profile, resolved.hash)), JSON.stringify(controls))
      assert.equal(readSharedActivityView(profile === 'lixq' ? 'tangwz' : 'lixq', resolved.hash), null)
    }
  }
})

test('Block73 saved and shared views whitelist controls, bound inputs, and reject malformed payloads', () => {
  const rows = readActivityViews(JSON.stringify([
    { ...view(), id: 'one', name: 'One', isDefault: true, token: 'excluded' },
    { ...view(), id: 'two', name: 'Two', isDefault: true },
    { ...view(), id: 'one', name: 'Duplicate' },
    { ...view({ month: '2026-02', day: '2026-03-01' }), id: 'bad', name: 'Invalid' },
  ]))
  assert.equal(rows.length, 2)
  assert.equal(rows[0].isDefault, true)
  assert.equal(rows[1].isDefault, undefined)
  assert.equal(Object.hasOwn(rows[0], 'token'), false)
  assert.equal(readActivityViews('{broken').length, 0)
  assert.equal(readActivityViews(' '.repeat(16_001)).length, 0)
  assert.equal(readActivityViews(JSON.stringify(Array.from({ length: 12 }, (_, i) => ({ ...view(), id: `${i}`, name: `${i}` })))).length, 8)
  for (const query of ['\ud800', '\u0000', 'a'.repeat(121)]) assert.equal(activityViewPath('tangwz', view({ query })), '')
  for (const hash of ['#wall-v1=', '#wall-v1=%%%23', '#wall-v1=a', '#wall-v1=_w', '#wall-v1=' + 'a'.repeat(1401),
    '#wall-v1=' + btoa(JSON.stringify(['tangwz', 'all', 'all', 'newest', '2026-02', '2026-02-30', '']))]) {
    assert.equal(readSharedActivityView('tangwz', hash), null)
  }
  const path = activityViewPath('tangwz', { ...rows[0], query: 'visible filter' })
  const payload = JSON.parse(Buffer.from(path.split('=')[1], 'base64url').toString('utf8'))
  assert.deepEqual(payload, ['tangwz', 'all', 'all', 'newest', 'all', 'all', 'visible filter'])
})

const post = (slug, created_at, extra = {}) => ({
  slug, author: 'tangwz', title: `Title ${slug}`, summary: `Summary ${slug}`,
  tags: '', created_at, updated_at: created_at, ...extra,
})
const moment = (id, created_at, extra = {}) => ({
  id, author: 'lixq', content: `Moment ${id}`, created_at, ...extra,
})

const localDate = (month, day, hour = 12) => new Date(2026, month - 1, day, hour).getTime()

test('Block69 local day selection intersects month, type, author and query without changing items', () => {
  const items = buildHomeActivityWall([
    post('walk', localDate(2, 4)), post('other-day', localDate(2, 5)),
  ], [moment(1, localDate(2, 4), { content: 'walk' })])
  const before = JSON.stringify(items)
  const find = extra => Array.from(filterHomeActivityWall(items, { kind: 'all', author: 'all', day: '2026-02-04', ...extra }), item => item.key)
  assert.deepEqual(find({}), ['post:walk', 'moment:1'])
  assert.deepEqual(find({ kind: 'moments', author: 'lixq', month: '2026-02', query: 'walk' }), ['moment:1'])
  assert.deepEqual(find({ month: '2026-01' }), [])
  assert.deepEqual(find({ author: 'tangwz', kind: 'moments' }), [])
  for (const day of ['2026-02-30', '2026-2-04', null, 123, '2026-02-04T12:00']) assert.deepEqual(find({ day }), [])
  assert.equal(homeActivityWallDay(localDate(2, 4, 0)), '2026-02-04')
  assert.equal(homeActivityWallDay(Infinity), null)
  assert.equal(JSON.stringify(items), before)
})

test('Block69 contextual facets ignore only their own selection and preserve empty combinations', () => {
  const items = buildHomeActivityWall([
    post('walk', localDate(2, 4)), post('walk-old', localDate(1, 3), { author: 'lixq' }),
  ], [moment(1, localDate(2, 4), { content: 'walk' }), moment(2, localDate(2, 5), { content: 'walk', author: 'tangwz' })])
  const facets = homeActivityWallFacets(items, { kind: 'posts', author: 'lixq', month: '2026-02', query: 'walk' })
  assert.deepEqual(JSON.parse(JSON.stringify(facets.kinds)), { all: 1, posts: 0, moments: 1 })
  assert.deepEqual(JSON.parse(JSON.stringify(facets.authors)), { all: 1, tangwz: 1, lixq: 0 })
  assert.deepEqual(Array.from(facets.days), [], 'date index respects the intentionally empty type/author combination')
  const all = homeActivityWallFacets(items, { kind: 'all', author: 'all', month: '2026-02', day: '2026-02-05', query: 'walk' })
  assert.deepEqual(Array.from(all.days, day => [day.value, day.count, day.posts, day.moments]), [
    ['2026-02-05', 1, 0, 1], ['2026-02-04', 2, 1, 1],
  ])
  assert.equal(all.kinds.all, 1, 'source counts respect the selected day')
  assert.equal(all.authors.lixq, 0)
})

test('Block69 daily aggregation counts source-qualified identities rather than equal text as duplicates', () => {
  const items = buildHomeActivityWall([
    post('1', localDate(2, 4), { title: 'same', summary: 'same' }), post('1', localDate(2, 4)), post('2', localDate(2, 4)), post('outside', localDate(2, 5)),
  ], [moment(1, localDate(2, 4), { author: 'tangwz', content: 'same' }), moment(1, localDate(2, 4)), moment(3, localDate(2, 5))])
  const facets = homeActivityWallFacets(items, { kind: 'all', author: 'all' })
  assert.equal(facets.kinds.all, 3)
  assert.equal(facets.days.length, 1)
  assert.equal(facets.days[0].count, 3, 'identical text in a post and moment is not proof of duplicate content')
  assert.equal(facets.days[0].posts, 2)
  assert.equal(facets.days[0].moments, 1)
})

test('interior BOM separators preserve activity word boundaries in display and search', () => {
  const items = buildHomeActivityWall([post('copied', 1, { title: 'First﻿Second', summary: 'One﻿Two' })],
    [moment(1, 2, { content: 'Morning﻿Walk' })])
  assert.equal(items.find(item => item.kind === 'post').title, 'First Second')
  assert.equal(items.find(item => item.kind === 'post').text, 'One Two')
  assert.equal(items.find(item => item.kind === 'moment').text, 'Morning Walk')
  for (const query of ['First Second', 'One Two', 'Morning Walk']) {
    assert.equal(filterHomeActivityWall(items, { kind: 'all', author: 'all', query }).length, 1)
  }
  assert.equal(filterHomeActivityWall(items, { kind: 'all', author: 'all', query: 'FirstSecond' }).length, 0)
})

test('activity search rejects incomplete surrogate queries without excluding complete emoji', () => {
  const items = buildHomeActivityWall([post('emoji', 1, { title: 'A 🐈 B', summary: '🌙' })], [])
  for (const query of ['\ud83d', '\udc08', '\udf19', 'A \ud83d']) {
    assert.equal(filterHomeActivityWall(items, { kind: 'all', author: 'all', query }).length, 0)
  }
  assert.equal(filterHomeActivityWall(items, { kind: 'all', author: 'all', query: '🐈' }).length, 1)
  assert.equal(filterHomeActivityWall(items, { kind: 'all', author: 'all', query: '🌙' }).length, 1)
})

test('activity search treats Greek final sigma as the same letter in titles and excerpts', () => {
  const items = buildHomeActivityWall([post('greek', 1, { title: 'ΛΟΓΟΣ', summary: 'τέλος' })],
    [moment(1, 2, { content: 'ΚΟΣΜΟΣ' })])
  const find = query => Array.from(filterHomeActivityWall(items, { kind: 'all', author: 'all', query }), item => item.key)
  assert.deepEqual(find('λογοσ'), ['post:greek'])
  assert.deepEqual(find('τέλοσ'), ['post:greek'])
  assert.deepEqual(find('κοσμος'), ['moment:1'])
  assert.deepEqual(find('κοσμοσ'), ['moment:1'])
})

test('zero-width spaces cannot create blank activity titles or hide placeholder status', () => {
  const items = buildHomeActivityWall([
    post('blank', 1, { title: '​ ​' }),
    post('visible', 2, { title: 'First​Second', summary: '​' }),
  ], [moment(1, 3, { content: '​' })])
  assert.equal(items.some(item => item.key === 'post:blank'), false)
  assert.equal(items.find(item => item.key === 'post:visible').title, 'First Second')
  assert.equal(items.find(item => item.key === 'post:visible').placeholder, true)
  assert.equal(items.find(item => item.key === 'moment:1').placeholder, true)
  assert.equal(filterHomeActivityWall(items, { kind: 'all', author: 'all', query: 'First Second' }).length, 1)
})

test('word joiners cannot create invisible activity cards or phantom searchable excerpts', () => {
  const items = buildHomeActivityWall([
    post('blank', 1, { title: '⁠' }),
    post('visible', 2, { title: 'First⁠Second', summary: '⁠' }),
  ], [moment(1, 3, { content: '⁠' })])
  assert.equal(items.some(item => item.key === 'post:blank'), false)
  assert.equal(items.find(item => item.key === 'post:visible').title, 'First Second')
  assert.equal(items.find(item => item.key === 'post:visible').placeholder, true)
  assert.equal(items.find(item => item.key === 'moment:1').placeholder, true)
  assert.equal(filterHomeActivityWall(items, { kind: 'all', author: 'all', query: 'First Second' }).length, 1)
  assert.equal(filterHomeActivityWall(items, { kind: 'all', author: 'all', query: '⁠' }).length, 0)
})

test('soft hyphens cannot create invisible activity titles or searchable phantom excerpts', () => {
  const items = buildHomeActivityWall([
    post('invisible', 1, { title: '­' }),
    post('visible', 2, { title: 'read­able', summary: '­' }),
  ], [moment(1, 3, { content: '­' })])
  assert.equal(items.some(item => item.key === 'post:invisible'), false)
  assert.equal(items.find(item => item.key === 'post:visible').title, 'readable')
  assert.equal(items.find(item => item.key === 'post:visible').placeholder, true)
  assert.equal(items.find(item => item.key === 'moment:1').placeholder, true)
  assert.equal(filterHomeActivityWall(items, { kind: 'all', author: 'all', query: '­' }).length, 0)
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

test('display whitespace is folded before excerpt limits so readable suffixes remain searchable', () => {
  const [item] = buildHomeActivityWall([post('spaced', 1, {
    title: 'First' + ' '.repeat(120) + 'Last',
    summary: 'One' + ' '.repeat(280) + 'Two',
  })], [])
  assert.equal(item.title, 'First Last')
  assert.equal(item.text, 'One Two')
  assert.equal(filterHomeActivityWall([item], { kind: 'all', author: 'all', query: 'Two' }).length, 1)
})

test('control whitespace separates excerpt words instead of inventing joined search tokens', () => {
  const items = buildHomeActivityWall([post('lines', 1, { title: 'First\nSecond', summary: 'hello\tworld' })], [moment(1, 2, { content: 'morning\r\nwalk' })])
  const p = items.find(item => item.kind === 'post')
  assert.equal(p.title, 'First Second')
  assert.equal(p.text, 'hello world')
  assert.equal(items.find(item => item.kind === 'moment').text, 'morning walk')
  const find = query => filterHomeActivityWall(items, { kind: 'all', author: 'all', query })
  assert.equal(find('helloworld').length, 0)
  assert.equal(find('hello world').length, 1)
  assert.equal(find('morning walk').length, 1)
  const unicodeSpace = buildHomeActivityWall([post('unicode-space', 3, { title: 'hello\u0085world', summary: 'morning\u0085walk' })], [])
  assert.equal(unicodeSpace[0].title, 'hello world')
  assert.equal(unicodeSpace[0].text, 'morning walk')
  assert.equal(filterHomeActivityWall(unicodeSpace, { kind: 'all', author: 'all', query: 'morning walk' }).length, 1)
})

test('directional formatting controls cannot reorder public activity titles or excerpts', () => {
  const [item] = buildHomeActivityWall([post('bidi', 1, { title: 'Chapter ‮1', summary: 'visible⁦hidden⁩' })], [])
  assert.equal(item.title, 'Chapter 1')
  assert.equal(item.text, 'visiblehidden')
})

test('malformed surrogate text is removed without damaging supplementary activity characters', () => {
  const items = buildHomeActivityWall([
    post('valid', 1, { title: '猫 🐈‍⬛\ud800', summary: '音乐 🎼\udfff' }),
    post('empty-title', 2, { title: '\ud800' }),
    post('empty-summary', 3, { summary: '\udfff' }),
  ], [moment(1, 4, { content: '\ud800' }), moment(2, 5, { content: '散步 🙂\udfff' })])
  assert.equal(items.find(item => item.key === 'post:valid').title, '猫 🐈‍⬛')
  assert.equal(items.find(item => item.key === 'post:valid').text, '音乐 🎼')
  assert.equal(items.some(item => item.key === 'post:empty-title'), false)
  assert.equal(items.find(item => item.key === 'post:empty-summary').placeholder, true)
  assert.equal(items.find(item => item.key === 'moment:1').placeholder, true)
  assert.equal(items.find(item => item.key === 'moment:2').text, '散步 🙂')
  assert.ok(items.every(item => !/[\ud800-\udfff]/u.test(item.title + item.text)))
})

test('retains a published post with an empty summary and displays a truthful fallback', () => {
  const items = buildHomeActivityWall([post('empty-summary', 60, { summary: '' })], [])
  assert.equal(items.length, 1)
  assert.equal(items[0].key, 'post:empty-summary')
  assert.equal(items[0].text, '本文暂无摘要。')
})

test('search ignores generated placeholders but matches identical author text and real titles', () => {
  const items = buildHomeActivityWall([
    post('empty', 10, { title: '日记', summary: ' ' }),
    post('real', 20, { summary: '本文暂无摘要。' }),
  ], [moment(1, 30, { content: '' }), moment(2, 40, { content: '这条公开动态没有文字；首页不展示照片。' })])
  const matches = query => Array.from(filterHomeActivityWall(items, { kind: 'all', author: 'all', query }), item => item.key)
  assert.deepEqual(matches('暂无摘要'), ['post:real'])
  assert.deepEqual(matches('照片'), ['moment:2'])
  assert.deepEqual(matches('日记'), ['post:empty'])
  assert.equal(matches('').length, 4)
})

test('dot-segment slugs cannot turn article links into unrelated routes', () => {
  const items = buildHomeActivityWall([post('.', 1), post('..', 2), post('chapter..one', 3)], [])
  assert.deepEqual(Array.from(items, item => item.href), ['/blog/chapter..one'])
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

test('local keyword search matches literal normalized titles and excerpts alongside existing filters', () => {
  const items = buildHomeActivityWall([
    post('one', 10, { title: '周末 Café', summary: '春天散步' }),
    post('two', 20, { author: 'lixq', summary: 'CAFE [周末]' }),
  ], [moment(1, 30, { content: '一起春天散步' })])
  const keys = filter => Array.from(filterHomeActivityWall(items, { kind: 'all', author: 'all', ...filter }), item => item.key)
  assert.deepEqual(keys({ query: '  ｃａｆｅ  ' }), ['post:two'])
  assert.deepEqual(keys({ query: 'Café' }).slice(-1), ['post:one'])
  assert.deepEqual(keys({ query: '春天散步' }), ['moment:1', 'post:one'])
  assert.deepEqual(keys({ query: '[周末]' }), ['post:two'], 'query is literal text, not a regex')
  assert.deepEqual(keys({ query: '春天散步', kind: 'posts', author: 'lixq' }), [])
  assert.deepEqual(keys({ query: '  \t ' }), Array.from(items, item => item.key))
  assert.deepEqual(keys({ query: null }), [], 'invalid search values do not silently broaden results')
  assert.equal(items.length, 3)
})

test('search only sees displayed text inside the bounded loaded window, not tags, links, photos or truncated tails', () => {
  const items = buildHomeActivityWall([
    post('secret-slug', 10, { title: '显示标题', summary: 'a'.repeat(280) + '隐藏尾部', tags: '隐藏标签' }),
    post('two', 20), post('three', 30), post('outside', 40, { summary: '未读取内容' }),
  ], [moment(1, 50, { content: '可见动态', images: ['隐藏照片'] })])
  for (const query of ['secret-slug', '隐藏尾部', '隐藏标签', '隐藏照片', '未读取内容']) {
    assert.equal(filterHomeActivityWall(items, { kind: 'all', author: 'all', query }).length, 0)
  }
  assert.equal(filterHomeActivityWall(items, { kind: 'all', author: 'all', query: '显示标题' }).length, 1)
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
