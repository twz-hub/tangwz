import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const source = readFileSync(new URL('../src/components/guestbook/GuestbookHotBoard.vue', import.meta.url), 'utf8')
const compiled = ts.transpileModule(compileScript(parse(source).descriptor, { id: 'guestbook-hot-board-state' }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText

function fixture(initialQuery = '') {
  const module = { exports: {} }
  const props = vue.reactive({
    messages: [], reactions: {}, pinnedIds: [], repliesByParent: undefined,
    timeRange: 'all', limit: 5, dimension: undefined, badgeFilter: undefined,
    selectedAuthor: null, filterQuery: initialQuery, nowMs: 0,
  })
  const emitted = []
  const imports = {
    vue: { ...vue, onUnmounted() {} },
    '@/lib/guestbook-hot': {
      analyzeDiscussionThreadTrees: () => [], buildGuestbookHotV13: () => ({ momentumTop: [], diversityRatioPct: 0, quietGems: [], topicClusters: [] }),
      computeAuthorHonorBadges: () => [], computeAuthorStreaks: () => [], computeGuestbookPulse: () => ({}),
      computeGuestbookVelocityWindow: () => ({}), computeGuestbookWeeklyTrend: () => [], explainGuestbookHotness: () => ({ summary: '' }),
      exportGuestbookHotSnapshotJson: () => '{}', extractHotGuestbookTopics: () => [], formatGuestbookHotReport: () => 'hot report',
      rankActiveGuestbookAuthors: () => [], rankHotGuestbookMessages: () => [], summarizeReactionLeaderboard: () => [],
    },
    '@/composables/useCopyActionFeedback': {
      useCopyActionFeedback: () => ({
        state: vue.ref('idle'), message: vue.ref(''), manualText: vue.ref(''),
        copyText: async () => 'copied', reset() {},
      }),
    },
  }
  vm.runInNewContext(compiled, {
    module, exports: module.exports,
    require(id) {
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Missing dependency ${id}`)
      return imports[id]
    },
  })
  const state = module.exports.default.setup(props, {
    expose() {}, emit: (...args) => emitted.push(args),
  })
  return { props, state, emitted }
}

test('the hot-board search field follows a cleared or replaced parent query', async () => {
  const { props, state } = fixture('from the yearbook')
  assert.equal(state.localKeyword.value, 'from the yearbook')

  props.filterQuery = ''
  await vue.nextTick()
  assert.equal(state.localKeyword.value, '')

  props.filterQuery = 'a different visitor query'
  await vue.nextTick()
  assert.equal(state.localKeyword.value, 'a different visitor query')
})

test('the compact filter reset clears an externally selected author as well as its local query', () => {
  const { props, state, emitted } = fixture('a local query')
  props.selectedAuthor = 'Visitor A'
  state.resetHotFilters()

  assert.deepEqual(emitted, [['selectAuthor', ''], ['update:badgeFilter', 'all'], ['selectQuery', '']])
  assert.equal(state.localKeyword.value, '')
})

test('hot-board copy actions use truthful shared clipboard feedback and label JSON as copy', () => {
  assert.match(source, /useCopyActionFeedback/)
  assert.match(source, /<CopyActionFeedback/)
  assert.match(source, /await copyText\(text,\s*\{/)
  assert.match(source, /await copyText\(json,\s*\{/)
  assert.match(source, /📦 复制 JSON 快照/)
  assert.doesNotMatch(source, /navigator\.clipboard|copiedReport|copiedJson/)
})
