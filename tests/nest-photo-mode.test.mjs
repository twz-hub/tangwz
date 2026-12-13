import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as photo from '../src/nest/photo-mode.ts'

function png(width = 100, height = 80) {
  const bytes = new Uint8Array(33)
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82])
  const data = new DataView(bytes.buffer)
  data.setUint32(16, width); data.setUint32(20, height)
  return new Blob([bytes], { type: 'image/png' })
}
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
const options = { composition: 'original', filter: 'original', frame: 'none' }

// No browser/graphics runtime: instrument actual helper Canvas2D calls and resource ownership.
function graphics(t, settings = {}) {
  const canvases = [], calls = [], bitmaps = []
  const oldDocument = globalThis.document, oldBitmap = globalThis.createImageBitmap
  globalThis.document = { createElement(tag) {
    assert.equal(tag, 'canvas')
    const canvas = { width: 0, height: 0,
      getContext(type) { assert.equal(type, '2d'); return settings.nullContext ? null : context },
      toBlob(callback, type) { calls.push(['encode', this.width, this.height]); assert.equal(type, 'image/png'); if (settings.securityFailure) throw Object.assign(new Error('tainted'), { name: 'SecurityError' }); callback(settings.encodeFailure ? null : png(this.width, this.height)) },
    }
    const context = {
      fillStyle: '', fillRect(...args) { calls.push(['fill', ...args]) },
      drawImage(...args) { calls.push(['draw', ...args]); if (settings.drawFailure) throw new Error('draw failed') },
      getImageData(...args) { calls.push(['read', ...args]); return { data: new Uint8ClampedArray([100, 150, 200, 255]) } },
      putImageData(data, ...args) { calls.push(['put', [...data.data], ...args]) },
    }
    canvases.push(canvas); return canvas
  } }
  globalThis.createImageBitmap = async () => {
    const bitmap = { width: settings.width ?? 100, height: settings.height ?? 80, closed: 0, close() { this.closed++ } }
    bitmaps.push(bitmap); return bitmap
  }
  t.after(() => {
    if (oldDocument === undefined) delete globalThis.document; else globalThis.document = oldDocument
    if (oldBitmap === undefined) delete globalThis.createImageBitmap; else globalThis.createImageBitmap = oldBitmap
  })
  return { canvases, calls, bitmaps }
}

test('size bounds never upscale and cap both edge and total pixels including extreme aspect ratios', () => {
  for (const [width, height] of [[4096, 4096], [8000, 1000], [1000, 8000], [1000000, 1], [320, 568]]) {
    const result = photo.boundedPhotoSize(width, height)
    assert.ok(result.width <= width && result.height <= height)
    assert.ok(result.width <= photo.PHOTO_MAX_EDGE && result.height <= photo.PHOTO_MAX_EDGE)
    assert.ok(result.width * result.height <= photo.PHOTO_MAX_PIXELS)
  }
  assert.deepEqual(photo.boundedPhotoSize(320, 568), { width: 320, height: 568 })
  for (const invalid of [0, -1, NaN, Infinity, .5]) assert.throws(() => photo.boundedPhotoSize(invalid, 10))
})

test('center crop preserves source bounds for square and landscape in portrait and wide images', () => {
  assert.deepEqual(photo.photoCrop(400, 200, 'square'), { x: 100, y: 0, width: 200, height: 200 })
  assert.deepEqual(photo.photoCrop(200, 400, 'landscape'), { x: 0, y: 125, width: 200, height: 150 })
  assert.deepEqual(photo.photoCrop(400, 200, 'original'), { x: 0, y: 0, width: 400, height: 200 })
  assert.throws(() => photo.photoCrop(1, 1, 'invalid'))
})

test('capture renders then copies the real scene synchronously before async encoding, and releases scratch', async t => {
  const { canvases, calls } = graphics(t)
  const scene = { width: 4000, height: 3000 }
  const result = photo.captureScenePhoto(scene, () => calls.push(['render']))
  assert.equal(calls[0][0], 'render')
  assert.equal(calls[1][0], 'draw')
  assert.equal(calls[1][1], scene)
  assert.equal(calls[2][0], 'encode')
  assert.ok(calls[2][1] * calls[2][2] <= photo.PHOTO_MAX_PIXELS)
  assert.equal((await result).type, 'image/png')
  assert.deepEqual(canvases.map(canvas => [canvas.width, canvas.height]), [[0, 0]])
})

test('capture reports unavailable 2D context, draw, encoding and tainted-origin failures without leaking pixels', async t => {
  for (const settings of [{ nullContext: true }, { drawFailure: true }, { encodeFailure: true }, { securityFailure: true }]) {
    await t.test(JSON.stringify(settings), async t => {
      const { canvases } = graphics(t, settings)
      await assert.rejects(photo.captureScenePhoto({ width: 100, height: 80 }, () => {}))
      assert.deepEqual(canvases.map(canvas => [canvas.width, canvas.height]), [[0, 0]])
    })
  }
  assert.match(photo.photoError(Object.assign(new Error('taint'), { name: 'SecurityError' })), /跨域.*未生成/)
})

test('composition applies exact crop, bounded paper frame and actual warm/monochrome pixel transforms', async t => {
  for (const filter of ['original', 'warm', 'mono']) {
    await t.test(filter, async t => {
      const { calls, bitmaps, canvases } = graphics(t)
      const result = await photo.composePhoto(png(), { composition: 'square', filter, frame: 'paper' })
      assert.equal(result.type, 'image/png')
      const draw = calls.find(call => call[0] === 'draw')
      assert.deepEqual(draw.slice(2, 6), [10, 0, 80, 80])
      assert.deepEqual(draw.slice(6), [2, 2, 76, 76])
      const put = calls.find(call => call[0] === 'put')
      if (filter === 'original') assert.equal(put, undefined)
      else assert.deepEqual(put[1], filter === 'warm' ? [110, 154, 188, 255] : [143, 143, 143, 255])
      assert.equal(bitmaps[0].closed, 1)
      assert.deepEqual(canvases.map(canvas => [canvas.width, canvas.height]), [[0, 0]])
    })
  }
})

test('reject oversized/invalid PNG before decoder allocation and release decoder on post-decode failure', async t => {
  const { bitmaps, canvases } = graphics(t, { width: 3000, height: 3000 })
  for (const blob of [png(5000, 1), png(2048, 2048), new Blob(['no'], { type: 'image/png' }), new Blob([new Uint8Array(33)], { type: 'image/png' }), new Blob(['x'], { type: 'image/svg+xml' })]) {
    await assert.rejects(photo.composePhoto(blob, options))
    assert.equal(bitmaps.length, 0)
  }
  await assert.rejects(photo.composePhoto(png(), options))
  assert.equal(bitmaps[0].closed, 1)
  assert.equal(canvases.length, 0)
})

test('composition failures release both decoder and output pixels', async t => {
  for (const settings of [{ nullContext: true }, { drawFailure: true }, { encodeFailure: true }, { securityFailure: true }]) {
    await t.test(JSON.stringify(settings), async t => {
      const { bitmaps, canvases } = graphics(t, settings)
      await assert.rejects(photo.composePhoto(png(), options))
      assert.equal(bitmaps[0].closed, 1)
      assert.deepEqual(canvases.map(canvas => [canvas.width, canvas.height]), [[0, 0]])
    })
  }
})

test('image-decoder fallback uses only local blob URL and revokes it on success or decode failure', async t => {
  for (const failure of [false, true]) {
    await t.test(failure ? 'decode failure' : 'success', async t => {
      const { canvases } = graphics(t)
      globalThis.createImageBitmap = undefined
      const oldImage = globalThis.Image
      const urls = [], revoked = [], images = []
      t.mock.method(URL, 'createObjectURL', blob => { assert.equal(blob.type, 'image/png'); urls.push('blob:local-only'); return urls.at(-1) })
      t.mock.method(URL, 'revokeObjectURL', url => revoked.push(url))
      globalThis.Image = class {
        naturalWidth = 100; naturalHeight = 80; current = ''
        constructor() { images.push(this) }
        set src(value) { this.current = value; if (value) queueMicrotask(() => failure ? this.onerror() : this.onload()) }
      }
      t.after(() => { if (oldImage === undefined) delete globalThis.Image; else globalThis.Image = oldImage })
      if (failure) await assert.rejects(photo.composePhoto(png(), options))
      else await photo.composePhoto(png(), options)
      assert.deepEqual(urls, ['blob:local-only'])
      assert.deepEqual(revoked, ['blob:local-only'])
      if (!failure) assert.equal(images[0].current, '')
      assert.ok(canvases.every(canvas => canvas.width === 0 && canvas.height === 0))
    })
  }
})

const filename = new URL('../src/components/NestPhotoMode.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor } = parse(source)
const script = compileScript(descriptor, { id: 'photo-mode-test' })
const compiled = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

function component({ capture = async () => png(), compose = async blob => blob, available = true } = {}) {
  const module = { exports: {} }, events = [], mounted = [], cleanup = [], watchers = [], urls = [], revoked = [], calls = []
  const document = { activeElement: null, hidden: false, body: { style: { overflow: 'auto' } }, addEventListener: (...args) => calls.push(['listen', ...args]), removeEventListener: (...args) => calls.push(['unlisten', ...args]) }
  class HTMLElement { isConnected = true; focus(options) { calls.push(['focus', options]) } }
  document.activeElement = new HTMLElement()
  const imports = {
    vue: { ...vue, useId: () => 'photo-test', onMounted: callback => mounted.push(callback), onBeforeUnmount: callback => cleanup.push(callback), watch: (source, callback) => watchers.push({ source, callback }) },
    '@/nest/photo-mode': { ...photo, composePhoto: compose },
  }
  vm.runInNewContext(compiled, { module, exports: module.exports, document, HTMLElement, URL: { createObjectURL(blob) { const url = `blob:photo-${urls.length}`; urls.push({ blob, url }); return url }, revokeObjectURL: url => revoked.push(url) },
    require(id) { assert.ok(id in imports, `Unexpected photo dependency: ${id}`); return imports[id] },
  })
  const state = module.exports.default.setup({ capture, available }, { expose() {}, emit: (...args) => events.push(args) })
  state.panel.value = { showModal: () => calls.push(['open']), close: () => calls.push(['close']) }
  return { state, events, mounted, cleanup, watchers, document, urls, revoked, calls }
}
function key(key, extra = {}) { return { key, isComposing: false, keyCode: 0, stopped: false, prevented: false, stopPropagation() { this.stopped = true }, preventDefault() { this.prevented = true }, ...extra } }

test('compiled dialog captures only on request, separates download and revokes previous/closed preview URLs', async () => {
  let captures = 0
  const c = component({ capture: async () => { captures++; return png() } })
  c.mounted[0]()
  assert.equal(captures, 0)
  await c.state.capture()
  assert.equal(captures, 1)
  assert.equal(c.urls.length, 1)
  const untrusted = key('click', { isTrusted: false })
  c.state.download(untrusted)
  assert.equal(untrusted.prevented, true)
  const trusted = key('click', { isTrusted: true })
  c.state.download(trusted)
  assert.equal(trusted.prevented, false)
  assert.match(c.state.status.value, /已请求.*是否保存成功/)
  await c.state.capture()
  assert.deepEqual(c.revoked, ['blob:photo-0'])
  c.state.previewFailed({ currentTarget: { getAttribute: () => 'blob:photo-0' } })
  assert.equal(c.state.previewUrl.value, 'blob:photo-1')
  c.state.close()
  assert.deepEqual(c.revoked, ['blob:photo-0', 'blob:photo-1'])
  assert.equal(c.state.previewUrl.value, '')
  assert.deepEqual(c.events, [['close']])
})

test('capture rejection and unreadable preview prevent download and permit retry', async () => {
  let fail = true
  const c = component({ capture: async () => { if (fail) throw Object.assign(new Error('taint'), { name: 'SecurityError' }); return png() } })
  await c.state.capture()
  assert.match(c.state.status.value, /跨域/)
  assert.equal(c.state.previewUrl.value, '')
  assert.equal(c.state.busy.value, false)
  fail = false
  await c.state.capture()
  c.state.previewFailed()
  assert.deepEqual(c.revoked, ['blob:photo-0'])
  assert.match(c.state.status.value, /未启用下载/)
  const event = key('click', { isTrusted: true })
  c.state.download(event)
  assert.equal(event.prevented, true)
})

test('busy/unavailable scenes suppress duplicate capture and settings changes cannot invalidate an active capture', async () => {
  let captures = 0
  const request = deferred()
  const c = component({ capture: () => { captures++; return request.promise } })
  const first = c.state.capture()
  await c.state.capture()
  c.state.composition.value = 'square'
  c.watchers[0].callback()
  assert.equal(captures, 1)
  request.resolve(png())
  await first
  assert.equal(c.urls.length, 1)
  assert.equal(c.state.busy.value, false)
  const unavailable = component({ available: false, capture: async () => { throw new Error('should not capture') } })
  await unavailable.state.capture()
  assert.equal(unavailable.urls.length, 0)
})

test('late capture after close/unmount cannot decode, create URL, download or overwrite state', async () => {
  for (const stop of ['close', 'unmount']) {
    const request = deferred()
    let decodes = 0
    const c = component({ capture: () => request.promise, compose: async () => { decodes++; return png() } })
    const capture = c.state.capture()
    if (stop === 'close') c.state.close(); else c.cleanup[0]()
    request.resolve(png())
    await capture
    assert.equal(decodes, 0)
    assert.equal(c.urls.length, 0)
    const event = key('click', { isTrusted: true })
    c.state.download(event)
    assert.equal(event.prevented, true)
  }
})

test('serial style races discard old success and failure, use latest options, and do not overlap decoded images', async () => {
  for (const rejectOld of [false, true]) {
    const first = deferred(), last = deferred(), composed = []
    const c = component({ compose: (blob, options) => { composed.push(options); return composed.length === 1 ? first.promise : last.promise } })
    const capture = c.state.capture()
    await new Promise(resolve => setImmediate(resolve))
    c.state.composition.value = 'square'
    c.watchers[0].callback()
    c.state.filter.value = 'mono'
    c.watchers[0].callback()
    assert.equal(composed.length, 1)
    if (rejectOld) first.reject(new Error('stale failure')); else first.resolve(png())
    await Promise.resolve(); await Promise.resolve()
    assert.equal(composed.length, 2)
    assert.equal(c.urls.length, 0)
    assert.equal(composed[1].composition, 'square')
    assert.equal(composed[1].filter, 'mono')
    last.resolve(png())
    await capture
    assert.equal(c.urls.length, 1)
    assert.match(c.state.status.value, /预览已生成/)
    assert.equal(c.state.busy.value, false)
  }
})

test('unmount during composition discards result; current composition failure remains honest and retryable', async () => {
  const request = deferred()
  const c = component({ compose: () => request.promise })
  const capture = c.state.capture()
  await Promise.resolve()
  c.cleanup[0]()
  request.resolve(png())
  await capture
  assert.equal(c.urls.length, 0)
  const failed = component({ compose: async () => { throw new Error('decode') } })
  await failed.state.capture()
  assert.equal(failed.state.previewUrl.value, '')
  assert.equal(failed.state.busy.value, false)
  assert.match(failed.state.status.value, /没有保存或上传/)
})

test('native modal locks/restores scroll and focus, isolates shortcuts, and closes on hide or availability loss', () => {
  const c = component()
  c.mounted[0]()
  assert.equal(c.document.body.style.overflow, 'hidden')
  assert.equal(c.calls.filter(call => call[0] === 'open').length, 1)
  for (const code of ['w', 'ArrowLeft', 'Tab']) { const event = key(code); c.state.keydown(event); assert.equal(event.stopped, true) }
  c.state.keydown(key('Escape', { isComposing: true }))
  assert.equal(c.events.length, 0)
  c.state.keydown(key('Escape'))
  assert.deepEqual(c.events, [['close']])
  c.cleanup[0]()
  assert.equal(c.document.body.style.overflow, 'auto')
  assert.equal(c.calls.filter(call => call[0] === 'focus').length, 1)
  for (const mode of ['hidden', 'unavailable']) {
    const c = component()
    if (mode === 'hidden') { c.document.hidden = true; c.state.visibility() } else c.watchers[1].callback(false)
    assert.deepEqual(c.events, [['close']])
  }
})

test('template compiles with named controls, status, explicit native download and preview-only guides', () => {
  const result = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'photo-mode-test', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(source, /download="nest-room.png"/)
  assert.match(source, /@keyup.stop/)
  assert.match(source, /role="status"/)
  assert.match(source, /三分构图参考线（不导出）/)
  assert.doesNotMatch(source + readFileSync(new URL('../src/nest/photo-mode.ts', import.meta.url), 'utf8'), /localStorage|sessionStorage|fetch\(|sendBeacon|https?:\/\/|\.click\(\)|preserveDrawingBuffer\s*:\s*true/)
})
