import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const source = readFileSync(new URL('../src/views/AdminView.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
const setup = compileScript(descriptor, { id: 'admin-state' })
const template = compileTemplate({
  source: descriptor.template.content, filename: 'AdminView.vue', id: 'admin-state',
  compilerOptions: { bindingMetadata: setup.bindings },
})
assert.deepEqual(template.errors, [])
const script = ts.transpileModule(`${setup.content}\n${template.code}`, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const noop = () => {}
const turn = () => new Promise(resolve => setImmediate(resolve))
const post = slug => ({ id: 1, slug, title: slug, content_md: 'Saved content', summary: '', tags: '', status: 'draft', author: 'tangwz', created_at: 1, updated_at: 1 })

class ApiError extends Error {
  constructor(status) { super(); this.status = status }
}

function deferred() {
  let resolve, reject
  const promise = new Promise((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

function fixture(api = {}, utils = {}, refreshCoupleProfile = async () => true, confirm = () => true) {
  const module = { exports: {} }
  const storage = new Map()
  const session = new Map([['tangwz:admin-token', 'stale-session']])
  const route = vue.reactive({ query: {} })
  const moderationPanel = { name: 'GuestbookModerationPanel' }
  const settings = vue.ref({ tangwz_avatar: '/old.webp', lixq_avatar: '', tangwz_city: '', lixq_city: '', notice: '', now_text: '' })
  const windowEvents = new Map()
  let unmount = noop, mount = noop, routeLeave = () => true, confirmations = 0
  const imports = {
    'vue-router': { useRoute: () => route, onBeforeRouteLeave: callback => { routeLeave = callback } },
    '@/lib/api': { ApiError, adminListPosts: async () => [], coupleCheckAuth: async token => token === 'second' ? 'lixq' : 'tangwz', ...api },
    '@/composables/useSiteSettings': {
      useSiteSettings: () => settings, useSiteSettingsReady: () => vue.ref(true),
      loadSiteSettings: async () => true, applySiteSettings: patch => { settings.value = { ...settings.value, ...patch } },
    },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null), refreshCoupleProfile },
    '@/config': { tangwzConfig: { avatar: '/old.webp', city: '北京' }, lixqConfig: { city: '北京' }, blogConfig: { notice: '公告', now: '此刻' } },
    '@/utils': {
      safeStorage: { get: key => storage.get(key) ?? null, set: (key, value) => { storage.set(key, value); return true }, remove: key => storage.delete(key) },
      fileToPhotoBlobWithDimensions: async () => ({ blob: {}, width: 1200, height: 600 }),
      fileToPhotoDataUrlWithDimensions: async () => ({ dataUrl: 'data:image/jpeg;base64,fixture', width: 1200, height: 600 }),
      ...utils,
    },
    '@/lib/markdown-image-size': { markdownImageSizeTitle: (width, height) => `tangwz-image-size:${width}x${height}` },
  }
  vm.runInNewContext(script, {
    module, exports: module.exports, console, Date, Error, setTimeout: callback => { queueMicrotask(callback); return 1 },
    window: {
      sessionStorage: { removeItem: key => session.delete(key) }, setTimeout: () => 1, clearTimeout: noop,
      confirm: message => { confirmations++; return confirm(message) },
      addEventListener: (name, handler) => windowEvents.set(name, handler),
      removeEventListener: name => windowEvents.delete(name),
    },
    require(id) {
      if (id === 'vue') return { ...vue, onMounted: callback => { mount = callback }, onUnmounted: callback => { unmount = callback },
        withDirectives: node => node, resolveComponent: name => name, defineAsyncComponent: () => moderationPanel }
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Missing dependency: ${id}`)
      return imports[id]
    },
  })
  const state = module.exports.default.setup({}, { expose: noop })
  state.loadSettingsForm()
  function renderControl(matches) {
    const visit = node => {
      if (matches(node)) return node
      if (Array.isArray(node?.children)) {
        for (const child of node.children) {
          const found = visit(child)
          if (found) return found
        }
      }
    }
    return visit(module.exports.render({}, [], {}, vue.proxyRefs(state)))
  }
  function panel() {
    const entry = renderControl(node => node?.type === moderationPanel)
    if (entry) return Object.fromEntries(Object.entries(entry.props).map(([key, value]) => [vue.camelize(key), value]))
  }
  return {
    state, storage, session, route, panel, settings, renderControl,
    mount: () => mount(), unmount: () => unmount(), leave: () => routeLeave(), windowEvents,
    confirmations: () => confirmations,
  }
}

for (const change of ['replacement', 'logout']) {
  test(`admin automatic login does not undo a shared ${change}`, async () => {
    const listing = deferred()
    const { state, storage, mount } = fixture({ adminListPosts: () => listing.promise })
    storage.set('tangwz:admin-token', 'test-token-old')
    mount()
    assert.equal(state.authenticating.value, true)
    if (change === 'logout') storage.delete('tangwz:admin-token')
    else storage.set('tangwz:admin-token', 'test-token-new')
    listing.resolve([])
    await turn()
    assert.equal(state.authenticating.value, false)
    assert.equal(state.loggedIn.value, false)
    assert.match(state.authError.value, /其他标签页/)
    assert.equal(storage.get('tangwz:admin-token'), change === 'logout' ? undefined : 'test-token-new')
  })
}

test('an older admin 401 clears only an unchanged saved login', async () => {
  for (const replaced of [false, true]) {
    const listing = deferred()
    const { state, storage } = fixture({ adminListPosts: () => listing.promise })
    storage.set('tangwz:admin-token', 'test-token-old')
    const pending = state.login('test-token-old')
    if (replaced) storage.set('tangwz:admin-token', 'test-token-new')
    listing.reject(new ApiError(401))
    await pending
    assert.equal(state.loggedIn.value, false)
    assert.equal(storage.get('tangwz:admin-token'), replaced ? 'test-token-new' : undefined)
  }
})

test('admin logout clears this session but never a newer shared login', async () => {
  for (const replaced of [false, true]) {
    const { state, storage } = fixture()
    await state.login('test-token-old')
    assert.equal(state.loggedIn.value, true)
    assert.equal(storage.get('tangwz:admin-token'), 'test-token-old')
    if (replaced) storage.set('tangwz:admin-token', 'test-token-new')
    state.logout()
    assert.equal(state.loggedIn.value, false)
    assert.equal(storage.get('tangwz:admin-token'), replaced ? 'test-token-new' : undefined)
  }
})

test('moderation requires the explicit admin query and a verified admin session, never a stored token', async () => {
  const writes = []
  const { state, route, session, panel, unmount } = fixture({
    adminListPosts: async token => {
      if (token === 'invalid') throw new ApiError(401)
      return []
    },
    coupleCheckAuth: async token => {
      if (token === 'unknown') throw new Error('offline')
      return ['tangwz', 'lixq'].includes(token) ? token : null
    },
    adminDeleteGuestbook: async (token, id) => writes.push([token, id]),
  })
  route.query.moderation = '1'
  assert.equal(panel(), undefined)
  for (const token of ['invalid', 'tangwz', 'lixq', 'unknown']) {
    await state.login(token)
    assert.equal(panel(), undefined, token)
    state.logout()
  }
  route.query.moderation = '0'
  await state.login('administrator')
  assert.equal(panel(), undefined)
  route.query.moderation = '1'
  const active = panel()
  assert.ok(active)
  assert.ok(!Object.values(active).includes('administrator'))
  await active.deleteMessage(12)
  route.query.moderation = '0'
  assert.equal(panel(), undefined)
  await assert.rejects(async () => active.deleteMessage(13))
  state.logout()
  assert.equal(session.has('tangwz:admin-token'), false)
  route.query.moderation = '1'
  assert.equal(panel(), undefined)
  await state.login('next-admin')
  await assert.rejects(async () => active.deleteMessage(14))
  const next = panel()
  unmount()
  await assert.rejects(async () => next.deleteMessage(15))
  assert.deepEqual(writes, [['administrator', 12]])
})

test('malformed successful couple identity responses cannot promote the caller to admin', async () => {
  const module = { exports: {} }
  const apiSource = readFileSync(new URL('../src/lib/api.ts', import.meta.url), 'utf8').replaceAll('import.meta.env.VITE_API_BASE', "''")
  const compiled = ts.transpileModule(apiSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  let response
  vm.runInNewContext(compiled, { module, exports: module.exports,
    require: () => ({ HttpError: ApiError, fetchJson: async () => response }) })
  for (response of [{}, { author: null }, { author: 'all' }, { author: 'unknown' }]) {
    await assert.rejects(module.exports.coupleCheckAuth('test'))
  }
  response = { author: 'lixq' }
  assert.equal(await module.exports.coupleCheckAuth('test'), 'lixq')
})

test('new draft cancels an article load immediately and its late completion cannot unlock the next article', async () => {
  const old = deferred(), current = deferred()
  const { state } = fixture({ adminGetPost: (_token, slug) => slug === 'old' ? old.promise : current.promise })
  await state.login('first')
  const previous = state.loadEditor('old')
  assert.equal(state.editorLoading.value, true)
  state.resetEditor()
  assert.equal(state.editorLoading.value, false)
  assert.equal(state.editingExisting.value, false)
  const next = state.loadEditor('current')
  old.resolve(post('old'))
  await previous
  assert.equal(state.editorLoading.value, true)
  assert.equal(state.editing.value.title, '')
  current.resolve(post('current'))
  await next
  assert.equal(state.editorLoading.value, false)
  assert.equal(state.editing.value.slug, 'current')
})

test('failed draft persistence keeps logout and route navigation from erasing the new article', async () => {
  const { state, leave } = fixture({}, {
    safeStorage: { get: () => null, set: () => false, remove: noop },
  })
  await state.login('first')
  state.editing.value = { title: 'Unsaved draft', content_md: 'Only copy', status: 'draft' }

  state.logout()
  assert.equal(state.loggedIn.value, true)
  assert.equal(state.editing.value.content_md, 'Only copy')
  assert.match(state.message.value, /无法暂存当前新稿/)

  assert.equal(leave(), false)
  assert.equal(state.loggedIn.value, true)
  assert.equal(state.editing.value.content_md, 'Only copy')
})

test('resetting an unsaved new article confirms before clearing it when draft storage fails', async () => {
  const { state, confirmations } = fixture({}, {
    safeStorage: { get: () => null, set: () => false, remove: noop },
  }, async () => true, () => false)
  await state.login('first')
  state.editing.value = { title: 'Unsaved new article', content_md: 'Only copy', status: 'draft' }
  state.resetEditor()
  assert.equal(confirmations(), 1)
  assert.equal(state.editing.value.content_md, 'Only copy')
  assert.match(state.message.value, /无法暂存当前新稿/)
})

test('unsaved changes to a saved article require confirmation before switching, resetting, logout, or leaving', async () => {
  const reads = []
  const { state, leave } = fixture({
    adminGetPost: async (_token, slug) => { reads.push(slug); return post(slug) },
  }, {}, async () => true, () => false)
  await state.login('first')
  await state.loadEditor('first')
  state.editing.value.content_md = 'Unsaved replacement'

  await state.loadEditor('second')
  assert.deepEqual(reads, ['first'])
  assert.equal(state.editing.value.content_md, 'Unsaved replacement')
  state.resetEditor()
  assert.equal(state.editing.value.slug, 'first')
  state.logout()
  assert.equal(state.loggedIn.value, true)
  assert.equal(leave(), false)
  assert.equal(state.editing.value.content_md, 'Unsaved replacement')
})

test('beforeunload warns when a saved article has unsaved edits', async () => {
  const { state, mount, windowEvents } = fixture({ adminGetPost: async () => post('first') })
  await state.login('first')
  await state.loadEditor('first')
  state.editing.value.title = 'Unsaved title'
  mount()
  const handler = windowEvents.get('beforeunload')
  assert.equal(typeof handler, 'function')
  let prevented = false
  const event = { preventDefault: () => { prevented = true }, returnValue: undefined }
  handler(event)
  assert.equal(prevented, true)
  assert.equal(event.returnValue, '')
  assert.equal(state.editing.value.title, 'Unsaved title')
})

test('loading an article blocks saving and image insertion into the previous draft', async () => {
  const loading = deferred()
  let writes = 0, images = 0
  const { state } = fixture({ adminGetPost: () => loading.promise, adminSavePost: async () => { writes++; return { slug: 'new' } } }, {
    fileToPhotoBlobWithDimensions: async () => {
      images++
      return { blob: new Blob(['image']), width: 1200, height: 600 }
    },
  })
  await state.login('first')
  state.editing.value = post('previous')
  const pending = state.loadEditor('next')
  await state.save('published')
  await state.insertImages([{}])
  assert.equal(writes, 0)
  assert.equal(images, 0)
  loading.resolve(post('next'))
  await pending
})

test('settings protect pending avatar selections until the latest file in each slot is ready', async () => {
  const old = deferred(), latest = deferred(), partner = deferred()
  const writes = []
  const { state, renderControl, mount, leave, windowEvents } = fixture({
    coupleCheckAuth: async () => null,
    saveSiteSettings: async (_token, payload) => writes.push({ ...payload }),
  }, { fileToSquircleDataUrl: file => file.promise }, undefined, () => false)
  mount()
  await state.login('test-token-xxx')
  const button = () => renderControl(node => node?.type === 'button' && node.props.onClick === state.saveSettings)
  const pick = (slot, file) => state.onAvatarPick(slot, { target: { files: [file] } })
  const previous = pick('tangwz', old)
  const current = pick('tangwz', latest)
  old.resolve('/old-selection.webp')
  await previous
  assert.equal(button().props.disabled, true)
  assert.equal(leave(), false)
  state.logout()
  assert.equal(state.loggedIn.value, true)
  const event = { preventDefault() { this.prevented = true } }
  windowEvents.get('beforeunload')(event)
  assert.equal(event.prevented, true)
  state.settingsForm.value.notice = 'New notice'
  await state.saveSettings()
  assert.equal(writes.length, 0)
  const other = pick('lixq', partner)
  latest.resolve('/latest.webp')
  await current
  assert.equal(button().props.disabled, true)
  await state.saveSettings()
  assert.equal(writes.length, 0)
  partner.resolve('/partner.webp')
  await other
  assert.equal(button().props.disabled, false)
  await state.saveSettings()
  assert.deepEqual(writes, [{ notice: 'New notice', tangwz_avatar: '/latest.webp', lixq_avatar: '/partner.webp' }])
  assert.equal(leave(), true)
})

test('a system save acknowledgement does not erase an intervening image read failure', async () => {
  const acknowledgement = deferred()
  const { state } = fixture({ saveSiteSettings: () => acknowledgement.promise }, {
    fileToSquircleDataUrl: async () => { throw new Error('read failed') },
  })
  await state.login('test-token-xxx')
  state.settingsForm.value.notice = 'Submitted'
  const saving = state.saveSettings()
  await state.onAvatarPick('tangwz', { target: { files: [{}] } })
  acknowledgement.resolve()
  await saving
  assert.match(state.settingsMessage.value, /已保存.*读取失败/)
  assert.doesNotMatch(state.settingsMessage.value, /未保存/)
})

test('only the most recent avatar selection for each slot can update the form', async () => {
  const old = deferred(), current = deferred()
  const { state } = fixture({}, { fileToSquircleDataUrl: file => file.name === 'old' ? old.promise : current.promise })
  await state.login('first')
  const first = state.onAvatarPick('tangwz', { target: { files: [{ name: 'old' }], value: 'old' } })
  const second = state.onAvatarPick('tangwz', { target: { files: [{ name: 'current' }], value: 'current' } })
  current.resolve('data:image/png;base64,current')
  await second
  old.resolve('data:image/png;base64,old')
  await first
  assert.equal(state.settingsForm.value.tangwz_avatar, 'data:image/png;base64,current')
})

test('an avatar selected before logout cannot alter the next account or its messages', async () => {
  const avatar = deferred()
  const { state } = fixture({}, { fileToSquircleDataUrl: () => avatar.promise })
  await state.login('first')
  const input = { files: [{}], value: 'chosen' }
  const pending = state.onAvatarPick('tangwz', { target: input })
  state.logout()
  await state.login('second')
  assert.equal(state.hasUnsavedSettings(), false)
  avatar.resolve('data:image/png;base64,previous-account')
  await pending
  assert.equal(state.settingsForm.value.tangwz_avatar, '/old.webp')
  assert.equal(input.value, '')
})

test('saving a notice cannot turn automatic weather into a fixed city or overwrite other untouched settings', async () => {
  const writes = []
  const { state, settings } = fixture({
    coupleCheckAuth: async () => null,
    saveSiteSettings: async (_token, payload) => writes.push({ ...payload }),
  })
  await state.login('administrator')
  assert.equal(state.settingsForm.value.tangwz_city, '')
  state.settingsForm.value.notice = '  仅更新公告  '
  await state.saveSettings()
  await vue.nextTick()
  assert.deepEqual(writes, [{ notice: '仅更新公告' }])
  assert.equal(settings.value.tangwz_city, '')
  assert.equal(settings.value.lixq_city, '')
  assert.equal(settings.value.now_text, '')
  assert.equal(settings.value.notice, '仅更新公告')
  await state.saveSettings()
  assert.equal(writes.length, 1)
  state.settingsForm.value.tangwz_city = '杭州'
  await state.saveSettings()
  await vue.nextTick()
  state.settingsForm.value.tangwz_city = ''
  await state.saveSettings()
  assert.deepEqual(writes.slice(1), [{ tangwz_city: '杭州' }, { tangwz_city: '' }])
  assert.equal(settings.value.notice, '仅更新公告')
})

test('saving an avatar retains the local update and reports a stale couple profile separately', async () => {
  const { state, settings } = fixture({ saveSiteSettings: async () => {} }, {}, async () => false)
  await state.login('first')
  state.settingsForm.value.tangwz_avatar = '/updated.webp'
  await state.saveSettings()
  assert.equal(settings.value.tangwz_avatar, '/updated.webp')
  assert.match(state.settingsMessage.value, /已保存.*刷新失败/)
  assert.equal(state.settingsSaving.value, false)
})

test('a late profile refresh cannot change a new session’s settings baseline or message', async () => {
  const refresh = deferred()
  const writes = []
  const { state } = fixture({ saveSiteSettings: async (_token, payload) => writes.push({ ...payload }) }, {}, () => refresh.promise)
  await state.login('first')
  state.settingsForm.value.tangwz_avatar = '/updated.webp'
  state.settingsForm.value.notice = '上一个账户的公告'
  const saving = state.saveSettings()
  await turn()
  state.logout()
  await state.login('second')
  state.settingsForm.value.notice = '新公告'
  await state.saveSettings()
  const message = state.settingsMessage.value
  refresh.resolve(false)
  await saving
  assert.equal(state.settingsMessage.value, message)
  await state.saveSettings()
  assert.equal(writes.length, 2)
})

test('late settings saves after leaving the admin page cannot replace newer shared settings', async () => {
  const acknowledgement = deferred()
  const { state, settings, unmount } = fixture({ saveSiteSettings: () => acknowledgement.promise })
  await state.login('first')
  state.settingsForm.value.notice = 'Old save'
  const pending = state.saveSettings()
  unmount()
  settings.value = { ...settings.value, notice: 'New page save' }
  acknowledgement.resolve()
  await pending
  assert.equal(settings.value.notice, 'New page save')
})

test('duplicate delete clicks send one write and a departed account cannot replace the new account list', async () => {
  const deletion = deferred()
  let writes = 0
  const { state, confirmations } = fixture({
    adminDeletePost: () => { writes++; return deletion.promise },
    adminListPosts: async token => [post(token)],
  })
  await state.login('first')
  const pending = state.remove('first')
  const duplicate = state.remove('first')
  try {
    await turn()
    assert.equal(writes, 1)
    assert.equal(confirmations(), 1)
    state.logout()
    await state.login('second')
    state.editing.value = post('first')
  } finally {
    deletion.resolve()
    await Promise.all([pending, duplicate])
  }
  assert.deepEqual(Array.from(state.posts.value, value => value.slug), ['second'])
  assert.equal(state.editing.value.slug, 'first')
})

test('image conversion abandoned by logout never uploads with the next account token', async () => {
  const conversion = deferred()
  const uploads = []
  const { state } = fixture({ uploadImage: async token => { uploads.push(token); return '/photo.webp' } }, {
    fileToPhotoBlobWithDimensions: () => conversion.promise,
  })
  await state.login('first')
  const pending = state.insertImages([{}])
  state.logout()
  await state.login('second')
  conversion.resolve({ blob: new Blob(['image']), width: 1200, height: 600 })
  await pending
  assert.deepEqual(uploads, [])
  assert.equal(state.editing.value.content_md, '')
})

test('fallback Markdown dimensions come from the fallback encoder', async () => {
  const uploads = []
  const { state } = fixture({
    uploadImage: async (token) => { uploads.push(token); throw new ApiError(503) },
  }, {
    fileToPhotoBlobWithDimensions: async () => ({ blob: { size: 12 }, width: 2048, height: 2 }),
    fileToPhotoDataUrlWithDimensions: async () => ({
      dataUrl: 'data:image/jpeg;base64,fallback', width: 720, height: 1,
    }),
  })
  await state.login('synthetic-token')
  await state.insertImages([{}])
  assert.deepEqual(uploads, ['synthetic-token'])
  assert.match(state.editing.value.content_md, /tangwz-image-size:720x1/)
  assert.doesNotMatch(state.editing.value.content_md, /tangwz-image-size:2048x2/)
})

test('successful image uploads keep the dimensions of the uploaded Blob', async () => {
  const uploads = []
  const { state } = fixture({
    uploadImage: async (token, blob) => {
      uploads.push({ token, size: blob.size })
      return '/fixture/photo.jpg'
    },
  }, {
    fileToPhotoBlobWithDimensions: async () => ({ blob: { size: 24 }, width: 1200, height: 600 }),
    fileToPhotoDataUrlWithDimensions: async () => {
      throw new Error('the R2 path must not use the fallback encoder')
    },
  })
  await state.login('synthetic-token')
  await state.insertImages([{}])
  assert.deepEqual(uploads, [{ token: 'synthetic-token', size: 24 }])
  assert.match(state.editing.value.content_md, /\/fixture\/photo\.jpg/)
  assert.match(state.editing.value.content_md, /tangwz-image-size:1200x600/)
})

test('an old editor completion after logout leaves the next account editor loading', async () => {
  const old = deferred(), current = deferred()
  const { state } = fixture({ adminGetPost: token => token === 'first' ? old.promise : current.promise })
  await state.login('first')
  const previous = state.loadEditor('old')
  state.logout()
  assert.equal(state.editorLoading.value, false)
  await state.login('second')
  const next = state.loadEditor('current')
  old.resolve(post('old'))
  await previous
  assert.equal(state.editorLoading.value, true)
  current.resolve(post('current'))
  await next
  assert.equal(state.editing.value.slug, 'current')
})

test('failed identity probes cannot read, replace or erase administrator and legacy local drafts', async () => {
  let probes = 0, settingsWrites = 0
  const { state, storage } = fixture({
    coupleCheckAuth: async () => { probes++; throw new Error('temporary identity failure') },
    adminSavePost: async () => ({ slug: 'unknown-identity-post' }),
    saveSiteSettings: async () => { settingsWrites++ },
  })
  const privateDraft = JSON.stringify({ title: 'Private administrator draft', content_md: 'Private text' })
  storage.set('tangwz:post-draft:all', privateDraft)
  storage.set('tangwz:post-draft', privateDraft)
  await state.login('partner-token')
  assert.equal(probes, 2)
  assert.equal(state.loggedIn.value, true)
  assert.equal(state.editing.value.title, '')
  state.editing.value = { title: 'Unconfirmed author draft', content_md: 'New input', status: 'draft' }
  state.persistDraft()
  assert.equal(storage.get('tangwz:post-draft:all'), privateDraft)
  state.resetEditor()
  assert.equal(storage.get('tangwz:post-draft:all'), privateDraft)
  state.editing.value = { title: 'Server save', content_md: 'New input', status: 'draft' }
  await state.save('draft')
  await state.saveSettings()
  assert.equal(settingsWrites, 0)
  assert.equal(storage.get('tangwz:post-draft:all'), privateDraft)
  assert.equal(storage.get('tangwz:post-draft'), privateDraft)
})

test('an unavailable draft store cannot silently replace a new article with a server post', async () => {
  const reads = []
  let writable = false
  const { state } = fixture({ adminGetPost: async (_token, slug) => { reads.push(slug); return post(slug) } }, {
    safeStorage: { get: () => null, set: () => writable, remove: noop },
  })
  await state.login('first')
  state.editing.value = post('local-only')
  await state.loadEditor('other')
  assert.equal(state.editing.value.slug, 'local-only')
  assert.equal(state.editorLoading.value, false)
  assert.match(state.message.value, /无法暂存/)
  assert.deepEqual(reads, [])
  writable = true
  await state.loadEditor('other')
  assert.deepEqual(reads, ['other'])
  assert.equal(state.editing.value.slug, 'other')
})

test('a new draft containing only a summary, tags or slug survives a round trip to a server post', async () => {
  const { state } = fixture({ adminGetPost: async () => post('other') })
  await state.login('first')
  for (const field of ['summary', 'tags', 'slug']) {
    state.editing.value = { title: '', content_md: '', [field]: 'unfinished' }
    await state.loadEditor('other')
    assert.equal(state.editing.value.slug, 'other')
    state.resetEditor()
    assert.equal(state.editing.value[field], 'unfinished')
    assert.equal(state.editingExisting.value, false)
  }
})

test('a confirmed administrator still restores its own legacy local draft', async () => {
  const { state, storage } = fixture({ coupleCheckAuth: async () => null })
  storage.set('tangwz:post-draft', JSON.stringify({ title: 'Administrator draft', content_md: 'Retained content' }))
  await state.login('administrator-token')
  assert.equal(state.myAuthor.value, 'all')
  assert.equal(state.editing.value.title, 'Administrator draft')
  assert.ok(storage.get('tangwz:post-draft:all'))
})

test('late settings acknowledgement preserves newer edits and the next save includes an avatar reverted during the request', async () => {
  const acknowledgement = deferred()
  const writes = []
  const { state } = fixture({ saveSiteSettings: async (_token, payload) => {
    writes.push({ ...payload })
    if (writes.length === 1) await acknowledgement.promise
  } })
  await state.login('first')
  state.settingsForm.value.tangwz_avatar = '/new.webp'
  state.settingsForm.value.notice = 'Submitted notice'
  const pending = state.saveSettings()
  state.settingsForm.value.tangwz_avatar = '/old.webp'
  state.settingsForm.value.notice = 'Newer unsaved notice'
  acknowledgement.resolve()
  await pending
  await vue.nextTick()
  assert.equal(state.settingsForm.value.notice, 'Newer unsaved notice')
  assert.equal(state.settingsForm.value.tangwz_avatar, '/old.webp')
  assert.match(state.settingsMessage.value, /已保存.*未保存/)
  await state.saveSettings()
  assert.doesNotMatch(state.settingsMessage.value, /未保存/)
  assert.equal(writes[1].tangwz_avatar, '/old.webp')
  assert.equal(writes[1].notice, 'Newer unsaved notice')
  state.settingsForm.value.notice = 'Another change'
  assert.match(state.settingsMessage.value, /未保存/)
  state.settingsForm.value.notice = 'Newer unsaved notice'
  assert.doesNotMatch(state.settingsMessage.value, /未保存/)
})

test('a read-only draft restore cannot overwrite another editor’s newer revision', async () => {
  const key = 'tangwz:post-draft:tangwz'
  const { state, storage } = fixture({ adminSavePost: async () => ({ slug: 'published', updated_at: 2 }) })
  await state.login('test-token-xxx')
  state.editing.value.title = 'First draft'
  state.editing.value.content_md = 'Written in the first tab'
  assert.equal(state.persistDraft(), true)
  const original = storage.get(key)
  const reader = fixture({}, { safeStorage: {
    get: name => storage.get(name) ?? null,
    set: (name, value) => { storage.set(name, value); return true },
    remove: name => storage.delete(name),
  } })
  await reader.state.login('test-token-xxx')
  assert.equal(reader.state.editing.value.title, 'First draft')
  assert.equal(reader.state.persistDraft(), true)
  assert.equal(storage.get(key), original)

  state.editing.value.title = 'Next revision'
  assert.equal(state.persistDraft(), true)
  const newer = storage.get(key)
  assert.equal(reader.leave(), true)
  reader.unmount()
  assert.equal(storage.get(key), newer)
  assert.equal(JSON.parse(newer).title, 'Next revision')
  await state.save('published')
  assert.equal(state.savedSlug.value, 'published')
  assert.equal(storage.has(key), false)
})

test('a read-only draft restore can log out after another tab publishes and clears it', async () => {
  const key = 'tangwz:post-draft:tangwz'
  const acknowledgement = deferred()
  const { state, storage } = fixture({ adminSavePost: () => acknowledgement.promise })
  await state.login('test-token-xxx')
  state.editing.value = post('shared')
  assert.equal(state.persistDraft(), true)
  const reader = fixture({}, { safeStorage: {
    get: name => storage.get(name) ?? null,
    set: (name, value) => { storage.set(name, value); return true },
    remove: name => storage.delete(name),
  } })
  await reader.state.login('test-token-xxx')
  assert.equal(reader.state.editing.value.title, 'shared')
  const pending = state.save('published')
  assert.equal(storage.has(key), true)
  acknowledgement.resolve({ slug: 'shared', updated_at: 2 })
  await pending
  assert.equal(storage.has(key), false)

  assert.equal(reader.leave(), true)
  reader.state.logout()
  assert.equal(reader.state.loggedIn.value, false)
  reader.unmount()
  assert.equal(storage.has(key), false)
})

test('an editor with its own backed-up changes cannot leave after another tab clears the backup', async () => {
  const key = 'tangwz:post-draft:tangwz'
  const { state, storage, leave } = fixture()
  storage.set(key, JSON.stringify(post('original')))
  await state.login('test-token-xxx')
  state.editing.value.title = 'Locally edited'
  assert.equal(state.persistDraft(), true)
  assert.equal(JSON.parse(storage.get(key)).title, 'Locally edited')
  storage.delete(key)

  assert.equal(leave(), false)
  assert.match(state.message.value, /其他标签页/)
  state.logout()
  assert.equal(state.loggedIn.value, true)
  assert.equal(state.editing.value.title, 'Locally edited')
  assert.equal(storage.has(key), false)
})

test('an old empty editor cannot erase another tab’s draft or block loading a server post', async () => {
  const key = 'tangwz:post-draft:tangwz'
  const newerRaw = JSON.stringify(post('new-tab'))
  for (const action of ['logout', 'unmount', 'load']) {
    const { state, storage, unmount } = fixture({ adminGetPost: async () => post('server') })
    await state.login('first')
    storage.set(key, newerRaw)
    if (action === 'logout') state.logout()
    if (action === 'unmount') unmount()
    if (action === 'load') {
      await state.loadEditor('server')
      assert.equal(state.editing.value.slug, 'server')
    }
    assert.equal(storage.get(key), newerRaw)
  }
})

test('a restored draft cannot overwrite a newer or deleted version from another tab', async () => {
  const key = 'tangwz:post-draft:tangwz'
  for (const newerRaw of [JSON.stringify(post('new-tab')), undefined]) {
    const { state, storage } = fixture({ adminGetPost: async () => post('server') })
    storage.set(key, JSON.stringify(post('old-tab')))
    await state.login('first')
    state.editing.value.title = 'Unsaved local edit'
    if (newerRaw) storage.set(key, newerRaw)
    else storage.delete(key)
    await state.loadEditor('server')
    assert.equal(state.editing.value.title, 'Unsaved local edit')
    assert.match(state.message.value, /其他标签页/)
    assert.equal(storage.get(key), newerRaw)
    state.resetEditor()
    assert.equal(storage.get(key), newerRaw)
    assert.equal(state.editing.value.title, newerRaw ? 'new-tab' : '')
  }
})

test('a successful server save clears only the local draft it still owns', async () => {
  const key = 'tangwz:post-draft:tangwz'
  for (const newerRaw of [JSON.stringify(post('new-tab')), undefined]) {
    const acknowledgement = deferred()
    const { state, storage } = fixture({ adminSavePost: () => acknowledgement.promise })
    await state.login('first')
    state.editing.value = post('old-tab')
    assert.ok(state.persistDraft())
    assert.ok(storage.has(key))
    const saving = state.save('draft')
    if (newerRaw) storage.set(key, newerRaw)
    acknowledgement.resolve({ slug: 'saved' })
    await saving
    assert.equal(state.savedSlug.value, 'saved')
    assert.equal(storage.get(key), newerRaw)
    if (newerRaw) assert.match(state.message.value, /其他标签页.*保留/)
  }
})

test('settings reverted while saving are not refilled with the submitted values', async () => {
  const acknowledgement = deferred()
  const { state } = fixture({ saveSiteSettings: async () => acknowledgement.promise })
  await state.login('first')
  const baseline = { ...state.settingsForm.value }
  state.settingsForm.value.tangwz_avatar = '/submitted.webp'
  const pending = state.saveSettings()
  state.settingsForm.value.tangwz_avatar = baseline.tangwz_avatar
  acknowledgement.resolve()
  await pending
  await vue.nextTick()
  assert.equal(state.settingsForm.value.tangwz_avatar, baseline.tangwz_avatar)
})

test('Ctrl+S ignores IME composition and legacy keyCode 229', async () => {
  let writes = 0
  const { state } = fixture({ adminSavePost: async () => { writes++; return { slug: 'generated' } } })
  await state.login('first')
  state.editing.value = { title: 'Title', content_md: 'Body', status: 'draft' }
  for (const event of [{ isComposing: true }, { keyCode: 229 }]) {
    state.onKeyDown({ ctrlKey: true, key: 's', preventDefault: assert.fail, ...event })
    await turn()
  }
  assert.equal(writes, 0)
  state.onKeyDown({ metaKey: true, key: 's', preventDefault: noop })
  await turn()
  assert.equal(writes, 1)
})

test('only the loaded or successfully saved slug is an update target', async () => {
  const writes = []
  const { state, storage } = fixture({
    adminGetPost: async () => ({ ...post('existing'), status: 'published' }),
    adminSavePost: async (_token, input) => {
      writes.push({ ...input })
      if (input.slug === 'taken') throw new Error('Already taken')
      return { slug: input.slug || 'generated', id: input.expected_post_id ?? 2, updated_at: 2 }
    },
  })
  await state.login('first')
  state.editing.value = post('taken')
  state.persistDraft()
  await state.save('draft')
  assert.equal(writes[0].intent, 'create')
  assert.equal(state.editingExisting.value, false)
  assert.equal(state.editing.value.slug, 'taken')
  assert.ok(storage.has('tangwz:post-draft:tangwz'))
  state.editing.value.slug = ''
  await state.save('draft')
  await state.save('published')
  await state.loadEditor('existing')
  await state.save('published')
  state.editing.value.slug = 'taken'
  state.onKeyDown({ ctrlKey: true, key: 's', preventDefault: noop })
  await turn()
  assert.deepEqual(writes.slice(1).map(input => [input.slug, input.intent, input.status]), [
    ['', 'create', 'draft'], ['generated', 'update', 'published'], ['existing', 'update', 'published'], ['taken', 'create', 'draft'],
  ])
  assert.deepEqual(writes.slice(1).map(input => input.expected_updated_at), [undefined, 2, 1, undefined])
  assert.deepEqual(writes.slice(1).map(input => input.expected_post_id), [undefined, 2, 1, undefined])
})

test('a stale article save keeps the local edit and reports the server conflict', async () => {
  const { state } = fixture({
    adminGetPost: async () => post('shared'),
    adminSavePost: async () => { const error = new ApiError(409); error.message = '文章已有新的修改，请重新打开文章后再保存'; throw error },
  })
  await state.login('first')
  await state.loadEditor('shared')
  state.editing.value.content_md = 'Local edit that must remain'
  await state.save('published')
  assert.equal(state.editing.value.content_md, 'Local edit that must remain')
  assert.match(state.message.value, /已有新的修改/)
})

test('article deletion sends the loaded revision and identity even if the list has a replacement', async () => {
  let expected
  const { state } = fixture({
    adminGetPost: async () => post('stale-delete'),
    adminListPosts: async () => [{ ...post('stale-delete'), id: 2 }],
    adminDeletePost: async (_token, _slug, revision) => {
      expected = revision
      const error = new ApiError(409)
      error.message = '文章已有新的修改，请保留当前内容并重新打开文章后再删除'
      throw error
    },
  })
  await state.login('first')
  await state.loadEditor('stale-delete')
  state.editing.value.content_md = 'Keep this edit'
  await state.remove('stale-delete')
  assert.equal(expected?.id, 1)
  assert.equal(expected?.updated_at, 1)
  assert.equal(state.editing.value.content_md, 'Keep this edit')
  assert.match(state.message.value, /已有新的修改/)
})

test('unsaved settings block route leave, logout and browser unload', async () => {
  const { state, mount, leave, windowEvents, confirmations } = fixture({}, {}, async () => true, () => false)
  await state.login('first')
  mount()
  state.settingsForm.value.notice = '未保存公告'
  assert.equal(leave(), false)
  state.logout()
  assert.equal(state.loggedIn.value, true)
  const event = { preventDefault() { this.prevented = true }, returnValue: undefined }
  windowEvents.get('beforeunload')(event)
  assert.equal(event.prevented, true)
  assert.equal(confirmations(), 2)
})

test('settings route leave prompts while a save is still in flight', async () => {
  const acknowledgement = deferred()
  const { state, mount, leave } = fixture({ saveSiteSettings: () => acknowledgement.promise }, {}, async () => true, () => false)
  await state.login('first')
  mount()
  state.settingsForm.value.notice = 'Pending notice'
  const saving = state.saveSettings()
  await turn()
  assert.equal(leave(), false)
  acknowledgement.resolve()
  await saving
  assert.equal(leave(), true)
})

test('deleting a server post does not discard a new draft with the same typed slug', async () => {
  const draft = { ...post('existing'), title: 'Local draft', content_md: 'Unsaved text' }
  let deleted = false
  const { state, storage } = fixture({
    adminListPosts: async () => deleted ? [] : [post('existing')],
    adminDeletePost: async (_token, _slug, revision) => {
      assert.equal(revision.id, 1)
      assert.equal(revision.updated_at, 1)
      deleted = true
    },
  })
  const key = 'tangwz:post-draft:tangwz'
  storage.set(key, JSON.stringify(draft))
  await state.login('first')
  await state.remove('existing')
  assert.equal(deleted, true)
  assert.equal(state.posts.value.length, 0)
  assert.equal(state.editing.value.title, draft.title)
  assert.equal(JSON.parse(storage.get(key)).content_md, draft.content_md)
})

test('deleting the currently edited article asks once before discarding local changes', async () => {
  let deleted = false
  const { state, confirmations } = fixture({
    adminGetPost: async () => post('current'),
    adminDeletePost: async () => { deleted = true },
  }, {}, async () => true, () => false)
  await state.login('first')
  await state.loadEditor('current')
  state.editing.value.content_md = 'Unsaved current article'
  await state.remove('current')
  assert.equal(deleted, false)
  assert.equal(confirmations(), 1)
  assert.equal(state.editing.value.content_md, 'Unsaved current article')
  assert.equal(state.editingExisting.value, true)
})

test('successful deletion restores the local new draft even if refreshing the server list fails', async () => {
  let reads = 0
  const { state, storage } = fixture({
    adminListPosts: async () => { if (++reads > 1) throw new Error('unavailable'); return [post('existing')] },
    adminGetPost: async () => post('existing'), adminDeletePost: async () => {},
  })
  storage.set('tangwz:post-draft:tangwz', JSON.stringify({ title: 'Local new draft', content_md: 'Unsaved content' }))
  await state.login('first')
  await state.loadEditor('existing')
  await state.remove('existing')
  assert.equal(state.editing.value.title, 'Local new draft')
  assert.equal(state.editingExisting.value, false)
  assert.equal(state.posts.value.length, 0)
  assert.match(state.message.value, /已删除/)
  assert.equal(state.deleting.value, false)
})
