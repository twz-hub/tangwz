import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

const source = readFileSync(new URL('../src/composables/useCopyActionFeedback.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const views = {
  about: readFileSync(new URL('../src/views/AboutView.vue', import.meta.url), 'utf8'),
  skills: readFileSync(new URL('../src/components/about/AboutSkillGraph.vue', import.meta.url), 'utf8'),
  travel: readFileSync(new URL('../src/views/TravelView.vue', import.meta.url), 'utf8'),
  yearbook: readFileSync(new URL('../src/views/YearbookView.vue', import.meta.url), 'utf8'),
  todos: readFileSync(new URL('../src/views/TodosView.vue', import.meta.url), 'utf8'),
  guestbookHighlights: readFileSync(new URL('../src/components/about/AboutGuestbookHighlights.vue', import.meta.url), 'utf8'),
  guestbookHotBoard: readFileSync(new URL('../src/components/guestbook/GuestbookHotBoard.vue', import.meta.url), 'utf8'),
}
const component = readFileSync(new URL('../src/components/CopyActionFeedback.vue', import.meta.url), 'utf8')

function deferred() {
  let resolve
  let reject
  const promise = new Promise((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

function fixture(clipboard) {
  const module = { exports: {} }
  const cleanup = []
  const timers = new Map()
  let timerId = 0
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    navigator: clipboard === undefined ? undefined : { clipboard },
    setTimeout(callback, delay) {
      const id = ++timerId
      timers.set(id, { callback, delay })
      return id
    },
    clearTimeout(id) { timers.delete(id) },
    require(id) {
      assert.equal(id, 'vue')
      return {
        ref: value => ({ value }),
        onBeforeUnmount: callback => cleanup.push(callback),
      }
    },
  })
  const action = module.exports.useCopyActionFeedback()
  return {
    action,
    cleanup,
    timers,
    flushTimers() {
      for (const [id, timer] of [...timers]) {
        timers.delete(id)
        timer.callback()
      }
    },
  }
}

const messages = {
  success: '复制完成',
  manual: '无法自动复制，请手动复制下方文本',
}

test('unsupported clipboard exposes the exact payload instead of reporting false success', async () => {
  const { action } = fixture(undefined)
  const result = await action.copyText('visitor contact text', messages)
  assert.equal(result, 'manual')
  assert.equal(action.state.value, 'manual')
  assert.equal(action.message.value, messages.manual)
  assert.equal(action.manualText.value, 'visitor contact text')
})

test('a rejected clipboard permission also retains a selectable manual copy', async () => {
  const { action } = fixture({ writeText: async () => { throw new Error('permission denied') } })
  const result = await action.copyText('private weekly digest', messages)
  assert.equal(result, 'manual')
  assert.equal(action.state.value, 'manual')
  assert.equal(action.manualText.value, 'private weekly digest')
})

test('successful writes announce success only after the clipboard resolves and expire cleanly', async () => {
  const writes = []
  const { action, timers, flushTimers } = fixture({ writeText: async text => { writes.push(text) } })
  const result = await action.copyText('a filtered matrix', messages)
  assert.equal(result, 'copied')
  assert.deepEqual(writes, ['a filtered matrix'])
  assert.equal(action.state.value, 'copied')
  assert.equal(action.message.value, messages.success)
  assert.equal(action.manualText.value, '')
  assert.equal(timers.size, 1)
  flushTimers()
  assert.equal(action.state.value, 'idle')
  assert.equal(action.message.value, '')
})

test('blank text never enters a success state or creates manual fallback content', async () => {
  const { action } = fixture({ writeText: async () => {} })
  const result = await action.copyText('  \n ', messages)
  assert.equal(result, 'failed')
  assert.equal(action.state.value, 'error')
  assert.equal(action.manualText.value, '')
  assert.notEqual(action.message.value, messages.success)
})

test('a late older permission result cannot overwrite a newer clipboard action', async () => {
  const firstWrite = deferred()
  let count = 0
  const { action } = fixture({
    writeText: () => ++count === 1 ? firstWrite.promise : Promise.resolve(),
  })
  const older = action.copyText('old filtered export', messages)
  const newer = await action.copyText('new filtered export', { ...messages, success: '新内容已复制' })
  assert.equal(newer, 'copied')
  firstWrite.resolve()
  assert.equal(await older, 'stale')
  assert.equal(action.state.value, 'copied')
  assert.equal(action.message.value, '新内容已复制')
  assert.equal(action.manualText.value, '')
})

test('reset clears retained private text and makes an in-flight permission result stale', async () => {
  const pending = deferred()
  const { action } = fixture({ writeText: () => pending.promise })
  const result = action.copyText('private yearbook summary', messages)
  action.reset()
  assert.equal(action.state.value, 'idle')
  assert.equal(action.manualText.value, '')
  pending.resolve()
  assert.equal(await result, 'stale')
  assert.equal(action.state.value, 'idle')
})

test('unmount invalidates pending work and clears any feedback timer', async () => {
  const pending = deferred()
  const { action, cleanup, timers } = fixture({ writeText: () => pending.promise })
  const result = action.copyText('trip itinerary', messages)
  cleanup.forEach(callback => callback())
  pending.resolve()
  assert.equal(await result, 'stale')
  assert.equal(action.state.value, 'idle')
  assert.equal(action.manualText.value, '')
  assert.equal(timers.size, 0)
})

test('manual fallback is visible, read-only, labelled and keyboard-selectable', () => {
  assert.match(component, /state === 'manual' && text/)
  assert.match(component, /<textarea[\s\S]*readonly[\s\S]*aria-label="需要手动复制的文本"/)
  assert.match(component, /@focus="selectOnFocus"/)
  assert.match(component, /function selectAll\(\)/)
  assert.match(component, /Ctrl\+C 或 ⌘C/)
  assert.match(component, /role="status" aria-live="polite" aria-atomic="true"/)
  assert.match(component, /@click="emit\('dismiss'\)"/)
})

test('all visitor copy surfaces use the shared fallback and clear private or stale content', () => {
  for (const [name, view] of Object.entries(views)) {
    assert.match(view, /useCopyActionFeedback/, `${name} uses the common copy state machine`)
    assert.match(view, /CopyActionFeedback/, `${name} renders the accessible fallback`)
  }
  assert.match(views.about, /result === 'copied' \? key : null/)
  assert.match(views.skills, /watch\(\[activeDomain, activeOwner, activeProject, searchQuery\]/)
  assert.match(views.travel, /watch\(\[sharePreviewText, shareCardOpen\]/)
  assert.match(views.travel, /shareCardOpen\.value = false; resetShareCopy\(\)/)
  assert.match(views.yearbook, /function clearPreview\(\): void \{[\s\S]*?resetYearbookCopy\(\)/)
  assert.match(views.todos, /if \(!loggedIn\.value \|\| !showWeeklyReport\.value\) return/)
  assert.match(views.todos, /watch\(\[showWeeklyReport, loggedIn\]/)
  assert.match(views.todos, /resetWeeklyCopy\(\)/)
  assert.match(views.guestbookHighlights, /loadError\.value = '暂时无法加载留言精选/)
  assert.match(views.guestbookHighlights, /loaded && !summary\.items\.length/)
  assert.match(views.guestbookHotBoard, /watch\(\(\) => props\.filterQuery/)
  assert.match(views.guestbookHotBoard, /copiedKind\.value = result === 'copied'/)
})
