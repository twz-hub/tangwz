import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const transpile = source => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const helperCode = transpile(read('src/lib/home-media.ts'))
const source = read('src/components/HomeMusicStatus.vue')
const descriptor = parse(source).descriptor
const script = compileScript(descriptor, { id: 'home-stage9-music' })
const template = compileTemplate({
  source: descriptor.template.content, filename: 'HomeMusicStatus.vue', id: 'home-stage9-music',
  compilerOptions: { bindingMetadata: script.bindings },
})
const code = transpile(script.content)

function loadHelper() {
  const module = { exports: {} }
  vm.runInNewContext(helperCode, { module, exports: module.exports })
  return module.exports
}
function mountComponent({ config = {}, active = true, managementMode = false } = {}) {
  const scope = vue.effectScope()
  const props = vue.reactive({ active, profileKey: 'tangwz', managementMode })
  const minimal = vue.ref(false)
  const mounted = []
  const beforeUnmount = []
  const documentHandlers = new Map()
  const windowHandlers = new Map()
  const document = {
    hidden: false,
    addEventListener: (kind, fn) => documentHandlers.set(kind, fn),
    removeEventListener: (kind, fn) => { if (documentHandlers.get(kind) === fn) documentHandlers.delete(kind) },
  }
  const window = {
    addEventListener: (kind, fn) => windowHandlers.set(kind, fn),
    removeEventListener: (kind, fn) => { if (windowHandlers.get(kind) === fn) windowHandlers.delete(kind) },
  }
  const imports = {
    vue: {
      ...vue, useId: () => 'test-music-id',
      onMounted: fn => mounted.push(fn), onBeforeUnmount: fn => beforeUnmount.push(fn),
    },
    '@/composables/useMinimal': { useMinimal: () => ({ minimal }) },
    '@/composables/useSiteConfig': { useSiteConfig: () => config },
    '@/lib/home-media': loadHelper(),
  }
  const module = { exports: {} }
  vm.runInNewContext(code, {
    module, exports: module.exports, document, window,
    require(id) {
      assert.ok(Object.hasOwn(imports, id), `Unexpected import ${id}`)
      return imports[id]
    },
  })
  const state = scope.run(() => module.exports.default.setup(props, { expose() {} }))
  mounted.forEach(fn => fn())
  const calls = []
  const audio = {
    pause: () => calls.push('pause'),
    removeAttribute: name => calls.push(`remove:${name}`),
    load: () => calls.push('load'),
  }
  return {
    state, props, minimal, config, document, documentHandlers, windowHandlers, calls, audio,
    attachAudio() { state.audio.value = audio },
    hide() { document.hidden = true; documentHandlers.get('visibilitychange')?.() },
    show() { document.hidden = false; documentHandlers.get('visibilitychange')?.() },
    unmount() { beforeUnmount.forEach(fn => fn()); scope.stop() },
  }
}
const musicConfig = () => ({ music: { title: '一首分享的歌', artist: '音乐人', src: '/audio/shared.mp3' } })

// Exercise the validator directly, not just a source regex: no origin, parser or network needed.
test('safeMediaUrl accepts only unchanged local root-relative media URLs', () => {
  const { safeMediaUrl } = loadHelper()
  for (const value of ['/audio/shared.mp3', '/音乐/片段.ogg', '/audio/a%20b.mp3', '/audio/a b.mp3']) {
    assert.equal(safeMediaUrl(value), value)
  }
  assert.equal(safeMediaUrl('/audio/a.mp3?v=2#t=3'), '/audio/a.mp3?v=2#t=3')
  assert.equal(safeMediaUrl('/audio/song.v2.mp3'), '/audio/song.v2.mp3')
})

test('safeMediaUrl rejects external/protocol-relative, control, backslash and normalized traversal inputs', () => {
  const { safeMediaUrl } = loadHelper()
  const unsafe = [
    undefined, null, 123, {}, '', 'audio/a.mp3', ' https://example.com/a.mp3',
    'https://example.com/a.mp3', 'http://example.com/a', 'data:audio/mp3;base64,AAAA',
    'blob:https://example.com/id', 'javascript:alert(1)', '//example.com/a', '///example.com/a',
    '/\\example.com/a', '/audio\\a', '/audio/../a', '/./a', '/audio/.', '/audio/..',
    '/audio/%2e%2e/a', '/%2E/a', '/%2fexample.com/a', '/%2f/example.com/a',
    '/%5cexample.com/a', '/audio/%00a', '/audio/%09a', '/audio/%0Aa', '/audio/%7Fa',
    '/audio/\u0000a', '/audio/\u001fa', '/audio/\u0085a', '/audio/a\n',
    '/%252f%252fexample.com/a', '/audio/%252e%252e/a', '/audio/%', '/audio/%ZZ',
  ]
  for (const value of unsafe) assert.equal(safeMediaUrl(value), '', String(value))
})

test('empty and metadata-only configs are honest and never activate a media resource', () => {
  for (const config of [{}, { music: { title: '仅曲目', src: 'https://remote.test/song.mp3' } }]) {
    const h = mountComponent({ config })
    assert.equal(h.state.loadedSrc.value, '')
    h.state.loadMusic()
    assert.equal(h.state.loadedSrc.value, '')
    assert.equal(h.calls.length, 0)
    assert.equal(h.state.statusText.value, '')
    h.unmount()
  }
  const h = mountComponent({ config: { status: { text: '  写点东西  ', updatedAt: '2026-12-12' } } })
  assert.equal(h.state.statusText.value, '写点东西')
  assert.equal(h.state.updatedAt.value, '2026-12-12')
  h.unmount()
})

test('valid audio remains unloaded until explicit action and never calls play', () => {
  const h = mountComponent({ config: musicConfig() })
  assert.equal(h.state.loadedSrc.value, '')
  assert.equal(h.state.audio.value, null)
  assert.equal(h.calls.length, 0)
  h.state.loadMusic()
  assert.equal(h.state.loadedSrc.value, '/audio/shared.mp3')
  assert.equal(h.calls.length, 0, 'loading controls does not call a playback method')
  h.attachAudio()
  h.state.release()
  assert.deepEqual(h.calls, ['pause', 'remove:src', 'load'])
  assert.equal(h.state.loadedSrc.value, '')
  h.state.audio.value = null
  h.unmount()
})

test('hidden documents, inactive panels and minimal mode cannot load audio', () => {
  const h = mountComponent({ config: musicConfig(), active: false })
  h.state.loadMusic()
  assert.equal(h.state.loadedSrc.value, '')
  h.props.active = true
  h.minimal.value = true
  h.state.loadMusic()
  assert.equal(h.state.loadedSrc.value, '')
  h.minimal.value = false
  h.hide()
  h.state.loadMusic()
  assert.equal(h.state.loadedSrc.value, '')
  h.show()
  assert.equal(h.state.loadedSrc.value, '', 'showing a document never resumes or loads audio')
  h.state.loadMusic()
  assert.equal(h.state.loadedSrc.value, '/audio/shared.mp3')
  h.unmount()
})

test('explicit manager mode stays usable in global minimal mode without changing the preference', () => {
  const h = mountComponent({ config: musicConfig(), managementMode: true })
  try {
    h.minimal.value = true
    assert.equal(h.minimal.value, true)
    assert.equal(h.state.minimalBlocked.value, false)
    h.state.loadMusic()
    assert.equal(h.state.loadedSrc.value, '/audio/shared.mp3')
    h.attachAudio()
    h.hide()
    assert.equal(h.state.loadedSrc.value, '')
    assert.deepEqual(h.calls, ['pause', 'remove:src', 'load'])
    h.show()
    assert.equal(h.state.loadedSrc.value, '', 'visibility restoration does not resume audio')
    assert.match(source, /active && !minimalBlocked/)
    assert.match(source, /minimalBlocked = computed\(\(\) => minimal\.value && !props\.managementMode\)/)
    const manager = read('src/components/HomeManagementPanel.vue')
    const optional = read('src/components/HomeOptionalTools.vue')
    assert.match(manager, /:management-mode="true"/)
    assert.match(optional, /selectedHomeTool\.value === 'music' && props\.managementMode/)
    assert.doesNotMatch(read('src/views/HomeView.vue'), /management-mode/)
  } finally { h.unmount() }
})

test('hide, pagehide, minimal removal, profile change and active removal pause and release synchronously', () => {
  for (const action of [h => h.hide(), h => h.windowHandlers.get('pagehide')(), h => { h.minimal.value = true }, h => { h.props.active = false }, h => { h.props.profileKey = 'lixq' }]) {
    const h = mountComponent({ config: musicConfig() })
    h.state.loadMusic()
    h.attachAudio()
    action(h)
    assert.equal(h.state.loadedSrc.value, '')
    assert.deepEqual(h.calls, ['pause', 'remove:src', 'load'])
    h.state.audio.value = null
    h.unmount()
  }
})

test('changing configured media clears the old resource and requires another click', () => {
  const config = vue.reactive(musicConfig())
  const h = mountComponent({ config })
  h.state.loadMusic()
  h.attachAudio()
  config.music.src = '/audio/new.mp3'
  assert.equal(h.state.loadedSrc.value, '')
  assert.deepEqual(h.calls, ['pause', 'remove:src', 'load'])
  h.state.audio.value = null
  h.state.loadMusic()
  assert.equal(h.state.loadedSrc.value, '/audio/new.mp3')
  config.music.src = '//remote.test/song.mp3'
  h.state.loadMusic()
  assert.equal(h.state.loadedSrc.value, '')
  h.unmount()
})

test('native media errors release resources, retain readable metadata, and permit explicit retry', () => {
  const h = mountComponent({ config: musicConfig() })
  h.state.loadMusic()
  h.attachAudio()
  h.state.onMediaError()
  assert.equal(h.state.mediaError.value, true)
  assert.equal(h.state.loadedSrc.value, '')
  assert.equal(h.state.musicTitle.value, '一首分享的歌')
  assert.deepEqual(h.calls, ['pause', 'remove:src', 'load'])
  h.state.audio.value = null
  h.state.loadMusic()
  assert.equal(h.state.mediaError.value, false)
  assert.equal(h.state.loadedSrc.value, '/audio/shared.mp3')
  h.unmount()
})

test('unmount releases native resources, removes lifecycle listeners and blocks stale handlers', () => {
  const h = mountComponent({ config: musicConfig() })
  h.state.loadMusic()
  h.attachAudio()
  h.unmount()
  assert.deepEqual(h.calls, ['pause', 'remove:src', 'load'])
  assert.equal(h.state.loadedSrc.value, '')
  assert.equal(h.documentHandlers.size, 0)
  assert.equal(h.windowHandlers.size, 0)
  h.state.loadMusic()
  assert.equal(h.state.loadedSrc.value, '')
})

test('component compiles with accessible native controls, responsive targets, privacy copy and print exclusion', () => {
  assert.deepEqual(template.errors, [])
  assert.match(source, /<audio ref="audio" controls preload="none" :src="loadedSrc"/)
  assert.match(source, /v-if="!loadedSrc"/)
  assert.match(source, /aria-describedby="scopeId"/)
  assert.match(source, /不是实时设备状态/)
  assert.match(source, /尚未配置分享的音乐，不代表正在播放/)
  assert.match(source, /min-height: 44px/)
  assert.match(source, /@media \(max-width: 600px\)/)
  assert.match(source, /@media print[^}]+display: none !important/)
  assert.doesNotMatch(source, /autoplay|\.play\(|fetch\(|fetchJson|setInterval|localStorage|<track\b|<source\b|v-html/)
})
