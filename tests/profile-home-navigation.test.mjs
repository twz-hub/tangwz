import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import * as vue from 'vue'

const STORAGE_KEY = 'tangwz:home-profile'
const source = readFileSync(new URL('../src/composables/useProfileHome.ts', import.meta.url), 'utf8')
const script = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

function session({ stored = null, readDenied = false, writeDenied = false, getterDenied = false } = {}) {
  const reads = [], writes = []
  const storage = {
    getItem(key) {
      reads.push(key)
      if (readDenied) throw new Error('Session storage reads denied')
      return key === STORAGE_KEY ? stored : null
    },
    setItem(key, value) {
      writes.push([key, value])
      if (writeDenied) throw new Error('Session storage writes denied')
      if (key === STORAGE_KEY) stored = value
    },
  }
  const window = {}
  Object.defineProperty(window, 'sessionStorage', {
    get() {
      if (getterDenied) throw new Error('Session storage unavailable')
      return storage
    },
  })
  const module = { exports: {} }
  vm.runInNewContext(script, {
    module, exports: module.exports, window,
    require(id) {
      assert.equal(id, 'vue', `Unexpected runtime dependency: ${id}`)
      return vue
    },
  })
  return { ...module.exports, reads, writes, get stored() { return stored } }
}

function route(path, profile) {
  return { path, meta: profile === undefined ? {} : { profile } }
}

function navigation(initial = route('/')) {
  const hooks = []
  const router = {
    currentRoute: vue.shallowRef(initial),
    afterEach(hook) { hooks.push(hook); return () => {} },
  }
  function navigate(to, failure) {
    const from = router.currentRoute.value
    if (!failure) router.currentRoute.value = to
    hooks.forEach(hook => hook(to, from, failure))
  }
  return { router, hooks, navigate }
}

test('both personal homes survive navigation through shared pages and the common portal', () => {
  for (const profile of ['tangwz', 'lixq']) {
    const context = session()
    const current = navigation(route(`/${profile}`, profile))
    const firstView = context.useProfileHome()
    context.trackProfileHome(current.router)
    assert.equal(firstView.homePath.value, `/${profile}`)
    for (const path of ['/love', '/blog', '/blog/essay', '/about', '/admin/love', '/']) {
      current.navigate(route(path))
      assert.equal(context.useProfileHome().homePath.value, `/${profile}`, path)
      assert.equal(firstView.homePath.value, `/${profile}`, 'existing views share the same source')
    }
    assert.equal(context.stored, profile)
    assert.ok(context.writes.every(([key]) => key === STORAGE_KEY))
  }
})

test('successful personal-home switches update existing views and the saved source in both directions', () => {
  const context = session()
  const current = navigation(route('/tangwz', 'tangwz'))
  context.trackProfileHome(current.router)
  const view = context.useProfileHome()
  for (const profile of ['lixq', 'tangwz']) {
    current.navigate(route(`/${profile}`, profile))
    current.navigate(route('/guestbook'))
    assert.equal(view.homePath.value, `/${profile}`)
    assert.equal(context.stored, profile)
  }
})

test('a fresh module restores each valid session source after a shared-page refresh', () => {
  for (const profile of ['tangwz', 'lixq']) {
    const beforeRefresh = session()
    const current = navigation(route(`/${profile}`, profile))
    beforeRefresh.trackProfileHome(current.router)
    current.navigate(route('/about'))
    const afterRefresh = session({ stored: beforeRefresh.stored })
    afterRefresh.trackProfileHome(navigation(route('/about')).router)
    assert.equal(afterRefresh.useProfileHome().homePath.value, `/${profile}`)
    assert.ok(afterRefresh.reads.length > 0)
    assert.ok(afterRefresh.reads.every(key => key === STORAGE_KEY))
  }
})

test('missing, malformed and arbitrary session values fall back to the common portal', () => {
  for (const stored of [null, '', 'Lixq', '/lixq', '/admin', 'https://example.invalid', '{"profile":"lixq"}']) {
    const context = session({ stored })
    context.trackProfileHome(navigation(route('/love')).router)
    assert.equal(context.useProfileHome().homePath.value, '/', String(stored))
  }
})

test('failed personal-home navigation does not overwrite the active or persisted source', () => {
  const context = session()
  const current = navigation(route('/tangwz', 'tangwz'))
  context.trackProfileHome(current.router)
  const view = context.useProfileHome()
  const writesBeforeFailure = context.writes.length
  current.navigate(route('/lixq', 'lixq'), new Error('Navigation cancelled'))
  assert.equal(view.homePath.value, '/tangwz')
  assert.equal(context.stored, 'tangwz')
  assert.equal(context.writes.length, writesBeforeFailure)
  current.navigate(route('/love'))
  assert.equal(view.homePath.value, '/tangwz')
})

test('unreadable session storage falls back without breaking later in-memory navigation', () => {
  for (const failure of [{ readDenied: true }, { getterDenied: true }]) {
    const context = session({ stored: 'lixq', ...failure })
    const view = context.useProfileHome()
    assert.equal(view.homePath.value, '/')
    const current = navigation(route('/tangwz', 'tangwz'))
    assert.doesNotThrow(() => context.trackProfileHome(current.router))
    assert.equal(view.homePath.value, '/tangwz')
    assert.doesNotThrow(() => current.navigate(route('/lixq', 'lixq')))
    current.navigate(route('/about'))
    assert.equal(view.homePath.value, '/lixq')
  }
})

test('failed persistence keeps the newest source in memory rather than restoring the stale saved profile', () => {
  const context = session({ stored: 'tangwz', writeDenied: true })
  const current = navigation(route('/lixq', 'lixq'))
  const firstView = context.useProfileHome()
  assert.equal(firstView.homePath.value, '/tangwz')
  assert.doesNotThrow(() => context.trackProfileHome(current.router))
  current.navigate(route('/blog'))
  assert.equal(firstView.homePath.value, '/lixq')
  assert.equal(context.useProfileHome().homePath.value, '/lixq')
  assert.equal(context.stored, 'tangwz')
  assert.ok(context.writes.some(([key, value]) => key === STORAGE_KEY && value === 'lixq'))
})

test('tracking the same router twice installs one hook while another router is tracked independently', () => {
  const context = session()
  const first = navigation(route('/tangwz', 'tangwz'))
  context.trackProfileHome(first.router)
  context.trackProfileHome(first.router)
  assert.equal(first.hooks.length, 1)
  const writesBefore = context.writes.length
  first.navigate(route('/lixq', 'lixq'))
  assert.equal(context.writes.length, writesBefore + 1)
  const second = navigation(route('/about'))
  context.trackProfileHome(second.router)
  context.trackProfileHome(second.router)
  assert.equal(second.hooks.length, 1)
  second.navigate(route('/tangwz', 'tangwz'))
  assert.equal(context.useProfileHome().homePath.value, '/tangwz')
})
