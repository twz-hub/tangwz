import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { buildHubPublicTrends } from '../src/lib/hub-public-trends.ts'
import * as hubDataHelpers from '../src/lib/hubDataCards.ts'

const { buildHubDataSummary } = hubDataHelpers

const localStart = (year, month, day) => new Date(year, month - 1, day).getTime()
const post = (slug, created_at) => ({ slug, title: slug, author: 'tangwz', created_at })
const message = (id, created_at) => ({ id, nickname: 'visitor', content: 'public', created_at })

test('public trend buckets use adjacent local calendar windows and include both boundaries', () => {
  const now = localStart(2025, 1, 20) + 12 * 60 * 60 * 1000
  const model = buildHubPublicTrends({
    posts: [
      post('previous-end', localStart(2025, 1, 13) + 23 * 60 * 60 * 1000),
      post('current-start', localStart(2025, 1, 14)),
      post('today-before-sample', now - 1),
      post('future-today', now + 1),
      post('outside', localStart(2025, 1, 6) + 23 * 60 * 60 * 1000),
      post('current-start', localStart(2025, 1, 14)),
    ],
    guestbook: [message(1, localStart(2025, 1, 7)), message(2, localStart(2025, 1, 20))],
  }, 7, now)
  assert.equal(model.previousStart, '2025-01-07')
  assert.equal(model.previousEnd, '2025-01-13')
  assert.equal(model.rows[0].date, '2025-01-14')
  assert.equal(model.rows.at(-1).date, '2025-01-20')
  assert.equal(model.comparisons.posts.previous, 1)
  assert.equal(model.comparisons.posts.current, 2)
  assert.equal(model.comparisons.posts.delta, 1)
  assert.equal(model.comparisons.posts.percent, 100)
  assert.equal(model.comparisons.guestbook.previous, 1)
  assert.equal(model.comparisons.guestbook.current, 1)
  assert.equal(model.excluded.posts, 1)
})

test('zero-baseline percentage remains undefined and empty samples remain all zero, not invented', () => {
  const now = localStart(2025, 2, 1) + 8 * 60 * 60 * 1000
  const empty = buildHubPublicTrends({ posts: [], guestbook: [] }, 7, now)
  assert.equal(empty.rows.length, 7)
  assert.ok(empty.rows.every((row) => row.posts === 0 && row.guestbook === 0))
  assert.equal(empty.comparisons.posts.percent, null)

  const currentOnly = buildHubPublicTrends({ posts: [post('p', now)], guestbook: [] }, 7, now)
  assert.equal(currentOnly.comparisons.posts.previous, 0)
  assert.equal(currentOnly.comparisons.posts.percent, null)
})

test('public trend bucketing follows local dates over DST and does not add fixed-day drift', () => {
  const oldTimezone = process.env.TZ
  process.env.TZ = 'America/New_York'
  try {
    const now = new Date(2025, 2, 12, 12).getTime()
    const beforeDst = new Date(2025, 2, 8, 23, 59).getTime()
    const afterDst = new Date(2025, 2, 9, 3, 1).getTime()
    const model = buildHubPublicTrends({ posts: [post('before', beforeDst), post('after', afterDst)], guestbook: [] }, 7, now)
    assert.equal(model.rows.find((row) => row.date === '2025-03-08').posts, 1)
    assert.equal(model.rows.find((row) => row.date === '2025-03-09').posts, 1)
  } finally {
    if (oldTimezone === undefined) delete process.env.TZ
    else process.env.TZ = oldTimezone
  }
})

test('Hub metric sparklines now use only loaded publication timestamps', () => {
  const nowMs = localStart(2025, 4, 10) + 12 * 60 * 60 * 1000
  const report = buildHubDataSummary({
    nowMs,
    posts: [post('today', nowMs - 1000)],
    guestbook: [message(1, nowMs - 1000)],
    wishes: [{ id: 1, done: true }],
    devices: [{ id: 'pc', name: 'PC', online: true, author: 'tangwz' }],
  })
  const cards = Object.fromEntries(report.cards.map((card) => [card.id, card]))
  assert.equal(cards.posts.sparkline.length, 7)
  assert.deepEqual(cards.posts.sparkline.slice(0, 6), [0, 0, 0, 0, 0, 0])
  assert.equal(cards.posts.sparkline[6], 1)
  assert.equal(cards.guestbook.sparkline[6], 1)
  assert.equal(cards.days.sparkline, undefined)
  assert.equal(cards.couple.sparkline, undefined)
  assert.equal(cards.devices.sparkline, undefined)
  assert.equal(cards.habits.sparkline, undefined)

  const empty = buildHubDataSummary({ nowMs, posts: [], guestbook: [] })
  assert.equal(empty.cards.find((card) => card.id === 'posts').sparkline, undefined)
  assert.equal(empty.cards.find((card) => card.id === 'guestbook').sparkline, undefined)

  const invalid = buildHubDataSummary({
    nowMs,
    posts: [post('future', nowMs + 1), post('invalid', Number.NaN)],
    guestbook: [message(2, Number.POSITIVE_INFINITY)],
  })
  const invalidCards = Object.fromEntries(invalid.cards.map((card) => [card.id, card]))
  assert.equal(invalidCards.posts.sparkline, undefined)
  assert.equal(invalidCards.posts.trendDelta, '近30天载入样本无新增')
  assert.equal(invalidCards.guestbook.sparkline, undefined)
  assert.equal(invalidCards.guestbook.trendDelta, '近7天载入样本无新增')
})

function setupHub(api = {}) {
  const source = readFileSync(new URL('../src/components/HubDataCards.vue', import.meta.url), 'utf8')
  const script = ts.transpileModule(compileScript(parse(source).descriptor, { id: 'HubDataCards' }).content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const writes = []
  const module = { exports: {} }
  const imports = {
    vue: { ...vue, onMounted() {}, onUnmounted() {} },
    'vue-router': { useRouter: () => ({ push() {} }) },
    '@/config': { blogConfig: { since: '2025-01-01' }, coupleConfig: { anniversary: '2025-01-01' } },
    '@/lib/hubDataCards': hubDataHelpers,
    '@/utils': { safeStorage: { get: () => null, set: (key, value) => writes.push({ key, value }) } },
    '@/lib/api': {
      fetchPosts: async () => ({ posts: [], hasMore: false }),
      fetchGuestbook: async () => [],
      fetchCoupleWishes: async () => [],
      fetchDeviceStatus: async () => [],
      ...api,
    },
  }
  vm.runInNewContext(script, {
    module, exports: module.exports,
    require(id) {
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Missing dependency: ${id}`)
      return imports[id]
    },
  })
  return { state: module.exports.default.setup({}, { expose() {} }), writes }
}

test('Hub failed first loads do not report standby, zero counts, or a complete stored snapshot', async () => {
  const failed = async () => { throw new Error('unavailable') }
  const { state, writes } = setupHub({
    fetchPosts: failed, fetchGuestbook: failed, fetchCoupleWishes: failed, fetchDeviceStatus: failed,
  })
  for (const id of ['posts', 'guestbook', 'couple', 'devices']) {
    assert.equal(state.displayCards.value.find((card) => card.id === id).value, '读取中…')
  }
  await state.loadSnapshot()
  for (const id of ['posts', 'guestbook', 'couple', 'devices']) {
    const card = state.displayCards.value.find((item) => item.id === id)
    assert.equal(card.value, '暂不可用')
    assert.equal(card.badge, '读取失败')
    assert.equal(card.trendDelta, undefined)
    assert.equal(card.sparkline, undefined)
  }
  assert.equal(state.snapshotIncomplete.value, true)
  assert.equal(state.lastSyncedAtMs.value, null)
  assert.equal(writes.length, 0)
})

test('Hub failed refresh retains a device sample with an explicit stale label, never a live badge', async () => {
  let fail = false
  const { state, writes } = setupHub({ fetchDeviceStatus: async () => {
    if (fail) throw new Error('offline')
    return [{ id: 'pc', name: 'PC', online: true, author: 'tangwz' }]
  } })
  await state.loadSnapshot()
  assert.equal(state.displayCards.value.find((card) => card.id === 'devices').badge, '在线')
  const previousSync = state.lastSyncedAtMs.value
  const completeWrites = writes.length
  fail = true
  await state.loadSnapshot()
  const device = state.displayCards.value.find((card) => card.id === 'devices')
  assert.equal(device.value, '1/1')
  assert.equal(device.badge, '旧样本')
  assert.match(device.subtext, /并非实时状态/)
  assert.equal(device.trendDelta, undefined)
  assert.equal(state.lastSyncedAtMs.value, previousSync)
  assert.equal(writes.length, completeWrites)
})

test('Hub successful empty sources are not confused with unavailable sources', async () => {
  const { state, writes } = setupHub()
  await state.loadSnapshot()
  assert.equal(state.snapshotIncomplete.value, false)
  assert.equal(state.displayCards.value.find((card) => card.id === 'posts').value, '0 篇')
  assert.equal(state.displayCards.value.find((card) => card.id === 'guestbook').value, '0 条')
  assert.equal(state.displayCards.value.find((card) => card.id === 'devices').value, '实时状态')
  assert.equal(writes.length, 1)
})

test('Hub trend UI declares partial-source failures and does not call placeholder series historical data', () => {
  const hubSource = readFileSync(new URL('../src/components/HubDataCards.vue', import.meta.url), 'utf8')
  const trendsSource = readFileSync(new URL('../src/components/HubPublicTrends.vue', import.meta.url), 'utf8')
  assert.match(hubSource, /Promise\.allSettled/)
  assert.match(hubSource, /revision !== snapshotRevision/)
  assert.match(hubSource, /snapshotIncomplete\.value = !allSourcesReady/)
  assert.match(hubSource, /postSourceState\.value === 'pending' \|\| guestbookSourceState\.value === 'pending'/)
  assert.match(hubSource, /comparisonDigest\.hasChanges && !snapshotIncomplete && postSourceState !== 'pending' && guestbookSourceState !== 'pending'/)
  assert.match(hubSource, /:sampled-at="sampledAt"/)
  assert.match(hubSource, /本次不计作完整同步/)
  assert.match(trendsSource, /失败不表示新增为 0/)
  assert.match(trendsSource, /本地日历归日/)
  assert.match(trendsSource, /postsHasMore/)
})
