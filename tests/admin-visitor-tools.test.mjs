import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as moderationHelpers from '../src/lib/guestbook-moderation.ts'
import * as archiveHelpers from '../src/lib/couple-moment-archive.ts'
import * as exportHelpers from '../src/lib/couple-moment-export.ts'
import {
  ADMIN_MOMENT_PAGE_SIZE,
  projectAdminMomentPage,
} from '../src/lib/adminVisitorTools.ts'

const component = readFileSync(new URL('../src/components/guestbook/AdminVisitorTools.vue', import.meta.url), 'utf8')
const adminView = readFileSync(new URL('../src/views/AdminView.vue', import.meta.url), 'utf8')
const adminHubTools = readFileSync(new URL('../src/components/AdminHubTools.vue', import.meta.url), 'utf8')
const publicGuestbook = readFileSync(new URL('../src/views/GuestbookView.vue', import.meta.url), 'utf8')
const readerOptions = readFileSync(new URL('../src/components/guestbook/GuestbookReaderOptions.vue', import.meta.url), 'utf8')
const publicThread = readFileSync(new URL('../src/components/guestbook/GuestbookThreadNode.vue', import.meta.url), 'utf8')
const publicCouple = readFileSync(new URL('../src/views/CoupleView.vue', import.meta.url), 'utf8')
const moderation = readFileSync(new URL('../src/components/guestbook/GuestbookModerationPanel.vue', import.meta.url), 'utf8')

function moment(id, images = []) {
  return { id, author: 'Tangwz', content: `moment ${id}`, created_at: id * 1000, images }
}

test('management-only controls remain absent from Guestbook and Couple public views', () => {
  for (const source of [publicGuestbook, readerOptions, publicThread]) {
    assert.doesNotMatch(source, /GuestbookModerationPanel|留言审核工作台|云端删除|管理令牌|AdminVisitorTools/)
  }
  assert.doesNotMatch(publicCouple, /CoupleMomentExport|导出当前命中动态|已加载公开动态导出/)
  assert.match(publicGuestbook, /v-model:only-featured="onlyFeatured"[\s\S]*:featured-count="featuredIds\.length"/)
  assert.match(readerOptions, /仅本浏览器精选 \(\{\{ featuredCount \}\}\)/, 'local featured browsing remains behind explicit reader options')
  assert.match(publicGuestbook, /取消置顶|置顶/, 'local pinning remains available')
  const travel = readFileSync(new URL('../src/views/TravelView.vue', import.meta.url), 'utf8')
  const yearbook = readFileSync(new URL('../src/views/YearbookView.vue', import.meta.url), 'utf8')
  const todos = readFileSync(new URL('../src/views/TodosView.vue', import.meta.url), 'utf8')
  const about = readFileSync(new URL('../src/views/AboutView.vue', import.meta.url), 'utf8')
  const notFound = readFileSync(new URL('../src/views/NotFoundView.vue', import.meta.url), 'utf8')
  const skillGraph = readFileSync(new URL('../src/components/about/AboutSkillGraph.vue', import.meta.url), 'utf8')
  assert.match(travel, /downloadTravelOfflinePack|downloadPoster/)
  assert.match(yearbook, /downloadStructuredExport|printYearbook/)
  assert.match(todos, /copyWeeklyMarkdown|showSelectionExport/)
  assert.match(about, /exportPrintableResume|copyContact/)
  assert.match(skillGraph, /aria-label="复制 Markdown 技能矩阵"/)
  assert.match(notFound, /快捷导航|随机逛逛|站内直达搜索/)
})

test('admin tools are login-gated, collapsed by default, and opened intentionally', () => {
  assert.match(adminView, /<AdminHubTools v-if="loggedIn && adminToolsOpen" :token="token" :can-delete-guestbook="myAuthor === 'all' && !authenticating"/)
  assert.match(adminView, /<details class="admin-hub-tools-section glass enter" :open="adminToolsOpen" @toggle="onAdminToolsToggle">/)
  assert.match(adminHubTools, /<details :open="visitorToolsOpen" @toggle="onVisitorToolsToggle">/)
  assert.match(adminHubTools, /<AdminVisitorTools v-if="props\.token && visitorToolsMounted" :key="visitorToolsGeneration"/)
  assert.match(component, /<details v-if="allowCloudDelete" :open="guestbookOpen"/)
  assert.match(component, /<details :open="momentsOpen"/)
  assert.match(component, /if \(!next\) details\.open = false/)
})

test('couple-password sessions can read the Couple archive but cannot activate Guestbook tools', () => {
  assert.match(adminView, /myAuthor\.value = who \?\? 'all'/)
  assert.match(adminView, /myAuthor === 'all' && !authenticating/)
  assert.match(component, /:allow-cloud-delete="allowCloudDelete"/)
  assert.match(moderation, /allowCloudDelete\?: boolean/)
  assert.match(moderation, /props\.allowCloudDelete === true/)
  assert.match(moderation, /window\.confirm\(/)
  assert.match(component, /<details v-if="allowCloudDelete"/)
  assert.match(component, /<details :open="momentsOpen"/)
})

test('visitor tool reads only after expansion, aborts on collapse and token change, and never loads all pages automatically', () => {
  assert.match(component, /if \(next\) \{\s*loadModerationPreferences\(\)\s*void loadGuestbook\(\)/)
  assert.match(component, /guestbookController\?\.abort\(\)/)
  assert.match(component, /momentsController\?\.abort\(\)/)
  assert.match(component, /watch\(\(\) => props\.token/)
  assert.match(component, /readAdminMomentPage\(cursor, requestedSize, controller\.signal\)/)
  assert.doesNotMatch(component, /coupleListAllMoments/)
  assert.match(component, /手动读取更早 20 条/)
})

test('management archive projection keeps image counts, strips every image address, and validates cursors', () => {
  const source = [moment(20, ['data:image/png;base64,SECRET', 'https://example.invalid/photo.jpg', '  ']), moment(19)]
  const projected = projectAdminMomentPage(source, new Set(), 21)
  assert.deepEqual(projected.map(item => item.id), [20, 19])
  assert.deepEqual(projected[0].images, ['photo-count-only', 'photo-count-only'])
  assert.doesNotMatch(JSON.stringify(projected), /data:image|example\.invalid|SECRET/)
  assert.equal(projectAdminMomentPage([moment(20)], new Set([20]), 21).length, 0)
  assert.throws(() => projectAdminMomentPage([moment(21)], new Set(), 21), /分页返回异常/)
  assert.throws(() => projectAdminMomentPage([moment(20), moment(20)], new Set(), 21), /分页返回异常/)
  assert.throws(() => projectAdminMomentPage(Array.from({ length: ADMIN_MOMENT_PAGE_SIZE + 1 }, (_, i) => moment(40 - i)), new Set()), /分页返回异常/)
  assert.throws(() => projectAdminMomentPage([moment(19), moment(20)], new Set(), 21), /分页返回异常/)
  for (const patch of [{ id: 0 }, { id: 1.5 }, { author: null }, { content: {} }, { created_at: 'today' }]) {
    assert.throws(() => projectAdminMomentPage([{ ...moment(20), ...patch }], new Set()), /分页返回异常/)
  }
})

const compile = (source, id) => ts.transpileModule(compileScript(parse(source).descriptor, { id }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const toolsScript = compile(component, 'admin-visitor-tools-state')
const moderationScript = compile(moderation, 'admin-moderation-state')
const plain = value => JSON.parse(JSON.stringify(value))
const turn = () => new Promise(resolve => setImmediate(resolve))
function deferred() {
  let resolve, reject
  const promise = new Promise((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}
function componentFixture(script, props, imports, confirm = () => true) {
  const module = { exports: {} }, events = [], unmounts = []
  const scope = vue.effectScope()
  vm.runInNewContext(script, {
    module, exports: module.exports, console, Date, Error, AbortController,
    window: { confirm },
    require(id) {
      if (id === 'vue') return { ...vue, onBeforeUnmount: callback => unmounts.push(callback) }
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Unexpected import: ${id}`)
      return imports[id]
    },
  })
  const state = scope.run(() => module.exports.default.setup(props, {
    expose() {}, emit: (name, ...args) => events.push([name, ...args]),
  }))
  return { state, props, events, unmount() { unmounts.forEach(callback => callback()); scope.stop() } }
}
function toolsFixture(api = {}, initial = [], overrides = {}, storageBlocked = false) {
  const reads = [], writes = [], guestbookCalls = [], momentCalls = []
  const storage = new Map(initial)
  const props = vue.reactive({ token: 'synthetic-admin', canDeleteGuestbook: true, ...overrides })
  const fixture = componentFixture(toolsScript, props, {
    '@/lib/adminVisitorToolsApi': {
      readAdminGuestbook: signal => { guestbookCalls.push(signal); return api.guestbook?.(signal) ?? Promise.resolve([]) },
      readAdminMomentPage: (cursor, pageSize, signal) => { momentCalls.push({ cursor, pageSize, signal }); return api.moments?.(cursor, pageSize, signal) ?? Promise.resolve([]) },
    },
    '@/lib/guestbook-moderation': moderationHelpers,
    '@/lib/couple-moment-archive': archiveHelpers,
    '@/lib/couple-moment-export': exportHelpers,
    '@/lib/adminVisitorTools': { ADMIN_MOMENT_PAGE_SIZE, projectAdminMomentPage },
    '@/utils': { safeStorage: {
      get: key => { reads.push(key); if (storageBlocked) throw new Error('blocked'); return storage.get(key) ?? null },
      set: (key, value) => { writes.push([key, value]); if (storageBlocked) return false; storage.set(key, value); return true },
    } },
  })
  const toggle = (kind, open) => {
    const details = { open }
    fixture.state[kind === 'guestbook' ? 'onGuestbookToggle' : 'onMomentsToggle']({ currentTarget: details })
    return details
  }
  return { ...fixture, toggle, reads, writes, guestbookCalls, momentCalls }
}
const message = id => ({ id, nickname: `visitor-${id}`, content: `note ${id}`, created_at: id * 1000 })
function moderationFixture(api, confirm = () => true, overrides = {}) {
  const props = vue.reactive({ token: 'synthetic-admin', allowCloudDelete: true, messages: [message(1), message(2)], moderationMap: {}, hideFlaggedOnWall: true, ...overrides })
  return componentFixture(moderationScript, props, {
    '@/lib/api': { adminDeleteGuestbook: api },
    '@/lib/guestbook-moderation': moderationHelpers,
  }, confirm)
}

test('compiled tools stay idle while closed and deny Guestbook activation to non-admin identities', async () => {
  const fixture = toolsFixture({}, [], { canDeleteGuestbook: false })
  try {
    assert.deepEqual(fixture.reads, [])
    assert.deepEqual(fixture.guestbookCalls, [])
    assert.deepEqual(fixture.momentCalls, [])
    assert.equal(fixture.toggle('guestbook', true).open, false)
    await fixture.state.loadGuestbook()
    assert.deepEqual(fixture.guestbookCalls, [])
    fixture.toggle('moments', true)
    await turn()
    assert.equal(fixture.momentCalls.length, 1)
    fixture.props.token = ''
    assert.equal(fixture.state.momentsOpen.value, false)
    assert.equal(fixture.toggle('moments', true).open, false)
    assert.equal(fixture.state.moments.value.length, 0)
  } finally { fixture.unmount() }
})

test('management archive pages are explicit, photo-count-only, and retain the selected filter', async () => {
  const first = Array.from({ length: 20 }, (_, i) => moment(40 - i, ['data:image/png;base64,SYNTHETIC']))
  const second = Array.from({ length: 20 }, (_, i) => moment(20 - i))
  const fixture = toolsFixture({ moments: async (cursor, pageSize) => cursor === undefined ? first.slice(0, pageSize) : cursor === 21 ? second.slice(0, pageSize) : [] })
  try {
    fixture.toggle('moments', true)
    await turn()
    assert.equal(fixture.momentCalls.length, 1, 'opening reads one page, not all history')
    assert.equal(fixture.momentCalls[0].pageSize, 20)
    assert.equal(fixture.state.beforeId.value, 21)
    assert.equal(fixture.state.hasMore.value, true)
    assert.doesNotMatch(JSON.stringify(fixture.state.moments.value), /data:image|SYNTHETIC/)
    fixture.state.archiveControls.value.query = 'moment 2'
    fixture.toggle('moments', true)
    assert.equal(fixture.momentCalls.length, 1, 'duplicate toggle must not restart the page')
    await fixture.state.loadMoments()
    assert.equal(fixture.momentCalls.length, 2)
    assert.equal(fixture.momentCalls[1].cursor, 21)
    assert.equal(fixture.state.moments.value.length, 40)
    assert.equal(fixture.state.archiveControls.value.query, 'moment 2')
    await fixture.state.loadMoments()
    assert.equal(fixture.momentCalls[2].cursor, 1)
    assert.equal(fixture.state.hasMore.value, false)
    await fixture.state.loadMoments()
    assert.equal(fixture.momentCalls.length, 3)
    fixture.toggle('moments', false)
    assert.equal(fixture.state.moments.value.length, 0)
    assert.equal(fixture.state.archiveControls.value.query, '')
  } finally { fixture.unmount() }
})

test('failed and malformed archive pages preserve previous records and cursor for a manual retry', async () => {
  let calls = 0
  const first = Array.from({ length: 20 }, (_, i) => moment(40 - i))
  const fixture = toolsFixture({ moments: async (_cursor, pageSize) => {
    calls++
    if (calls === 1) return first.slice(0, pageSize)
    if (calls === 2) throw new Error('synthetic offline')
    if (calls === 3) return [moment(21)]
    if (calls === 4) return [moment(20)]
    return Array.from({ length: pageSize }, (_, index) => moment(1010 - index))
  } })
  try {
    fixture.toggle('moments', true)
    await turn()
    for (let i = 0; i < 2; i++) {
      await fixture.state.loadMoments()
      assert.equal(fixture.state.moments.value.length, 20)
      assert.equal(fixture.state.beforeId.value, 21)
      assert.notEqual(fixture.state.momentsError.value, '')
    }
    await fixture.state.loadMoments()
    assert.equal(fixture.state.moments.value.length, 21)
    assert.equal(fixture.state.momentsError.value, '')
    fixture.state.moments.value = Array.from({ length: 1990 }, (_, i) => moment(3000 - i))
    fixture.state.beforeId.value = 1011
    fixture.state.hasMore.value = true
    await fixture.state.loadMoments()
    assert.equal(calls, 5)
    assert.equal(fixture.state.moments.value.length, 2000)
    assert.equal(fixture.state.hasMore.value, true)
    assert.equal(fixture.momentCalls.at(-1).pageSize, 10, 'the final read fills the ceiling without discarding valid rows')
    await fixture.state.loadMoments()
    assert.equal(calls, 5, 'the record ceiling blocks further reads')
  } finally { fixture.unmount() }
})

test('collapse and token changes abort pending reads and old promises cannot repopulate reopened tools', async () => {
  const guestbookOld = deferred(), momentsOld = deferred()
  let guestbookReads = 0, momentReads = 0
  const fixture = toolsFixture({
    guestbook: () => ++guestbookReads === 1 ? guestbookOld.promise : Promise.resolve([message(2)]),
    moments: () => ++momentReads === 1 ? momentsOld.promise : Promise.resolve([moment(2)]),
  })
  try {
    fixture.toggle('guestbook', true)
    fixture.toggle('moments', true)
    fixture.toggle('guestbook', false)
    fixture.toggle('moments', false)
    assert.equal(fixture.guestbookCalls[0].aborted, true)
    assert.equal(fixture.momentCalls[0].signal.aborted, true)
    fixture.toggle('guestbook', true)
    fixture.toggle('moments', true)
    await turn()
    guestbookOld.resolve([message(1)])
    momentsOld.resolve([moment(1)])
    await turn()
    assert.deepEqual(plain(fixture.state.messages.value).map(item => item.id), [2])
    assert.deepEqual(plain(fixture.state.moments.value).map(item => item.id), [2])
    fixture.props.token = 'new-synthetic-token'
    assert.equal(fixture.state.guestbookOpen.value, false)
    assert.equal(fixture.state.momentsOpen.value, false)
    assert.deepEqual(plain(fixture.state.messages.value), [])
    assert.deepEqual(plain(fixture.state.moments.value), [])
  } finally { fixture.unmount() }
})

test('revoking Guestbook capability closes and clears only that tool without persisting defaults', async () => {
  const pending = deferred()
  const fixture = toolsFixture({ guestbook: () => pending.promise })
  try {
    fixture.toggle('guestbook', true)
    fixture.toggle('moments', true)
    await turn()
    fixture.props.canDeleteGuestbook = false
    assert.equal(fixture.state.guestbookOpen.value, false)
    assert.equal(fixture.guestbookCalls[0].aborted, true)
    assert.equal(fixture.state.momentsOpen.value, true)
    fixture.state.updateModerationMap({ '1': 'hidden' })
    pending.resolve([message(1)])
    await turn()
    assert.equal(fixture.state.messages.value.length, 0)
    assert.deepEqual(fixture.writes, [])
    fixture.props.canDeleteGuestbook = true
    fixture.toggle('guestbook', true)
    await turn()
    assert.equal(fixture.state.guestbookLoaded.value, true, 'restoring capability can reopen the still-mounted panel')
  } finally { fixture.unmount() }
})

test('unmount aborts both reads and ignores late success or rejection', async () => {
  const pendingGuestbook = deferred(), pendingMoments = deferred()
  const fixture = toolsFixture({ guestbook: () => pendingGuestbook.promise, moments: () => pendingMoments.promise })
  fixture.toggle('guestbook', true)
  fixture.toggle('moments', true)
  fixture.unmount()
  assert.equal(fixture.guestbookCalls[0].aborted, true)
  assert.equal(fixture.momentCalls[0].signal.aborted, true)
  pendingGuestbook.resolve([message(1)])
  pendingMoments.reject(new Error('synthetic stale failure'))
  await turn()
  assert.deepEqual(plain(fixture.state.messages.value), [])
  assert.deepEqual(plain(fixture.state.moments.value), [])
  assert.equal(fixture.state.momentsError.value, '')
})

test('Guestbook retry clears errors and a deletion receipt invalidates an in-flight refresh', async () => {
  const stale = deferred()
  let calls = 0
  const fixture = toolsFixture({ guestbook: async () => {
    calls++
    if (calls === 1) throw new Error('synthetic offline')
    if (calls === 2) return [message(1), message(2)]
    return stale.promise
  } })
  try {
    fixture.toggle('guestbook', true)
    await turn()
    assert.equal(fixture.state.guestbookLoaded.value, false)
    assert.notEqual(fixture.state.guestbookError.value, '')
    await fixture.state.loadGuestbook()
    assert.equal(fixture.state.guestbookError.value, '')
    const refresh = fixture.state.loadGuestbook()
    fixture.state.onDeleted([1])
    assert.equal(fixture.guestbookCalls[2].aborted, true)
    stale.resolve([message(1), message(2)])
    await refresh
    assert.deepEqual(plain(fixture.state.messages.value).map(item => item.id), [2])
  } finally { fixture.unmount() }
})

test('broken or blocked local moderation preferences never overwrite stored values on open', async () => {
  for (const blocked of [false, true]) {
    const fixture = toolsFixture({}, [[moderationHelpers.MODERATION_STATE_STORAGE_KEY, '{invalid']], {}, blocked)
    try {
      fixture.toggle('guestbook', true)
      await turn()
      assert.deepEqual(fixture.writes, [])
      assert.notEqual(fixture.state.preferenceNotice.value, '')
      fixture.state.updateModerationMap({ '1': 'hidden' })
      assert.equal(fixture.writes.length, 1, 'only an explicit edit attempts persistence')
      if (blocked) assert.match(fixture.state.preferenceNotice.value, /未能保存/)
    } finally { fixture.unmount() }
  }
})

test('cloud delete requires explicit confirmation and an admin capability; no real service is called', async () => {
  const calls = []
  const denied = moderationFixture(async (...args) => calls.push(args), () => true, { allowCloudDelete: false })
  const cancelled = moderationFixture(async (...args) => calls.push(args), () => false)
  try {
    await denied.state.deleteSingleFromCloud(1)
    await cancelled.state.deleteSingleFromCloud(1)
    await cancelled.state.deleteSingleFromCloud(99)
    cancelled.props.allowCloudDelete = false
    cancelled.props.allowCloudDelete = true
    await cancelled.state.deleteSingleFromCloud(1)
    assert.deepEqual(calls, [])
  } finally { denied.unmount(); cancelled.unmount() }
})

test('partial synthetic deletion publishes successes once and retains failed selections', async () => {
  const first = deferred(), calls = []
  const fixture = moderationFixture(async (token, id) => {
    calls.push([token, id])
    if (id === 1) return first.promise
    throw new Error('synthetic denial')
  })
  try {
    fixture.state.selectedIds.value = [1, 2]
    const pending = fixture.state.deleteBatchFromCloud()
    await fixture.state.deleteBatchFromCloud()
    assert.equal(calls.length, 1)
    first.resolve()
    await pending
    assert.deepEqual(calls.map(([, id]) => id), [1, 2])
    assert.deepEqual(plain(fixture.events), [['deleted', [1]]])
    assert.deepEqual(plain(fixture.state.selectedIds.value), [2])
    assert.match(fixture.state.errorMessage.value, /已删除 1 条/)
    assert.equal(fixture.state.busyDeleting.value, false)
  } finally { fixture.unmount() }
})

for (const action of ['token-change', 'revoke', 'unmount']) {
  test(`a ${action} during a synthetic delete prevents subsequent batch requests or late feedback`, async () => {
    const first = deferred(), calls = []
    const fixture = moderationFixture(async (_token, id) => { calls.push(id); await first.promise })
    fixture.state.selectedIds.value = [1, 2]
    const pending = fixture.state.deleteBatchFromCloud()
    if (action === 'token-change') fixture.props.token = 'different-synthetic-token'
    else if (action === 'revoke') fixture.props.allowCloudDelete = false
    else fixture.unmount()
    first.resolve()
    await pending
    assert.deepEqual(calls, [1])
    assert.deepEqual(fixture.events, [])
    assert.equal(fixture.state.statusMessage.value, '')
    assert.equal(fixture.state.busyDeleting.value, false)
    if (action !== 'unmount') fixture.unmount()
  })
}

test('dedicated admin reads forward AbortSignals, enforce page size, and never send credentials', async () => {
  const source = readFileSync(new URL('../src/lib/adminVisitorToolsApi.ts', import.meta.url), 'utf8')
  const compiled = ts.transpileModule(source.replace('import.meta.env.VITE_API_BASE', 'undefined'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const module = { exports: {} }, calls = []
  vm.runInNewContext(compiled, {
    module, exports: module.exports, URLSearchParams,
    require(id) {
      if (id === './adminVisitorTools') return { ADMIN_MOMENT_PAGE_SIZE }
      if (id === './api') return {}
      assert.equal(id, '@/utils')
      return { fetchJson: async (...args) => { calls.push(args); return { messages: [], moments: [] } } }
    },
  })
  const controller = new AbortController()
  await module.exports.readAdminGuestbook(controller.signal)
  await module.exports.readAdminMomentPage(undefined, 20, controller.signal)
  await module.exports.readAdminMomentPage(21, 10, controller.signal)
  assert.deepEqual(calls.map(([url]) => url), ['/api/guestbook', '/api/couple/moments?limit=20', '/api/couple/moments?limit=10&before_id=21'])
  await assert.rejects(module.exports.readAdminMomentPage(undefined, 21, controller.signal), /超出允许范围/)
  for (const [, timeout, options] of calls) {
    assert.equal(timeout, 8000)
    assert.equal(options.signal, controller.signal)
    assert.deepEqual(Object.keys(options), ['signal'])
  }
})
