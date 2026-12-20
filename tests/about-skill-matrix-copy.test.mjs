import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as skills from '../src/lib/aboutSkillGraph.ts'

const source = readFileSync(new URL('../src/components/about/AboutSkillGraph.vue', import.meta.url), 'utf8')
const transpile = text => ts.transpileModule(text, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const componentCode = transpile(compileScript(parse(source).descriptor, { id: 'about-skill-matrix-copy' }).content)
const feedbackCode = transpile(readFileSync(new URL('../src/composables/useCopyActionFeedback.ts', import.meta.url), 'utf8'))
const emptyMessage = '当前筛选没有可复制的技能矩阵。'

function deferred() {
  let resolve, reject
  const promise = new Promise((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

// Run both the compiled component and the real shared copy helper, not a copy mock.
function fixture(t, clipboard) {
  const scope = vue.effectScope()
  const unmount = [], timers = new Map()
  let timerId = 0, closed = false
  const lifecycleVue = { ...vue, onBeforeUnmount: callback => unmount.push(callback) }
  const feedbackModule = { exports: {} }
  vm.runInNewContext(feedbackCode, {
    module: feedbackModule, exports: feedbackModule.exports,
    navigator: clipboard === undefined ? undefined : { clipboard },
    setTimeout(callback, delay) { timers.set(++timerId, { callback, delay }); return timerId },
    clearTimeout(id) { timers.delete(id) },
    require(id) { assert.equal(id, 'vue'); return lifecycleVue },
  })
  const imports = {
    vue: lifecycleVue,
    '@/components/CopyActionFeedback.vue': {},
    '@/composables/useCopyActionFeedback': feedbackModule.exports,
    '@/lib/aboutSkillGraph': skills,
  }
  const module = { exports: {} }
  vm.runInNewContext(componentCode, {
    module, exports: module.exports,
    require(id) {
      assert.ok(Object.hasOwn(imports, id), `Unexpected dependency: ${id}`)
      return imports[id]
    },
  })
  const state = scope.run(() => module.exports.default.setup({}, { expose() {} }))
  function close() {
    if (closed) return
    closed = true
    unmount.forEach(callback => callback())
    scope.stop()
  }
  t.after(close)
  return { state, timers, close }
}

function assertEmptyFeedback(state) {
  assert.equal(state.copyState.value, 'error')
  assert.equal(state.copyMessage.value, emptyMessage)
  assert.equal(state.copyText.value, '')
}

function assertIdle(state) {
  assert.equal(state.copyState.value, 'idle')
  assert.equal(state.copyMessage.value, '')
  assert.equal(state.copyText.value, '')
}

test('empty filtered skill results never touch the clipboard or create a full-catalog fallback', async t => {
  const writes = []
  const { state, timers } = fixture(t, { writeText: async text => { writes.push(text) } })
  state.searchQuery.value = 'zzzz-no-skill'
  assert.equal(state.filteredNodes.value.length, 0)
  await state.copySkillMatrix()
  assertEmptyFeedback(state)
  assert.deepEqual(writes, [])
  assert.equal(timers.size, 0)
})

test('empty results stay explicit when the Clipboard API is unavailable, with no unrelated manual text', async t => {
  const { state } = fixture(t)
  state.activeDomain.value = 'backend'
  state.activeOwner.value = 'lixq'
  assert.equal(state.filteredNodes.value.length, 0)
  await state.copySkillMatrix()
  assertEmptyFeedback(state)
  state.resetSkillCopy()
  assertIdle(state)
})

test('an unfiltered copy preserves the existing complete matrix and confirms only a successful write', async t => {
  const write = deferred(), writes = []
  const { state, timers } = fixture(t, { writeText(text) { writes.push(text); return write.promise } })
  const copying = state.copySkillMatrix()
  assert.equal(state.copyState.value, 'copying')
  assert.deepEqual(writes, [skills.formatSkillMatrixMarkdown(skills.DEFAULT_SKILL_NODES)])
  write.resolve()
  await copying
  assert.equal(state.copyState.value, 'copied')
  assert.equal(state.copyMessage.value, '技能矩阵已复制。')
  assert.equal(state.copyText.value, '')
  assert.equal(timers.size, 1)
})

test('nonempty copy uses the exact intersection of domain, owner, project and query filters', async t => {
  const writes = []
  const { state } = fixture(t, { writeText: async text => { writes.push(text) } })
  state.activeDomain.value = 'frontend'
  state.activeOwner.value = 'tangwz'
  state.activeProject.value = 'Worker API 网关'
  state.searchQuery.value = 'typescript'
  const expected = skills.filterSkillNodes(skills.DEFAULT_SKILL_NODES, {
    domain: 'frontend', owner: 'tangwz', project: 'Worker API 网关', query: 'typescript',
  })
  assert.equal(expected.length, 1)
  assert.equal(expected[0].id, 'ts')
  await state.copySkillMatrix()
  assert.deepEqual(writes, [skills.formatSkillMatrixMarkdown(expected)])
  assert.ok(writes[0].includes(`涵盖 ${expected.length} 项核心技能`))
  assert.ok(!writes[0].includes(`涵盖 ${skills.DEFAULT_SKILL_NODES.length} 项核心技能`))
})

for (const outcome of ['unavailable', 'denied']) {
  test(`${outcome} clipboard retains exactly the filtered Markdown for manual copying`, async t => {
    const clipboard = outcome === 'denied' ? { writeText: async () => { throw new Error('denied') } } : undefined
    const { state } = fixture(t, clipboard)
    state.selectProject('我们的小窝 (/nest)')
    const expected = skills.formatSkillMatrixMarkdown(state.filteredNodes.value)
    assert.ok(state.filteredNodes.value.length > 0)
    assert.ok(state.filteredNodes.value.length < skills.DEFAULT_SKILL_NODES.length)
    await state.copySkillMatrix()
    assert.equal(state.copyState.value, 'manual')
    assert.equal(state.copyText.value, expected)
    assert.match(state.copyMessage.value, /当前筛选的技能矩阵.*手动复制/)
    assert.doesNotMatch(state.copyMessage.value, /已复制/)
    state.searchQuery.value = 'zzzz-no-skill'
    assertIdle(state)
    await state.copySkillMatrix()
    assertEmptyFeedback(state)
  })
}

const filterChanges = [
  ['domain', state => state.selectDomain('backend')],
  ['owner', state => state.selectOwner('lixq')],
  ['project', state => state.selectProject('我们的小窝 (/nest)')],
  ['query', state => { state.searchQuery.value = 'zzzz-no-skill' }],
]
for (const [name, changeFilter] of filterChanges) {
  test(`${name} changes synchronously invalidate old feedback before a late permission success`, async t => {
    const write = deferred()
    const { state, timers } = fixture(t, { writeText: () => write.promise })
    const copying = state.copySkillMatrix()
    assert.equal(state.copyState.value, 'copying')
    changeFilter(state)
    assertIdle(state)
    write.resolve()
    await copying
    assertIdle(state)
    assert.equal(timers.size, 0)
  })
}

for (const outcome of ['success', 'rejection']) {
  test(`a late clipboard ${outcome} cannot overwrite a newer empty-result error`, async t => {
    const write = deferred()
    const { state, timers } = fixture(t, { writeText: () => write.promise })
    const copying = state.copySkillMatrix()
    state.searchQuery.value = 'zzzz-no-skill'
    assertIdle(state)
    await state.copySkillMatrix()
    assertEmptyFeedback(state)
    if (outcome === 'success') write.resolve()
    else write.reject(new Error('old permission rejected'))
    await copying
    assertEmptyFeedback(state)
    assert.equal(timers.size, 0)
  })
}

test('resetting filters recovers from empty results and clears completed feedback and timers synchronously', async t => {
  const writes = []
  const { state, timers } = fixture(t, { writeText: async text => { writes.push(text) } })
  state.searchQuery.value = 'zzzz-no-skill'
  await state.copySkillMatrix()
  assertEmptyFeedback(state)
  state.resetSkillFilters()
  assertIdle(state)
  await state.copySkillMatrix()
  assert.equal(state.copyState.value, 'copied')
  assert.equal(timers.size, 1)
  state.selectOwner('lixq')
  assertIdle(state)
  assert.equal(timers.size, 0)
  assert.equal(writes.length, 1)
})

test('unmount discards late permission rejection and cannot create new copy work', async t => {
  const write = deferred(), writes = []
  const { state, timers, close } = fixture(t, { writeText(text) { writes.push(text); return write.promise } })
  const copying = state.copySkillMatrix()
  close()
  write.reject(new Error('permission rejected after unmount'))
  await copying
  assertIdle(state)
  await state.copySkillMatrix()
  assertIdle(state)
  assert.equal(writes.length, 1)
  assert.equal(timers.size, 0)
})

test('skill detail avoids announcing hover-driven content while deliberate selection gets concise feedback', async t => {
  const { state } = fixture(t)
  assert.equal(state.skillSelectionAnnouncement.value, '')
  state.hoveredSkillId.value = 'ts'
  assert.equal(state.skillSelectionAnnouncement.value, '', 'pointer hover must not announce the changing detail panel')
  state.selectSkill('ts')
  const selected = skills.DEFAULT_SKILL_NODES.find(node => node.id === 'ts')
  assert.ok(selected)
  assert.equal(state.selectedSkillId.value, 'ts')
  assert.equal(state.skillSelectionAnnouncement.value, `已选择技能：${selected.name}。`)
})

test('skill detail markup keeps the rich panel outside live regions and exposes only the atomic selection status', () => {
  assert.match(source, /<div class="skill-detail glass-chip">\s*<p class="sr-only" role="status" aria-live="polite" aria-atomic="true">\{\{ skillSelectionAnnouncement \}\}<\/p>/)
  assert.doesNotMatch(source, /<div class="skill-detail glass-chip" aria-live=/)
  assert.match(source, /const skillSelectionAnnouncement = ref\(''\)/)
  assert.match(source, /if \(target\) skillSelectionAnnouncement\.value = `已选择技能：\$\{target\.name\}。`/)
})

test('copy retains the existing visible control and accessible feedback with no new data source or persistence', () => {
  assert.match(source, /aria-label="复制 Markdown 技能矩阵"/)
  assert.match(source, /@click="copySkillMatrix"/)
  assert.match(source, /<CopyActionFeedback[\s\S]*?:state="copyState"[\s\S]*?:message="copyMessage"[\s\S]*?:text="copyText"[\s\S]*?@dismiss="resetSkillCopy"/)
  assert.doesNotMatch(source, /filteredNodes\.value\.length > 0 \? filteredNodes\.value : skillNodes/)
  assert.doesNotMatch(source, /fetch\(|localStorage|sessionStorage|setInterval|Admin|\/api\//)
})
