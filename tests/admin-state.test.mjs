import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const source = readFileSync(new URL('../src/views/AdminView.vue', import.meta.url), 'utf8')
const script = ts.transpileModule(compileScript(parse(source).descriptor, { id: 'admin-state' }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const noop = () => {}
const turn = () => new Promise(resolve => setImmediate(resolve))
const post = slug => ({ slug, title: slug, content_md: 'Saved content', summary: '', tags: '', status: 'draft', author: 'tangwz' })

class ApiError extends Error {
  constructor(status) { super(); this.status = status }
}

function deferred() {
  let resolve, reject
  const promise = new Promise((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

function fixture(api = {}, utils = {}) {
  const module = { exports: {} }
  const storage = new Map()
  const settings = vue.ref({ tangwz_avatar: '/old.webp', lixq_avatar: '', tangwz_city: '', lixq_city: '', notice: '', now_text: '' })
  let unmount = noop, confirmations = 0
  const imports = {
    '@/lib/api': { ApiError, adminListPosts: async () => [], coupleCheckAuth: async token => token === 'second' ? 'lixq' : 'tangwz', ...api },
    '@/composables/useSiteSettings': {
      useSiteSettings: () => settings, useSiteSettingsReady: () => vue.ref(true),
      loadSiteSettings: async () => {}, applySiteSettings: value => { settings.value = value },
    },
    '@/composables/useCoupleProfile': { useCoupleProfile: () => vue.ref(null), refreshCoupleProfile: async () => {} },
    '@/config': { tangwzConfig: { avatar: '/old.webp', city: '' }, lixqConfig: { city: '' }, blogConfig: { notice: '', now: '' } },
    '@/utils': {
      safeStorage: { get: key => storage.get(key) ?? null, set: (key, value) => { storage.set(key, value); return true }, remove: key => storage.delete(key) },
      fileToPhotoBlobWithDimensions: async () => ({ blob: {}, width: 1200, height: 600 }),
      fileToPhotoDataUrlWithDimensions: async () => ({ dataUrl: 'data:image/jpeg;base64,fixture', width: 1200, height: 600 }),
      ...utils,
    },
    '@/lib/markdown-image-size': { markdownImageSizeTitle: (width, height) => `tangwz-image-size:${width}x${height}` },
  }
  const lazyComponents = []
  vm.runInNewContext(script, {
    module, exports: module.exports, console, Date, setTimeout: callback => { queueMicrotask(callback); return 1 },
    window: { setTimeout: () => 1, clearTimeout: noop, confirm: () => { confirmations++; return true }, removeEventListener: noop },
    require(id) {
      if (id === 'vue') return {
        ...vue,
        defineAsyncComponent: options => { lazyComponents.push(options); return options },
        onMounted: noop,
        onUnmounted: callback => { unmount = callback },
      }
      if (id.endsWith('.vue')) return {}
      assert.ok(Object.hasOwn(imports, id), `Missing dependency: ${id}`)
      return imports[id]
    },
  })
  const state = module.exports.default.setup({}, { expose: noop })
  state.loadSettingsForm()
  return { state, storage, settings, unmount: () => unmount(), confirmations: () => confirmations, lazyComponents }
}

test('authenticated management tools are collapsed by default and login gates them closed on logout', async () => {
  const { state, lazyComponents } = fixture()
  assert.equal(state.loggedIn.value, false)
  assert.equal(state.adminToolsOpen.value, false)
  assert.equal(lazyComponents.length, 1)
  const loaderText = lazyComponents[0].loader.toString()
  assert.match(loaderText, /AdminHubTools\.vue/)
  assert.match(source, /<AdminHubTools v-if="loggedIn && adminToolsOpen" :token="token" :can-delete-guestbook="myAuthor === 'all' && !authenticating"/)
  const adminToolsSource = readFileSync(new URL('../src/components/AdminHubTools.vue', import.meta.url), 'utf8')
  assert.match(adminToolsSource, /<AdminVisitorTools v-if="props\.token && visitorToolsMounted" :key="visitorToolsGeneration" :token="props\.token" :can-delete-guestbook="props\.canDeleteGuestbook"/)
  assert.match(adminToolsSource, /<details :open="visitorToolsOpen" @toggle="onVisitorToolsToggle">[\s\S]*?<summary>留言审核与动态归档<\/summary>/)
  assert.match(adminToolsSource, /loader: \(\) => import\('@\/components\/guestbook\/AdminVisitorTools\.vue'\)/)
  const visitorToolsSource = readFileSync(new URL('../src/components/guestbook/AdminVisitorTools.vue', import.meta.url), 'utf8')
  assert.match(visitorToolsSource, /<details v-if="allowCloudDelete" :open="guestbookOpen"/)
  assert.match(visitorToolsSource, /<details :open="momentsOpen"/)
  assert.match(visitorToolsSource, /guestbookController\?\.abort\(\)/)
  assert.match(visitorToolsSource, /momentsController\?\.abort\(\)/)
  assert.match(visitorToolsSource, /projectAdminMomentPage\(page, known, cursor\)/)
  assert.match(visitorToolsSource, /readAdminMomentPage\(cursor, requestedSize, controller\.signal\)/)
  assert.equal(typeof state.onAdminToolsToggle, 'function')
  const anonymousDetails = { open: true }
  state.onAdminToolsToggle({ currentTarget: anonymousDetails })
  assert.equal(state.adminToolsOpen.value, false)
  assert.equal(anonymousDetails.open, false)
  await state.login('first')
  assert.equal(state.loggedIn.value, true)
  assert.equal(state.adminToolsOpen.value, false)
  const details = { open: true }
  state.onAdminToolsToggle({ currentTarget: details })
  assert.equal(state.adminToolsOpen.value, true)
  details.open = false
  state.onAdminToolsToggle({ currentTarget: details })
  assert.equal(state.adminToolsOpen.value, false)
  state.adminToolsOpen.value = true
  state.logout()
  assert.equal(state.loggedIn.value, false)
  assert.equal(state.adminToolsOpen.value, false)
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
  avatar.resolve('data:image/png;base64,previous-account')
  await pending
  assert.equal(state.settingsForm.value.tangwz_avatar, '/old.webp')
  assert.equal(input.value, '')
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
  await state.saveSettings()
  assert.equal(writes[1].tangwz_avatar, '/old.webp')
  assert.equal(writes[1].notice, 'Newer unsaved notice')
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
