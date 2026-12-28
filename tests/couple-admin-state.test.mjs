import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as authStorage from '../src/lib/couple-auth-storage.ts'
import { registerCoupleAuthCases } from './helpers/couple-auth-cases.mjs'

const source = readFileSync(new URL('../src/views/CoupleAdminView.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
const componentScript = compileScript(descriptor, { id: 'CoupleAdminView' })
const script = ts.transpileModule(componentScript.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const template = ts.transpileModule(compileTemplate({
  source: descriptor.template.content, filename: 'CoupleAdminView.vue', id: 'CoupleAdminView',
  compilerOptions: { bindingMetadata: componentScript.bindings },
}).code, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const noop = () => {}
const turn = () => new Promise(resolve => setImmediate(resolve))
const profile = { name1: 'Cloud name', name2: 'Partner', avatar1: '/avatar.webp', avatar2: '', anniversary: '2024-01-01', quotes: 'Cloud quote' }

registerCoupleAuthCases('couple admin', (_, storage, coupleCheckAuth) => setup({
  coupleCheckAuth, fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
}, { storage }))

test('a stale wish toggle cannot reverse another tab’s acknowledged completion', async () => {
  const savedWish = { id: 1, content: 'Shared wish', author: 'tangwz', done: false, created_at: 1 }
  const requests = []
  const api = {
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    fetchCoupleWishes: async () => [{ ...savedWish }],
    coupleToggleWish: async (_token, id, expectedDone) => {
      requests.push([id, expectedDone])
      if (expectedDone !== undefined && expectedDone !== savedWish.done) throw new Error('Wish changed; refresh before retrying')
      savedWish.done = !savedWish.done
    },
  }
  const first = setup(api)
  const second = setup(api)
  await first.login('test-token-xxx')
  await second.login('test-token-xxx')
  await first.toggleWish(1)
  assert.equal(first.wishes.value[0].done, true)
  await second.toggleWish(1)
  assert.equal(savedWish.done, true)
  assert.equal(second.wishes.value[0].done, false)
  assert.match(second.message.value, /changed/)
  assert.equal(second.togglingWishes.value.size, 0)
  await second.loadDatesWishes()
  await second.toggleWish(1)
  assert.equal(savedWish.done, false)
  assert.equal(second.wishes.value[0].done, false)
  assert.equal(second.message.value, '')
  assert.deepEqual(requests, [[1, false], [1, false], [1, true]])
})

test('wish and todo writes transmit expected states and only deletion permits a legacy empty body', async () => {
  const module = { exports: {} }
  const requests = []
  const apiSource = readFileSync(new URL('../src/lib/api.ts', import.meta.url), 'utf8').replaceAll('import.meta.env.VITE_API_BASE', "''")
  const compiled = ts.transpileModule(apiSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInNewContext(compiled, {
    module, exports: module.exports,
    require: () => ({ HttpError: Error, fetchJson: async (path, _timeout, options) => {
      requests.push({ path, method: options.method, body: options.body })
      return { ok: true }
    } }),
  })
  for (const [action, collection, method] of [
    ['coupleToggleWish', 'wishes', 'PUT'], ['coupleToggleTodo', 'todos', 'PUT'], ['coupleDeleteTodo', 'todos', 'DELETE'],
  ]) {
    for (const expected of method === 'DELETE' ? [false, true, undefined] : [false, true]) {
      await module.exports[action]('test-token-xxx', 1, expected)
      const request = requests.at(-1)
      assert.equal(request.path, `/api/couple/${collection}/1`)
      assert.equal(request.method, method)
      assert.equal(request.body, expected === undefined ? undefined : JSON.stringify({ expected_done: expected }))
    }
  }
})

function deferred() {
  let resolve, reject
  const promise = new Promise((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

function setup(api, { storage = new Map(), ...utilities } = {}, settings = vue.ref(null), refreshCoupleProfile = async () => true, loadSiteSettings = async () => true) {
  const module = { exports: {} }
  const events = new Map()
  const window = {
    confirm: () => true,
    addEventListener: (name, handler) => events.set(name, handler),
    removeEventListener: (name, handler) => { if (events.get(name) === handler) events.delete(name) },
  }
  let mount, unmount, leave = () => true
  const imports = {
    'vue-router': { onBeforeRouteLeave: callback => { leave = callback } },
    '@/lib/api': { coupleCheckAuth: async () => 'tangwz', fetchCoupleDates: async () => [], fetchCoupleWishes: async () => [], ...api },
    '@/lib/couple-auth-storage': authStorage,
    '@/config': { coupleConfig: { names: ['Default', 'Partner'], avatars: ['', ''], anniversary: '2024-01-01', quotes: ['Default quote'] } },
    '@/composables/useSiteSettings': {
      useSiteSettings: () => settings, loadSiteSettings,
      applySiteSettings: patch => { settings.value = { ...settings.value, ...patch } },
    },
    '@/composables/useCoupleProfile': { refreshCoupleProfile },
    '@/utils': {
      safeStorage: {
        get: key => storage.get(key) ?? null,
        set: (key, value) => { storage.set(key, value); return true },
        remove: key => storage.delete(key),
      },
      ...utilities,
    },
  }
  vm.runInNewContext(script, {
    module, exports: module.exports, Date, Error, console, window,
    require(id) {
      if (id === 'vue') return { ...vue, onMounted: callback => { mount = callback }, onUnmounted: callback => { unmount = callback } }
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Missing dependency: ${id}`)
      return imports[id]
    },
  })
  const state = module.exports.default.setup({}, { expose: noop })
  return Object.assign(state, { lifecycle: { window, events, mount, unmount, leave } })
}

function renderControl(state, matches) {
  const module = { exports: {} }
  vm.runInNewContext(template, {
    module, exports: module.exports,
    require: () => ({ ...vue, withDirectives: node => node, resolveComponent: name => name }),
  })
  const tree = module.exports.render({}, [], {}, vue.proxyRefs(state))
  const visit = node => {
    if (!node || typeof node !== 'object') return undefined
    if (matches(node)) return node
    if (Array.isArray(node.children)) {
      for (const child of node.children) {
        const found = visit(child)
        if (found) return found
      }
    }
  }
  return visit(tree)
}

test('failed publication protects text and photos on logout, route leave and browser close until discarded', async () => {
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    coupleCreateMoment: async () => { throw new Error('offline') },
  })
  const { mount, unmount, leave, window, events } = state.lifecycle
  let confirmations = 0
  window.confirm = () => { confirmations++; return false }
  await mount()
  await state.login('test-token-xxx')
  state.composerContent.value = 'Unpublished'
  state.composerImages.value = ['/local.webp']
  await state.post()
  assert.equal(state.composerError.value, 'offline')
  state.logout()
  assert.equal(state.loggedIn.value, true)
  assert.equal(state.composerContent.value, 'Unpublished')
  assert.equal(state.composerImages.value[0], '/local.webp')
  state.composerContent.value = ''
  assert.equal(leave(), false)
  assert.equal(confirmations, 2)
  let prevented = false
  events.get('beforeunload')({ preventDefault: () => { prevented = true } })
  assert.equal(prevented, true)
  assert.equal(confirmations, 2)
  state.composerImages.value = []
  state.composerContent.value = 'Text only'
  assert.equal(leave(), false)
  window.confirm = () => true
  state.logout()
  assert.equal(state.loggedIn.value, false)
  assert.equal(state.composerContent.value, '')
  unmount()
  assert.equal(events.has('beforeunload'), false)
})

test('prefilled defaults and saved values do not prompt; profile edits made during save still do', async () => {
  const pending = deferred()
  const state = setup({
    fetchCoupleProfile: async () => null, coupleListAllMoments: async () => [],
    adminSaveCoupleProfile: () => pending.promise,
  })
  const { leave, window } = state.lifecycle
  window.confirm = () => false
  await state.login('test-token-xxx')
  assert.equal(leave(), true)
  state.profileForm.value.quotes = 'One'
  assert.equal(leave(), false)
  const saving = state.saveProfile()
  state.profileForm.value.quotes = 'Two'
  pending.resolve()
  await saving
  state.logout()
  assert.equal(state.profileForm.value.quotes, 'Two')
  assert.equal(leave(), false)
  state.profileForm.value.quotes = 'One'
  assert.equal(leave(), true)
})

test('unfinished dates and wishes block accidental exits, not retained date options after a successful add', async () => {
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    coupleCreateDate: async () => {}, coupleCreateWish: async () => {},
  })
  const { leave, window } = state.lifecycle
  window.confirm = () => false
  await state.login('test-token-xxx')
  state.dateForm.value.date = '2026-12-15'
  assert.equal(leave(), false)
  state.dateForm.value.title = 'Birthday'
  state.dateForm.value.repeat = true
  state.logout()
  assert.equal(state.dateForm.value.title, 'Birthday')
  await state.addDate()
  assert.equal(leave(), true)
  state.wishForm.value = 'Picnic'
  assert.equal(leave(), false)
  state.logout()
  assert.equal(state.wishForm.value, 'Picnic')
  await state.addWish()
  assert.equal(leave(), true)
  state.logout()
  assert.equal(state.loggedIn.value, false)
})

test('a failed superseded date refresh does not overwrite newer successful wish feedback', async () => {
  const staleDates = deferred()
  let dateReads = 0
  let wishReads = 0
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    fetchCoupleDates: async () => {
      dateReads++
      if (dateReads === 2) return staleDates.promise
      if (dateReads === 3) return [{ id: 1, title: 'Latest date', date: '2026-12-15', repeat: false, author: 'tangwz', created_at: 1 }]
      return []
    },
    fetchCoupleWishes: async () => {
      wishReads++
      return wishReads === 3 ? [{ id: 2, content: 'Latest wish', author: 'tangwz', done: false, created_at: 1 }] : []
    },
    coupleCreateDate: async () => {}, coupleCreateWish: async () => {},
  })
  await state.login('test-token-xxx')
  state.dateForm.value.title = 'Birthday'
  state.dateForm.value.date = '2026-12-15'
  const addingDate = state.addDate()
  await turn()
  assert.equal(dateReads, 2)

  state.wishForm.value = 'Picnic'
  await state.addWish()
  assert.equal(state.dates.value[0].title, 'Latest date')
  assert.equal(state.wishes.value[0].content, 'Latest wish')

  staleDates.reject(new Error('obsolete request failed'))
  await addingDate
  assert.equal(state.message.value, '')
  assert.equal(state.dateAdding.value, false)
  assert.equal(state.wishAdding.value, false)
})

test('login does not replay a recovered list failure when the slower moments request finishes', async () => {
  const moments = deferred()
  let reads = 0
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: () => moments.promise,
    fetchCoupleWishes: async () => {
      if (++reads === 1) throw new Error('initial list failed')
      return [{ id: 1, content: 'Picnic', author: 'tangwz', done: false, created_at: 1 }]
    },
    coupleCreateWish: async () => {},
  })
  const login = state.login('test-token-xxx')
  await turn()
  assert.equal(state.loggedIn.value, true)
  assert.equal(reads, 1)
  state.wishForm.value = 'Picnic'
  await state.addWish()
  assert.equal(state.wishes.value[0].content, 'Picnic')
  assert.equal(state.authenticating.value, true)
  moments.reject(new Error('moments failed'))
  await login
  assert.equal(state.authenticating.value, false)
  assert.match(state.message.value, /动态列表.*加载失败/)
  assert.doesNotMatch(state.message.value, /纪念日|心愿/)
})

test('list recovery removes only its own warning, not a moments or delete failure', async () => {
  let reads = 0
  const state = setup({
    fetchCoupleProfile: async () => profile,
    coupleListAllMoments: async () => { throw new Error('moments failed') },
    fetchCoupleDates: async () => {
      if (++reads === 1) throw new Error('initial dates failed')
      return []
    },
    fetchCoupleWishes: async () => [{ id: 1, content: 'Picnic', author: 'tangwz', done: false, created_at: 1 }],
    coupleCreateWish: async () => {},
    coupleDeleteWish: async () => { throw new Error('delete failed') },
  })
  await state.login('test-token-xxx')
  assert.match(state.message.value, /动态列表、纪念日\/心愿加载失败/)
  state.wishForm.value = 'Picnic'
  await state.addWish()
  assert.match(state.message.value, /动态列表加载失败/)
  assert.doesNotMatch(state.message.value, /纪念日|心愿/)
  await state.removeWish(1)
  await state.loadDatesWishes()
  assert.match(state.message.value, /动态列表加载失败/)
  assert.match(state.message.value, /delete failed/)
  state.logout()
  assert.equal(state.message.value, '')
})

test('a current refresh failure survives an older success and clears only once both lists recover', async () => {
  const stale = deferred()
  let reads = 0
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    fetchCoupleDates: async () => {
      if (++reads === 1) return []
      if (reads === 2) return stale.promise
      if (reads === 3) throw new Error('current refresh failed')
      return [{ id: 1, title: 'Birthday', author: 'tangwz' }]
    },
    coupleCreateDate: async () => {}, coupleCreateWish: async () => {},
  })
  await state.login('test-token-xxx')
  state.dateForm.value = { title: 'Birthday', date: '2026-12-15', repeat: false }
  const addingDate = state.addDate()
  await turn()
  state.wishForm.value = 'Picnic'
  await state.addWish()
  assert.equal(state.wishAdding.value, false)
  assert.equal(state.dateAdding.value, true)
  assert.match(state.message.value, /心愿已添加，列表刷新失败/)
  stale.resolve([{ id: 99, title: 'Stale' }])
  await addingDate
  assert.equal(state.dateAdding.value, false)
  assert.equal(state.dates.value.length, 0)
  assert.match(state.message.value, /心愿已添加，列表刷新失败/)
  state.wishForm.value = 'Walk'
  await state.addWish()
  assert.equal(state.dates.value[0].title, 'Birthday')
  assert.equal(state.message.value, '')
})

test('a failed refresh from a logged-out session cannot unlock or mask the new refresh failure', async () => {
  const first = deferred(), second = deferred()
  let reads = 0
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    fetchCoupleWishes: async () => {
      if (++reads === 2) return first.promise
      if (reads === 4) return second.promise
      return []
    },
    coupleCreateDate: async () => {},
  })
  const addDate = () => {
    state.dateForm.value = { title: 'Birthday', date: '2026-12-15', repeat: false }
    return state.addDate()
  }
  await state.login('test-token-first')
  const oldWrite = addDate()
  await turn()
  state.logout()
  assert.equal(state.dateAdding.value, false)
  await state.login('test-token-second')
  const currentWrite = addDate()
  await turn()
  assert.equal(reads, 4)
  first.reject(new Error('previous session failed'))
  await oldWrite
  assert.equal(state.message.value, '')
  assert.equal(state.dateAdding.value, true)
  second.reject(new Error('current session failed'))
  await currentWrite
  assert.equal(state.dateAdding.value, false)
  assert.match(state.message.value, /纪念日已添加，列表刷新失败/)
})

test('route leave is refused while a moment post is in flight until the server acknowledges it', async () => {
  const acknowledgement = deferred()
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    coupleCreateMoment: async () => acknowledgement.promise,
  })
  let prompts = 0
  state.lifecycle.window.confirm = () => { prompts++; return true }
  await state.login('test-token-xxx')
  state.composerContent.value = 'Pending publication'
  const posting = state.post()
  assert.equal(state.posting.value, true)
  assert.equal(state.lifecycle.leave(), false)
  assert.equal(prompts, 0)
  const alert = () => renderControl(state, node => node.props?.role === 'alert')
  assert.match(alert().children, /正在发布.*无法取消/)
  acknowledgement.resolve({ id: 9 })
  await posting
  assert.equal(state.posting.value, false)
  assert.equal(alert(), undefined)
  assert.equal(state.lifecycle.leave(), true)
  assert.equal(prompts, 0)
})

test('a failed post replaces the leave warning with the error and restores the draft guard', async () => {
  const acknowledgement = deferred()
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    coupleCreateMoment: () => acknowledgement.promise,
  })
  let prompts = 0
  state.lifecycle.window.confirm = () => { prompts++; return false }
  await state.login('test-token-xxx')
  state.composerImages.value = ['/local.webp']
  const posting = state.post()
  assert.equal(state.lifecycle.leave(), false)
  assert.equal(prompts, 0)
  acknowledgement.reject(new Error('offline'))
  await posting
  assert.equal(renderControl(state, node => node.props?.role === 'alert').children, 'offline')
  assert.deepEqual([...state.composerImages.value], ['/local.webp'])
  assert.equal(state.lifecycle.leave(), false)
  assert.equal(prompts, 1)
})

test('moment shortcut ignores IME confirmation, repeat and plain Enter, then publishes trimmed text once', async () => {
  const writes = []
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    coupleCreateMoment: async (_token, text) => { writes.push(text); return { id: writes.length } },
  })
  const composer = () => renderControl(state, node => node.type === 'textarea' && node.props.placeholder?.includes('Ctrl+Enter'))
  assert.equal(composer(), undefined)
  await state.login('test-token')
  const keydown = composer().props.onKeydown
  const enter = async options => {
    let prevented = false
    for (const handler of [keydown].flat()) handler({ key: 'Enter', preventDefault() { prevented = true }, ...options })
    await turn()
    return prevented
  }
  state.composerContent.value = '  未完成  '
  assert.equal(await enter({ ctrlKey: true, isComposing: true }), false)
  assert.equal(await enter({ metaKey: true, keyCode: 229 }), false)
  assert.equal(await enter({}), false)
  await enter({ ctrlKey: true, repeat: true })
  assert.deepEqual(writes, [])
  for (const modifier of ['ctrlKey', 'metaKey']) {
    state.composerContent.value = `  ${modifier}  `
    assert.equal(await enter({ [modifier]: true }), true)
    assert.equal(state.myMoments.value[0].content, modifier)
  }
  assert.deepEqual(writes, ['ctrlKey', 'metaKey'])
})

test('empty and overlong submissions retain inputs and explain why; photo-only moments still publish', async () => {
  const writes = []
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    coupleCreateMoment: async (_token, text, images) => { writes.push([text, [...images]]); return { id: 1 } },
    coupleCreateWish: async () => writes.push('wish'), coupleCreateDate: async () => writes.push('date'),
  })
  await state.login('test-token')
  await state.post()
  await state.addWish()
  assert.ok(state.composerError.value)
  assert.ok(state.wishError.value)
  state.composerImages.value = ['photo']
  state.composerContent.value = '文'.repeat(501)
  state.wishForm.value = '愿'.repeat(101)
  state.dateForm.value = { title: '日'.repeat(31), date: '2026-12-25', repeat: false }
  await state.post()
  await state.addWish()
  await state.addDate()
  assert.deepEqual(writes, [])
  assert.match(state.composerError.value, /500/)
  assert.match(state.wishError.value, /100/)
  assert.match(state.dateError.value, /30/)
  assert.equal(state.composerContent.value.length, 501)
  assert.equal(state.wishForm.value.length, 101)
  assert.equal(state.dateForm.value.title.length, 31)
  state.composerContent.value = '   '
  await state.post()
  assert.deepEqual(writes, [['', ['photo']]])
  assert.equal(state.composerError.value, '')
  assert.equal(state.composerContent.value, '')
})

test('moment photos cannot be removed or submitted twice while a post is pending', async () => {
  const pending = deferred()
  const writes = []
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    coupleCreateMoment: async (_token, text, images) => {
      writes.push([text, [...images]])
      return pending.promise
    },
  })
  await state.login('test-token-xxx')
  state.composerContent.value = 'First'
  state.composerImages.value = ['A', 'B']
  const publishing = state.post()
  const remove = renderControl(state, node => node.props?.class === 'thumb-remove')
  const publish = renderControl(state, node => node.type === 'button' && node.children?.trim?.() === '发布')
  const composer = renderControl(state, node => node.type === 'textarea' && node.props?.onKeydown)
  remove.props.onClick()
  const duringPost = [...state.composerImages.value]
  state.composerContent.value = 'Next'
  const duplicate = publish.props.onClick()
  composer.props.onKeydown({ key: 'Enter', ctrlKey: true, preventDefault() {} })
  pending.resolve({ id: 1 })
  await Promise.all([publishing, duplicate])
  assert.deepEqual([...state.composerImages.value], [])
  assert.deepEqual(duringPost, ['A', 'B'])
  assert.equal(remove.props.disabled, true)
  assert.equal(publish.props.disabled, true)
  assert.equal(state.composerContent.value, 'Next')
  assert.deepEqual([...state.myMoments.value[0].images], ['A', 'B'])
  state.composerContent.value = ''
  await state.post()
  assert.deepEqual(writes, [['First', ['A', 'B']]])
})

test('moment photos stay intact on post failure and can be removed again', async () => {
  const pending = deferred()
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    coupleCreateMoment: () => pending.promise,
  })
  await state.login('test-token-xxx')
  state.composerImages.value = ['A', 'B']
  const remove = () => renderControl(state, node => node.props?.class === 'thumb-remove')
  const publishing = state.post()
  remove().props.onClick()
  pending.reject(new Error('offline'))
  await publishing
  assert.equal(state.composerError.value, 'offline')
  assert.deepEqual([...state.composerImages.value], ['A', 'B'])
  assert.equal(remove().props.disabled, false)
  remove().props.onClick()
  assert.deepEqual([...state.composerImages.value], ['B'])
})

test('a late initial moment snapshot cannot remove a successfully published moment', async () => {
  const initial = deferred()
  const created = { id: 3, author: 'tangwz', content: 'New moment', images: [], created_at: 3 }
  const previous = { id: 2, author: 'tangwz', content: 'Previous moment', images: [], created_at: 2 }
  let reads = 0
  const state = setup({
    fetchCoupleProfile: async () => profile,
    coupleListAllMoments: () => ++reads === 1 ? initial.promise : Promise.resolve([created, previous]),
    coupleCreateMoment: async () => ({ id: created.id }),
  })
  const login = state.login('test-token')
  await turn()
  assert.equal(state.loggedIn.value, true)
  state.composerContent.value = created.content
  await state.post()
  assert.deepEqual(Array.from(state.moments.value, moment => moment.id), [3])
  initial.resolve([previous])
  await login
  assert.deepEqual(Array.from(state.moments.value, moment => moment.id), [3, 2])
  assert.equal(state.composerContent.value, '')
})

test('late profile loading preserves edited fields while filling untouched fields and the server baseline', async () => {
  const initial = deferred()
  let saved
  const state = setup({
    fetchCoupleProfile: () => initial.promise,
    coupleListAllMoments: async () => [],
    adminSaveCoupleProfile: async (_token, payload) => { saved = payload },
  })
  const login = state.login('test-token')
  await turn()
  state.profileForm.value.name1 = 'Typed name'
  state.profileForm.value.avatar1 = '/chosen-avatar.webp'
  initial.resolve(profile)
  await login
  assert.equal(state.profileForm.value.name1, 'Typed name')
  assert.equal(state.profileForm.value.avatar1, '/chosen-avatar.webp')
  assert.equal(state.profileForm.value.anniversary, profile.anniversary)
  assert.equal(state.profileForm.value.quotes, profile.quotes)
  await state.saveProfile()
  assert.equal(saved.name1, 'Typed name')
  assert.equal(saved.avatar1, '/chosen-avatar.webp')
  assert.deepEqual(Object.keys(saved).sort(), ['avatar1', 'name1'])
})

test('saving one profile field never replays stale shared fields or the other author’s later edits', async () => {
  const server = { ...profile }
  const writes = []
  const open = async author => {
    const state = setup({
      coupleCheckAuth: async () => author,
      fetchCoupleProfile: async () => ({ ...server }), coupleListAllMoments: async () => [],
      adminSaveCoupleProfile: async (_token, patch, expected) => {
        writes.push({ ...patch })
        if (Object.keys(patch).some(field => server[field] !== expected[field])) throw new Error('空间设置已变更')
        Object.assign(server, patch)
      },
    })
    await state.login('test-token')
    return state
  }
  const first = await open('tangwz')
  const second = await open('lixq')
  first.profileForm.value.quotes = 'New quote'
  first.profileForm.value.anniversary = '2026-01-01'
  await first.saveProfile()
  second.profileForm.value.name2 = 'New name'
  await second.saveProfile()
  assert.deepEqual(server, { ...profile, name2: 'New name', quotes: 'New quote', anniversary: '2026-01-01' })
  await second.saveProfile()
  assert.match(second.profileMessage.value, /没有改动/)
  second.profileForm.value.quotes = 'Updated quote'
  await second.saveProfile()
  assert.match(second.profileMessage.value, /已变更/)
  assert.equal(second.profileForm.value.quotes, 'Updated quote')
  second.lifecycle.window.confirm = () => false
  assert.equal(second.lifecycle.leave(), false)
  await second.saveProfile()
  assert.match(second.profileMessage.value, /已变更/)
  first.profileForm.value.anniversary = profile.anniversary
  await first.saveProfile()
  assert.deepEqual(writes, [
    { quotes: 'New quote', anniversary: '2026-01-01' }, { name2: 'New name' },
    { quotes: 'Updated quote' }, { quotes: 'Updated quote' }, { anniversary: profile.anniversary },
  ])
  assert.equal(server.quotes, 'New quote')
  assert.equal(server.anniversary, profile.anniversary)
})

test('profile route leave prompts while an update is in flight even after fields return to the old value', async () => {
  const acknowledgement = deferred()
  const state = setup({
    fetchCoupleProfile: async () => ({ ...profile }), coupleListAllMoments: async () => [],
    adminSaveCoupleProfile: () => acknowledgement.promise,
  })
  await state.login('test-token')
  state.profileForm.value.quotes = 'Pending quote'
  const saving = state.saveProfile()
  state.profileForm.value.quotes = profile.quotes
  state.lifecycle.window.confirm = () => false
  assert.equal(state.lifecycle.leave(), false)
  acknowledgement.resolve()
  await saving
  assert.match(state.profileMessage.value, /已保存.*未保存/)
  state.profileForm.value.quotes = 'Pending quote'
  assert.equal(state.lifecycle.leave(), true)
  assert.doesNotMatch(state.profileMessage.value, /未保存/)
})

test('profile checks compare raw server values rather than defaults, then only advance acknowledged fields', async () => {
  const expectations = []
  const state = setup({
    fetchCoupleProfile: async () => ({ ...profile, quotes: '', avatar1: '' }),
    coupleListAllMoments: async () => [],
    adminSaveCoupleProfile: async (_token, _payload, expected) => { expectations.push({ ...expected }) },
  }, {}, vue.ref({ tangwz_avatar: '/site.webp' }))
  await state.login('test-token-xxx')
  assert.equal(state.profileForm.value.quotes, 'Default quote')
  assert.equal(state.profileForm.value.avatar1, '/site.webp')
  state.profileForm.value.quotes = '  New quote  '
  await state.saveProfile()
  state.profileForm.value.quotes = 'Next'
  state.profileForm.value.avatar1 = '/new.webp'
  await state.saveProfile()
  assert.deepEqual(expectations, [{ quotes: '' }, { quotes: 'New quote', avatar1: '' }])
})

test('an initial list containing a new moment before its POST response cannot duplicate that moment', async () => {
  const initial = deferred(), acknowledgement = deferred()
  const created = { id: 3, author: 'tangwz', content: 'New moment', images: [], created_at: 3 }
  const previous = { id: 2, author: 'tangwz', content: 'Previous moment', images: [], created_at: 2 }
  const state = setup({
    fetchCoupleProfile: async () => profile,
    coupleListAllMoments: () => initial.promise,
    coupleCreateMoment: () => acknowledgement.promise,
  })
  const login = state.login('test-token')
  await turn()
  state.composerContent.value = created.content
  const posting = state.post()
  initial.resolve([created, previous])
  await login
  acknowledgement.resolve({ id: created.id })
  await posting
  assert.deepEqual(Array.from(state.moments.value, moment => moment.id), [3, 2])
})

test('a deleted moment cannot reappear from the stale login list snapshot', async () => {
  const initial = deferred()
  const deleted = { id: 3, author: 'tangwz', content: 'Deleted moment', images: [], created_at: 3 }
  const previous = { id: 2, author: 'tangwz', content: 'Previous moment', images: [], created_at: 2 }
  let reads = 0
  const state = setup({
    fetchCoupleProfile: async () => profile,
    coupleListAllMoments: () => ++reads === 1 ? initial.promise : Promise.resolve([previous]),
    coupleDeleteMoment: async () => {},
  })
  const login = state.login('test-token')
  await turn()
  await state.remove(deleted.id)
  initial.resolve([deleted, previous])
  await login
  assert.equal(reads, 2)
  assert.deepEqual(Array.from(state.moments.value, moment => moment.id), [2])
  assert.equal(state.moments.value.some(moment => moment.id === deleted.id), false)
})

test('profile saving waits for a successful load even when the user already entered valid fields', async () => {
  const initial = deferred()
  let writes = 0
  const state = setup({
    fetchCoupleProfile: () => initial.promise,
    coupleListAllMoments: async () => [],
    adminSaveCoupleProfile: async () => { writes++ },
  })
  const login = state.login('test-token')
  await turn()
  state.profileForm.value.name1 = 'Typed name'
  state.profileForm.value.anniversary = '2024-02-03'
  await state.saveProfile()
  assert.equal(writes, 0)
  assert.equal(state.profileReady.value, false)
  assert.equal(state.profileLoading.value, true)
  initial.resolve(profile)
  await login
  assert.equal(state.profileReady.value, true)
  assert.equal(state.profileLoading.value, false)
  await state.saveProfile()
  assert.equal(writes, 1)
})

test('a failed profile can be retried without losing edits made before or during the retry', async () => {
  const retryResult = deferred()
  let reads = 0, saved
  const state = setup({
    fetchCoupleProfile: async () => {
      if (++reads === 1) throw new Error('temporary failure')
      return retryResult.promise
    },
    coupleListAllMoments: async () => [],
    adminSaveCoupleProfile: async (_token, payload) => { saved = payload },
  })
  await state.login('test-token')
  assert.equal(state.profileReady.value, false)
  assert.equal(state.profileLoadError.value, true)
  state.profileForm.value.name1 = 'Typed after failure'
  state.profileForm.value.anniversary = '2024-02-03'
  assert.equal(state.profileForm.value.name1, 'Typed after failure')
  await state.saveProfile()
  assert.equal(saved, undefined)
  const retry = state.retryProfile()
  assert.equal(state.profileForm.value.name1, 'Typed after failure')
  await turn()
  await state.retryProfile()
  assert.equal(reads, 2)
  state.profileForm.value.quotes = 'Typed during retry'
  retryResult.resolve(profile)
  await retry
  assert.equal(state.profileReady.value, true)
  assert.equal(state.profileLoadError.value, false)
  assert.equal(state.profileLoading.value, false)
  assert.equal(state.profileForm.value.name1, 'Typed after failure')
  assert.equal(state.profileForm.value.quotes, 'Typed during retry')
  assert.equal(state.profileForm.value.avatar1, profile.avatar1)
  await state.saveProfile()
  assert.equal(saved.name1, 'Typed after failure')
  assert.equal(saved.quotes, 'Typed during retry')
})

test('an explicit null profile permits saving the configured defaults', async () => {
  let saved, previous
  const state = setup({
    fetchCoupleProfile: async () => null,
    coupleListAllMoments: async () => [],
    adminSaveCoupleProfile: async (_token, payload, expected) => { saved = payload; previous = { ...expected } },
  })
  await state.login('test-token')
  assert.equal(state.profileReady.value, true)
  assert.equal(state.profileLoadError.value, false)
  await state.saveProfile()
  assert.equal(saved.name1, 'Default')
  assert.equal(saved.quotes, 'Default quote')
  assert.deepEqual(previous, { name1: '', quotes: '', anniversary: '' })
})

test('logout clears profile readiness and rejects a previous sessions late profile response', async () => {
  const initial = deferred()
  const state = setup({ fetchCoupleProfile: () => initial.promise, coupleListAllMoments: async () => [] })
  const login = state.login('test-token')
  await turn()
  state.profileForm.value.name1 = 'Previous session input'
  state.logout()
  initial.resolve(profile)
  await login
  assert.equal(state.profileReady.value, false)
  assert.equal(state.profileLoading.value, false)
  assert.equal(state.profileForm.value.name1, '')
})

test('an old login completion cannot clear the loading state of a new session', async () => {
  const first = deferred(), second = deferred()
  let attempts = 0
  const state = setup({
    coupleCheckAuth: () => ++attempts === 1 ? first.promise : second.promise,
    fetchCoupleProfile: async () => profile,
    coupleListAllMoments: async () => [],
  })
  const firstLogin = state.login('first-token')
  await turn()
  assert.equal(state.authenticating.value, true)
  state.logout()
  assert.equal(state.authenticating.value, false)
  const secondLogin = state.login('second-token')
  await turn()
  assert.equal(state.authenticating.value, true)
  first.resolve('tangwz')
  await firstLogin
  assert.equal(state.authenticating.value, true)
  second.resolve('lixq')
  await secondLogin
  assert.equal(state.authenticating.value, false)
  assert.equal(state.author.value, 'lixq')
  assert.equal(state.loggedIn.value, true)
})

for (const kind of ['Date', 'Wish']) {
  test(`logout releases the previous ${kind.toLowerCase()} submission without letting its completion unlock a new one`, async () => {
    const first = deferred(), second = deferred()
    let writes = 0
    const state = setup({
      fetchCoupleProfile: async () => profile,
      coupleListAllMoments: async () => [],
      [`coupleCreate${kind}`]: () => ++writes === 1 ? first.promise : second.promise,
    })
    const fill = () => {
      if (kind === 'Date') state.dateForm.value = { title: 'Birthday', date: '2026-12-04', repeat: true }
      else state.wishForm.value = 'A wish'
    }
    const busy = state[`${kind.toLowerCase()}Adding`]
    await state.login('first-token')
    fill()
    const oldWrite = state[`add${kind}`]()
    assert.equal(busy.value, true)
    state.logout()
    assert.equal(busy.value, false)
    await state.login('second-token')
    fill()
    const newWrite = state[`add${kind}`]()
    assert.equal(writes, 2)
    first.resolve()
    await oldWrite
    assert.equal(busy.value, true)
    second.resolve()
    await newWrite
    assert.equal(busy.value, false)
  })
}

test('a late avatar conversion cannot replace the next sessions profile', async () => {
  const conversion = deferred()
  const state = setup({ fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [] }, {
    fileToSquircleDataUrl: () => conversion.promise,
  })
  await state.login('first-token')
  const input = { files: [{}], value: 'chosen.png' }
  const changing = state.onAvatarPick(1, { target: input })
  state.logout()
  await state.login('second-token')
  const expected = state.profileForm.value.avatar1
  conversion.resolve('data:image/png;base64,OLD')
  await changing
  assert.equal(state.profileForm.value.avatar1, expected)
  assert.equal(input.value, '')
})

test('logging out resets a pending wish toggle and its completion cannot unlock the next sessions toggle', async () => {
  const first = deferred(), second = deferred()
  const wish = { id: 1, author: 'tangwz', content: 'Shared wish', done: false, created_at: 1 }
  let writes = 0
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    fetchCoupleWishes: async () => [wish],
    coupleToggleWish: () => ++writes === 1 ? first.promise : second.promise,
  })
  await state.login('first-token')
  const previous = state.toggleWish(wish.id)
  state.logout()
  assert.equal(state.togglingWishes.value.size, 0)
  await state.login('second-token')
  const current = state.toggleWish(wish.id)
  assert.equal(writes, 2)
  first.resolve()
  await previous
  assert.equal(state.togglingWishes.value.has(wish.id), true)
  assert.equal(state.wishes.value[0].done, false)
  second.resolve()
  await current
  assert.equal(state.wishes.value[0].done, true)
  assert.equal(state.togglingWishes.value.size, 0)
})

test('an acknowledged profile avatar replaces the cached site mirror, not a newer unsaved selection', async () => {
  for (const author of ['tangwz', 'lixq']) {
    const previous = { tangwz_avatar: '/first.webp', lixq_avatar: '/second.webp', notice: '保留公告' }
    const settings = vue.ref({ ...previous })
    const acknowledgement = deferred()
    const state = setup({
      coupleCheckAuth: async () => author,
      fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
      adminSaveCoupleProfile: () => acknowledgement.promise,
    }, {}, settings)
    await state.login('test-token')
    const field = author === 'tangwz' ? 'avatar1' : 'avatar2'
    state.profileForm.value[field] = '/saved.webp'
    const saving = state.saveProfile()
    state.profileForm.value[field] = '/later.webp'
    assert.deepEqual(settings.value, previous)
    acknowledgement.resolve()
    await saving
    assert.deepEqual({ ...settings.value }, { ...previous, [`${author}_avatar`]: '/saved.webp' })
    assert.equal(state.profileForm.value[field], '/later.webp')
    assert.match(state.profileMessage.value, /已保存.*未保存/)
  }
})

test('profile write success is distinct from failure to refresh the public view', async () => {
  let writes = 0
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    adminSaveCoupleProfile: async () => { writes++ },
  }, {}, undefined, async () => false)
  await state.login('test-token')
  state.profileForm.value.name1 = 'Updated'
  await state.saveProfile()
  assert.equal(writes, 1)
  assert.match(state.profileMessage.value, /已保存.*刷新失败/)
  assert.equal(state.profileSaving.value, false)
})

test('a failed settings load does not replace the shared cache with an incomplete avatar mirror', async () => {
  const settings = vue.ref(null)
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    adminSaveCoupleProfile: async () => {},
  }, {}, settings, undefined, async () => false)
  await state.login('test-token')
  state.profileForm.value.avatar1 = '/saved.webp'
  await state.saveProfile()
  assert.equal(settings.value, null)
  assert.match(state.profileMessage.value, /已保存.*刷新失败/)
})

test('a successfully saved avatar becomes the baseline so reverting it is submitted', async () => {
  const saved = []
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    adminSaveCoupleProfile: async (_token, payload) => { saved.push(payload) },
  })
  await state.login('test-token')
  state.profileForm.value.avatar1 = '/new-avatar.webp'
  await state.saveProfile()
  state.profileForm.value.avatar1 = profile.avatar1
  await state.saveProfile()
  assert.equal(saved[0].avatar1, '/new-avatar.webp')
  assert.equal(saved[1].avatar1, profile.avatar1)
})

test('a previous sessions image conversion cannot upload with a new sessions token', async () => {
  const conversion = deferred()
  const uploaded = []
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    uploadImage: async token => { uploaded.push(token); return '/uploaded.webp' },
  }, { fileToPhotoBlob: () => conversion.promise })
  await state.login('first-token')
  const adding = state.addImages([{}])
  state.logout()
  await state.login('second-token')
  conversion.resolve({})
  await adding
  assert.deepEqual(uploaded, [])
  assert.equal(state.composerImages.value.length, 0)
})

test('a successful moment image retry clears the previous upload error', async () => {
  const file = new File(['test photo'], 'photo.jpg', { type: 'image/jpeg' })
  let attempts = 0
  const state = setup({
    ApiError: Error,
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    uploadImage: async () => {
      if (++attempts === 1) throw new Error('test upload unavailable')
      return 'https://images.test/photo.jpg'
    },
  }, {
    fileToPhotoBlob: async selected => selected,
    imageFilesFrom: files => [...(files ?? [])],
  })
  await state.login('test-token-xxx')

  await state.addImages([file])
  assert.equal(state.composerFeedback.value, 'test upload unavailable')
  assert.equal(state.composerImages.value.length, 0)

  await state.addImages([file])
  assert.equal(attempts, 2)
  assert.deepEqual([...state.composerImages.value], ['https://images.test/photo.jpg'])
  assert.equal(state.composerFeedback.value, '')
})

test('moment image feedback stays independent from publication validation and a valid photo can clear empty draft validation', async () => {
  const file = new File(['test photo'], 'photo.jpg', { type: 'image/jpeg' })
  const writes = []
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    coupleCreateMoment: async (_token, text, images) => { writes.push([text, [...images]]); return { id: 2 } },
    uploadImage: async (_token, image) => `https://images.test/${image.name}`,
  }, {
    fileToPhotoBlob: async selected => selected,
    imageFilesFrom: files => [...(files ?? [])],
  })
  await state.login('test-token-xxx')

  await state.post()
  assert.equal(state.composerError.value, '写点动态或添加照片后再发布')
  await state.addImages([file])
  assert.equal(state.composerError.value, '')
  assert.equal(state.composerFeedback.value, '')
  assert.deepEqual([...state.composerImages.value], ['https://images.test/photo.jpg'])
  await state.post()
  assert.deepEqual(writes, [['', ['https://images.test/photo.jpg']]])
  assert.deepEqual([...state.composerImages.value], [])

  const writeCount = writes.length
  state.composerContent.value = 'x'.repeat(501)
  await state.post()
  assert.equal(state.composerError.value, '动态文字不能超过 500 字符')
  await state.addImages([file])
  assert.equal(state.composerError.value, '动态文字不能超过 500 字符')
  assert.equal(state.composerFeedback.value, '动态文字不能超过 500 字符')
  assert.equal(writes.length, writeCount)
})

for (const kind of ['paste', 'drop']) {
  test(`a ${kind} during image upload cannot silently lose the new selection`, async () => {
    const pending = deferred()
    let attempts = 0
    const state = setup({
      fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
      coupleCreateMoment: async () => ({ id: 3 }),
      uploadImage: async (_token, blob) => {
        if (++attempts === 1) return pending.promise
        return `https://images.test/${blob.name}`
      },
    }, {
      fileToPhotoBlob: async file => file,
      imageFilesFrom: files => [...(files ?? [])],
    })
    await state.login('test-token-xxx')
    state.composerContent.value = 'x'.repeat(501)
    await state.post()
    const first = new File(['first'], 'first.jpg', { type: 'image/jpeg' })
    const second = new File(['second'], 'second.jpg', { type: 'image/jpeg' })
    const adding = state.addImages([first])
    await turn()
    const event = {
      prevented: false,
      preventDefault() { this.prevented = true },
      [kind === 'paste' ? 'clipboardData' : 'dataTransfer']: { files: [second] },
    }
    const composer = renderControl(state, node => node.type === 'section' && node.props.class.includes('composer '))
    if (kind === 'paste') composer.children.find(node => node.type === 'textarea').props.onPaste(event)
    else composer.props.onDrop(event)
    assert.equal(event.prevented, true)
    assert.equal(state.composerFeedback.value, '动态文字不能超过 500 字符；图片处理中，请完成后再添加')
    assert.equal(attempts, 1)

    pending.resolve('https://images.test/first.jpg')
    await adding
    assert.equal(attempts, 1)
    assert.deepEqual([...state.composerImages.value], ['https://images.test/first.jpg'])
    assert.equal(state.composerFeedback.value, '动态文字不能超过 500 字符；图片处理中，请完成后再添加')

    await state.post()
    assert.equal(state.composerFeedback.value, '动态文字不能超过 500 字符；图片处理中，请完成后再添加')
  })
}

test('a rejected image while publishing remains announced after successful publication', async () => {
  const published = deferred()
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    coupleCreateMoment: () => published.promise,
  }, { imageFilesFrom: files => [...(files ?? [])] })
  await state.login('test-token-xxx')
  state.composerContent.value = 'Published text'
  const pendingPost = state.post()
  let prevented = false
  state.onComposerPaste({
    preventDefault() { prevented = true },
    clipboardData: { files: [new File(['not added'], 'rejected.jpg', { type: 'image/jpeg' })] },
  })
  assert.equal(prevented, true)
  assert.equal(state.composerFeedback.value, '图片处理中，请完成后再添加')

  published.resolve({ id: 4 })
  await pendingPost
  assert.equal(state.composerContent.value, '')
  assert.equal(state.composerFeedback.value, '图片处理中，请完成后再添加')
})

test('profile avatar processing guards saving and leaving and only the latest request can unlock it', async () => {
  const first = deferred(), second = deferred(), next = deferred()
  const writes = []
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    adminSaveCoupleProfile: async (_token, payload) => writes.push({ ...payload }),
  }, { fileToSquircleDataUrl: file => file.promise })
  const { window, mount, leave, events } = state.lifecycle
  window.confirm = () => false
  await mount()
  await state.login('test-token-xxx')
  const button = () => renderControl(state, node => node.type === 'button' && node.props.onClick === state.saveProfile)
  const pick = file => state.onAvatarPick(1, { target: { files: [file] } })
  const previous = pick(first)
  const current = pick(second)
  first.resolve('/superseded.webp')
  await previous
  assert.equal(button().props.disabled, true)
  assert.equal(leave(), false)
  const event = { preventDefault() { this.prevented = true } }
  events.get('beforeunload')(event)
  assert.equal(event.prevented, true)
  state.logout()
  assert.equal(state.loggedIn.value, true)
  state.profileForm.value.quotes = 'New quote'
  await state.saveProfile()
  assert.equal(writes.length, 0)
  window.confirm = () => true
  state.logout()
  await state.login('test-token-yyy')
  assert.equal(button().props.disabled, false)
  const latest = pick(next)
  second.resolve('/previous-session.webp')
  await current
  assert.equal(button().props.disabled, true)
  next.reject(new Error('read failed'))
  await latest
  assert.match(state.profileMessage.value, /读取失败/)
  assert.equal(state.profileForm.value.avatar1, profile.avatar1)
  assert.equal(button().props.disabled, false)
})

test('a profile save acknowledgement does not erase an intervening image read failure', async () => {
  const acknowledgement = deferred()
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    adminSaveCoupleProfile: () => acknowledgement.promise,
  }, { fileToSquircleDataUrl: async () => { throw new Error('read failed') } })
  await state.login('test-token-xxx')
  state.profileForm.value.name1 = 'Submitted'
  const saving = state.saveProfile()
  await state.onAvatarPick(1, { target: { files: [{}] } })
  acknowledgement.resolve()
  await saving
  assert.match(state.profileMessage.value, /已保存.*读取失败/)
  assert.doesNotMatch(state.profileMessage.value, /未保存/)
})

test('a profile save acknowledgement does not claim an in-progress avatar was included', async () => {
  const acknowledgement = deferred(), avatar = deferred()
  const writes = []
  const state = setup({
    fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
    adminSaveCoupleProfile: async (_token, payload) => { writes.push({ ...payload }); await acknowledgement.promise },
  }, { fileToSquircleDataUrl: () => avatar.promise })
  await state.login('test-token-xxx')
  state.profileForm.value.name1 = 'New name'
  const save = state.saveProfile()
  const pick = state.onAvatarPick(1, { target: { files: [{}] } })
  acknowledgement.resolve()
  await save
  assert.match(state.profileMessage.value, /已保存.*未保存/)
  avatar.resolve('/later.webp')
  await pick
  await state.saveProfile()
  assert.deepEqual(writes, [{ name1: 'New name' }, { avatar1: '/later.webp' }])
  assert.doesNotMatch(state.profileMessage.value, /未保存/)
})

for (const outcome of ['success', 'failure']) {
  test(`an older avatar ${outcome} cannot override the latest selection in the same slot`, async () => {
    const first = deferred(), second = deferred(), partner = deferred()
    let conversions = 0
    const state = setup({ fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [] }, {
      fileToSquircleDataUrl: () => [first.promise, second.promise, partner.promise][conversions++],
    })
    await state.login('test-token')
    const input = { files: [{}], value: 'first.png' }
    const previous = state.onAvatarPick(1, { target: input })
    input.value = 'second.png'
    const current = state.onAvatarPick(1, { target: input })
    const otherSlot = state.onAvatarPick(2, { target: { files: [{}], value: 'partner.png' } })
    second.resolve('/second.webp')
    await current
    partner.resolve('/partner.webp')
    await otherSlot
    if (outcome === 'success') first.resolve('/first.webp')
    else first.reject(new Error('Old avatar failed'))
    await previous
    assert.equal(state.profileForm.value.avatar1, '/second.webp')
    assert.equal(state.profileForm.value.avatar2, '/partner.webp')
    assert.equal(state.profileMessage.value, '')
    assert.equal(input.value, '')
  })
}

for (const [kind, placeholder] of [['Date', '名称，如 Lixq 的生日'], ['Wish', '许一个愿']]) {
  test(`the rendered ${kind.toLowerCase()} input ignores both IME Enter variants and submits an ordinary Enter once`, async () => {
    let writes = 0
    const state = setup({
      fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
      [`coupleCreate${kind}`]: async () => { writes++ },
    })
    await state.login('test-token')
    state.dateForm.value = { title: '生日', date: '2026-12-04', repeat: true }
    state.wishForm.value = '一起出发'
    const input = renderControl(state, node => node.type === 'input' && node.props.placeholder === placeholder)
    assert.ok(input, `Missing input: ${placeholder}`)
    const enter = input.props.onKeydown ?? input.props.onKeyup
    assert.equal(typeof enter, 'function')
    await enter({ key: 'Enter', isComposing: true, keyCode: 13 })
    await turn()
    assert.equal(writes, 0)
    await enter({ key: 'Enter', isComposing: false, keyCode: 229 })
    await turn()
    assert.equal(writes, 0)
    await enter({ key: 'Enter', isComposing: false, keyCode: 13 })
    await turn()
    assert.equal(writes, 1)
    assert.equal(input.props.onKeyup, undefined)
  })
}

for (const [action, api, busy] of [
  ['removeDate', 'coupleDeleteDate', 'removingDates'],
  ['removeWish', 'coupleDeleteWish', 'removingWishes'],
  ['remove', 'coupleDeleteMoment', 'removingMoments'],
]) {
  test(`${action} suppresses a duplicate DELETE and permits retry after failure`, async () => {
    const pending = deferred()
    let writes = 0
    const state = setup({
      fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
      [api]: () => ++writes === 1 ? pending.promise : Promise.resolve(),
    })
    await state.login('test-token')
    const removing = state[action](1)
    await state[action](1)
    assert.equal(writes, 1)
    pending.reject(new Error('Temporary failure'))
    await removing
    assert.equal(state[busy].value.size, 0)
    assert.equal(state.message.value, 'Temporary failure')
    await state[action](1)
    assert.equal(writes, 2)
    assert.equal(state[busy].value.size, 0)
    assert.equal(state.message.value, '')
  })

  test(`${action} releases the old session without letting its completion unlock a new DELETE`, async () => {
    const first = deferred(), second = deferred()
    let writes = 0
    const state = setup({
      fetchCoupleProfile: async () => profile, coupleListAllMoments: async () => [],
      [api]: () => ++writes === 1 ? first.promise : second.promise,
    })
    await state.login('first-token')
    const previous = state[action](1)
    state.logout()
    assert.equal(state[busy].value.size, 0)
    await state.login('second-token')
    const current = state[action](1)
    assert.equal(writes, 2)
    first.resolve()
    await previous
    assert.equal(state[busy].value.has(1), true)
    second.resolve()
    await current
    assert.equal(state[busy].value.size, 0)
  })
}
