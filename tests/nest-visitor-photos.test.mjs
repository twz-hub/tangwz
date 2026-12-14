import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { packageVisitorPhotos, readVisitorPhotoPackage, prepareVisitorPhoto, VISITOR_PHOTO_CAPACITY, VISITOR_PHOTO_TOTAL_BYTES, VISITOR_PHOTO_PACKAGE_MAX_BYTES } from '../src/nest/visitor-photos.ts'

function png(width = 100, height = 80, size = 33) {
  const bytes = new Uint8Array(size)
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82])
  const view = new DataView(bytes.buffer)
  view.setUint32(16, width); view.setUint32(20, height)
  return new Blob([bytes], { type: 'image/png' })
}
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }

function graphics(t, settings = {}) {
  const canvases = [], bitmaps = []
  const oldDocument = globalThis.document, oldBitmap = globalThis.createImageBitmap
  globalThis.document = { createElement(tag) {
    assert.equal(tag, 'canvas')
    const canvas = { width: 0, height: 0,
      getContext(type) { assert.equal(type, '2d'); return settings.noContext ? null : context },
      toBlob(callback, type) { assert.equal(type, 'image/png'); if (settings.encodeError) throw settings.encodeError; callback('output' in settings ? settings.output : png(this.width, this.height, settings.outputBytes ?? 64)) },
    }
    const context = { fillStyle: '', fillRect() {}, drawImage() {}, getImageData() { return { data: new Uint8ClampedArray([20, 30, 40, 255]) } }, putImageData() {} }
    canvases.push(canvas); return canvas
  } }
  globalThis.createImageBitmap = async blob => {
    if (settings.decodeError) throw settings.decodeError
    const bitmap = { width: settings.decodedWidth ?? 100, height: settings.decodedHeight ?? 80, closed: 0, close() { this.closed++ }, blob }
    bitmaps.push(bitmap); return bitmap
  }
  t.after(() => {
    if (oldDocument === undefined) delete globalThis.document; else globalThis.document = oldDocument
    if (oldBitmap === undefined) delete globalThis.createImageBitmap; else globalThis.createImageBitmap = oldBitmap
  })
  return { canvases, bitmaps }
}

test('visitor photo helper decodes and re-encodes PNGs before retention', async t => {
  const { bitmaps, canvases } = graphics(t)
  const normalized = await prepareVisitorPhoto(png(), 0)
  assert.equal(normalized.type, 'image/png')
  assert.equal(bitmaps.length, 1)
  assert.equal(bitmaps[0].closed, 1)
  assert.deepEqual(canvases.map(canvas => [canvas.width, canvas.height]), [[0, 0]])
})

test('visitor photo helper rejects forged types, invalid PNGs, excess pixels, and unbounded aggregate input before decode', async t => {
  const { bitmaps } = graphics(t)
  for (const blob of [
    new Blob(['not png'], { type: 'image/png' }),
    new Blob(['<svg/>'], { type: 'image/svg+xml' }),
    png(2049, 1),
    png(2000, 2000),
  ]) await assert.rejects(prepareVisitorPhoto(blob, 0))
  assert.equal(bitmaps.length, 0)
  await assert.rejects(prepareVisitorPhoto(png(), VISITOR_PHOTO_TOTAL_BYTES))
  await assert.rejects(prepareVisitorPhoto(new Blob([new Uint8Array(VISITOR_PHOTO_TOTAL_BYTES + 1)], { type: 'image/png' }), 0))
  assert.equal(bitmaps.length, 0)
  await assert.rejects(prepareVisitorPhoto({ type: 'image/png', size: 33, slice: () => png() }, 0))
})

test('visitor photo helper checks browser-decoded dimensions and actual output byte budget', async t => {
  const badDecode = graphics(t, { decodedWidth: 3000, decodedHeight: 1000 })
  await assert.rejects(prepareVisitorPhoto(png(), 0), /像素过大/)
  assert.equal(badDecode.bitmaps[0].closed, 1)
  assert.deepEqual(badDecode.canvases.map(canvas => [canvas.width, canvas.height]), [])

  const tooLargeOutput = graphics(t, { output: new Blob([new Uint8Array(100)], { type: 'image/png' }) })
  await assert.rejects(prepareVisitorPhoto(png(), VISITOR_PHOTO_TOTAL_BYTES - 50), /空间已满/)
  assert.equal(tooLargeOutput.bitmaps[0].closed, 1)
  assert.deepEqual(tooLargeOutput.canvases.map(canvas => [canvas.width, canvas.height]), [[0, 0]])
})

test('PNG decoder, canvas, and encoder failures reject without retaining scratch pixels', async t => {
  for (const settings of [
    { decodeError: new Error('corrupt PNG') },
    { noContext: true },
    { encodeError: new Error('encoder failed') },
    { output: null },
  ]) {
    const { canvases, bitmaps } = graphics(t, settings)
    await assert.rejects(prepareVisitorPhoto(png(), 0))
    assert.ok(bitmaps.every(bitmap => bitmap.closed === 1))
    assert.ok(canvases.every(canvas => canvas.width === 0 && canvas.height === 0))
  }
})

test('aggregate byte boundary accepts exact capacity and rejects invalid accounting', async t => {
  graphics(t, { output: png(100, 80, 64) })
  assert.equal((await prepareVisitorPhoto(png(), VISITOR_PHOTO_TOTAL_BYTES - 64)).size, 64)
  for (const bytes of [-1, 0.5, NaN, Infinity, VISITOR_PHOTO_TOTAL_BYTES + 1]) {
    await assert.rejects(prepareVisitorPhoto(png(), bytes), /来源无效/)
  }
})

const filename = new URL('../src/components/NestVisitorPhotos.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor } = parse(source)
const script = compileScript(descriptor, { id: 'visitor-photos-test' })
const compiled = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

function component({ capture = async () => png(), prepare = async blob => blob, available = true, confirms = true, readPackage = readVisitorPhotoPackage, urlError } = {}) {
  const module = { exports: {} }, events = [], mounted = [], cleanup = [], watchers = [], urls = [], revoked = [], calls = []
  const listeners = new Map()
  const document = {
    activeElement: null, hidden: false,
    body: { style: { overflow: 'auto' } },
    addEventListener(type, handler) { listeners.set(type, handler); calls.push(['listen', type]) },
    removeEventListener(type) { listeners.delete(type); calls.push(['unlisten', type]) },
  }
  class HTMLElement { isConnected = true; focus(options) { calls.push(['focus', options]) } }
  document.activeElement = new HTMLElement()
  const imports = {
    vue: { ...vue, useId: () => 'visitor-photos-test', onMounted: callback => mounted.push(callback), onBeforeUnmount: callback => cleanup.push(callback), watch: (getter, callback, options) => watchers.push({ getter, callback, options }) },
    '@/nest/photo-mode': { photoError: error => `photo error: ${error?.message ?? 'unknown'}` },
    '@/nest/visitor-photos': { packageVisitorPhotos, readVisitorPhotoPackage: readPackage, prepareVisitorPhoto: prepare, VISITOR_PHOTO_CAPACITY, VISITOR_PHOTO_TOTAL_BYTES },
  }
  const window = { confirm: () => confirms }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, document, HTMLElement, window,
    URL: {
      createObjectURL(blob) { if (urlError) throw urlError; const url = `blob:visitor-${urls.length}`; urls.push({ blob, url }); return url },
      revokeObjectURL(url) { revoked.push(url) },
    },
    require(id) { assert.ok(id in imports, `Unexpected dependency: ${id}`); return imports[id] },
  })
  const props = { capture, available }
  const state = module.exports.default.setup(props, { expose() {}, emit: (...event) => events.push(event) })
  state.panel.value = { showModal: () => calls.push(['open']), close: () => calls.push(['close']) }
  return { state, props, events, mounted, cleanup, watchers, document, listeners, urls, revoked, calls }
}
function key(value, extra = {}) { return { key: value, isComposing: false, keyCode: 0, stopped: false, prevented: false, stopPropagation() { this.stopped = true }, preventDefault() { this.prevented = true }, ...extra } }

test('component explicitly captures at most four photos and revokes URLs on confirmed remove/reset', async () => {
  let captures = 0
  const c = component({ capture: async () => { captures++; return png() } })
  c.mounted[0]()
  assert.equal(captures, 0)
  for (let i = 0; i < VISITOR_PHOTO_CAPACITY; i++) await c.state.capture()
  assert.equal(captures, 4)
  assert.equal(c.state.photos.value.length, 4)
  assert.equal(c.state.photos.value[0].url, 'blob:visitor-0')
  assert.equal(c.state.busy.value, false)
  await c.state.capture()
  assert.equal(captures, 4)
  assert.match(c.state.status.value, /最多保留 4 张/)
  c.state.remove(0)
  assert.deepEqual(c.revoked, ['blob:visitor-0'])
  c.state.reset()
  assert.deepEqual(c.revoked, ['blob:visitor-0', 'blob:visitor-1', 'blob:visitor-2', 'blob:visitor-3'])
  assert.equal(c.state.photos.value.length, 0)

  const canceled = component({ capture: async () => png(), confirms: false })
  await canceled.state.capture()
  canceled.state.remove(0)
  canceled.state.reset()
  assert.equal(canceled.state.photos.value.length, 1)
  assert.deepEqual(canceled.revoked, [])
})

test('component prevents capture reentry, handles validation failures, and never retains over-budget output', async () => {
  const request = deferred()
  let captures = 0
  const c = component({ capture: () => { captures++; return request.promise } })
  const first = c.state.capture()
  await c.state.capture()
  assert.equal(captures, 1)
  request.resolve(png())
  await first
  assert.equal(c.state.photos.value.length, 1)

  const invalid = component({ capture: async () => png(), prepare: async () => { throw new Error('invalid image') } })
  await invalid.state.capture()
  assert.match(invalid.state.status.value, /photo error: invalid image/)
  assert.equal(invalid.state.photos.value.length, 0)
  assert.equal(invalid.urls.length, 0)

  const overBudget = component({ capture: async () => png(), prepare: async () => new Blob([new Uint8Array(VISITOR_PHOTO_TOTAL_BYTES + 1)], { type: 'image/png' }) })
  await overBudget.state.capture()
  assert.match(overBudget.state.status.value, /空间已满/)
  assert.equal(overBudget.urls.length, 0)
})

test('component enforces the 24MB aggregate independently of its four-photo count', async () => {
  const image = new Blob([new Uint8Array(VISITOR_PHOTO_TOTAL_BYTES / 2)], { type: 'image/png' })
  const c = component({ prepare: async () => image })
  await c.state.capture()
  await c.state.capture()
  assert.equal(c.state.totalBytes.value, VISITOR_PHOTO_TOTAL_BYTES)
  await c.state.capture()
  assert.equal(c.state.photos.value.length, 2)
  assert.equal(c.urls.length, 2)
  assert.match(c.state.status.value, /空间已满/)
  c.state.close()
  assert.equal(c.state.totalBytes.value, 0)
  assert.deepEqual(c.revoked, ['blob:visitor-0', 'blob:visitor-1'])
})

test('capture invokes the parent synchronously and handles synchronous/rejected capture and URL errors', async () => {
  let copied = false
  const request = deferred()
  const c = component({ capture: () => { copied = true; return request.promise } })
  const pending = c.state.capture()
  assert.equal(copied, true, 'parent must copy WebGL before the first await')
  request.resolve(png())
  await pending
  for (const options of [
    { capture: () => { throw new Error('sync capture failed') } },
    { capture: () => Promise.reject(new Error('async capture failed')) },
    { urlError: new Error('URL allocation failed') },
  ]) {
    const failed = component(options)
    await failed.state.capture()
    assert.equal(failed.state.busy.value, false)
    assert.equal(failed.state.photos.value.length, 0)
    assert.equal(failed.urls.length, 0)
    assert.match(failed.state.status.value, /photo error:/)
  }
})

test('late validation successes and failures cannot restore closed photos or affect a fresh dialog', async () => {
  for (const stop of ['close', 'unmount', 'unavailable', 'hidden', 'native-close', 'native-cancel']) {
    for (const outcome of ['resolve', 'reject']) {
      const request = deferred(), validating = deferred()
      const c = component({ prepare: () => { validating.resolve(); return request.promise } })
      c.mounted[0]()
      const pending = c.state.capture()
      await validating.promise
      if (stop === 'close') c.state.close()
      if (stop === 'unmount') c.cleanup[0]()
      if (stop === 'unavailable') c.watchers[0].callback(false)
      if (stop === 'hidden') { c.document.hidden = true; c.listeners.get('visibilitychange')() }
      if (stop === 'native-close') c.state.nativeClosed()
      if (stop === 'native-cancel') c.state.cancel(key('Escape'))
      const status = c.state.status.value
      const fresh = component()
      fresh.mounted[0]()
      await fresh.state.capture()
      if (outcome === 'resolve') request.resolve(png()); else request.reject(new Error('obsolete validation failure'))
      await pending
      c.cleanup[0]()
      assert.equal(c.state.photos.value.length, 0)
      assert.equal(c.state.status.value, status)
      assert.equal(c.urls.length, 0)
      assert.equal(c.state.busy.value, false)
      assert.equal(c.document.body.style.overflow, 'auto')
      assert.equal(c.listeners.size, 0)
      assert.equal(c.calls.filter(call => call[0] === 'focus').length, 1)
      assert.equal(fresh.state.photos.value.length, 1)
      assert.equal(fresh.document.body.style.overflow, 'hidden')
      fresh.state.close()
    }
  }
})

test('late capture results are discarded after close or unmount', async () => {
  for (const stop of ['close', 'unmount']) {
    const request = deferred()
    let validations = 0
    const c = component({ capture: () => request.promise, prepare: async blob => { validations++; return blob } })
    const pending = c.state.capture()
    if (stop === 'close') c.state.close(); else c.cleanup[0]()
    request.resolve(png())
    await pending
    assert.equal(validations, 0)
    assert.equal(c.urls.length, 0)
    assert.equal(c.state.photos.value.length, 0)
  }
})

test('availability loss and hidden page invalidate captures and clear retained URLs', async () => {
  for (const stop of ['unavailable', 'hidden']) {
    let request
    let deferredCapture = false
    const c = component({ capture: () => {
      if (deferredCapture) { request = deferred(); return request.promise }
      return Promise.resolve(png())
    } })
    c.mounted[0]()
    await c.state.capture()
    assert.equal(c.urls.length, 1)
    deferredCapture = true
    const pending = c.state.capture()
    await Promise.resolve()
    if (stop === 'hidden') {
      c.document.hidden = true
      c.listeners.get('visibilitychange')()
    } else c.watchers[0].callback(false)
    request.resolve(png())
    await pending
    assert.deepEqual(c.events, [['close']])
    assert.deepEqual(c.revoked, ['blob:visitor-0'])
    assert.equal(c.urls.length, 1)
    assert.equal(c.state.photos.value.length, 0)
  }
})

test('dialog restores overflow and focus, isolates scene keys, and guards IME Escape', () => {
  const c = component()
  c.mounted[0]()
  assert.equal(c.document.body.style.overflow, 'hidden')
  assert.equal(c.calls.filter(call => call[0] === 'open').length, 1)
  for (const value of ['w', 'ArrowLeft', 'Tab']) { const event = key(value); c.state.keydown(event); assert.equal(event.stopped, true) }
  const imeEscape = key('Escape', { isComposing: true })
  c.state.keydown(imeEscape)
  assert.equal(imeEscape.prevented, true)
  assert.equal(c.events.length, 0)
  c.state.keydown(key('Escape'))
  assert.deepEqual(c.events, [['close']])
  assert.equal(c.document.body.style.overflow, 'auto')
  assert.equal(c.calls.filter(call => call[0] === 'focus').length, 1)
  c.cleanup[0]()
  assert.equal(c.document.body.style.overflow, 'auto')
})

test('native cancel, hidden mount, and initially unavailable state close the dialog safely', () => {
  const canceled = component()
  const cancelEvent = { prevented: false, preventDefault() { this.prevented = true } }
  canceled.state.cancel(cancelEvent)
  assert.equal(cancelEvent.prevented, true)
  assert.deepEqual(canceled.events, [['close']])

  for (const options of [{ available: false }, { hidden: true }]) {
    const c = component({ available: options.available ?? true })
    if (options.hidden) c.document.hidden = true
    c.mounted[0]()
    assert.deepEqual(c.events, [['close']])
    assert.equal(c.state.photos.value.length, 0)
  }
})

test('IME Enter cannot activate photo actions and native cancel waits for composition to finish', async () => {
  let captures = 0
  const c = component({ capture: async () => { captures++; return png() } })
  await c.state.capture()
  for (const extra of [{ isComposing: true }, { keyCode: 229 }]) {
    const event = key('Enter', extra)
    c.state.keydown(event)
    assert.equal(event.prevented, true)
    assert.equal(event.stopped, true)
  }
  c.state.composing.value = true
  c.state.keydown(key('Escape'))
  const event = key('Escape')
  c.state.cancel(event)
  await c.state.capture()
  c.state.remove(0)
  c.state.reset()
  assert.equal(event.prevented, true)
  assert.equal(captures, 1)
  assert.equal(c.state.photos.value.length, 1)
  assert.equal(c.events.length, 0)
  c.state.composing.value = false
  c.state.cancel(key('Escape'))
  assert.deepEqual(c.events, [['close']])
  assert.deepEqual(c.revoked, ['blob:visitor-0'])
})

test('hidden state is checked before capture and again after each asynchronous boundary without waiting for visibility events', async () => {
  const initiallyHidden = component({ capture: () => { assert.fail('hidden scene must not capture') } })
  initiallyHidden.document.hidden = true
  await initiallyHidden.state.capture()
  assert.deepEqual(initiallyHidden.events, [['close']])

  for (const stage of ['capture', 'validation']) {
    for (const outcome of ['resolve', 'reject']) {
      const request = deferred(), validating = deferred()
      let validations = 0
      const c = component({
        capture: () => stage === 'capture' ? request.promise : Promise.resolve(png()),
        prepare: blob => { validations++; validating.resolve(); return stage === 'validation' ? request.promise : Promise.resolve(blob) },
      })
      c.mounted[0]()
      const pending = c.state.capture()
      if (stage === 'validation') await validating.promise
      c.document.hidden = true
      if (outcome === 'resolve') request.resolve(png()); else request.reject(new Error('late failure'))
      await pending
      assert.deepEqual(c.events, [['close']])
      assert.equal(c.urls.length, 0)
      assert.equal(c.state.busy.value, false)
      assert.equal(c.document.body.style.overflow, 'auto')
      if (stage === 'capture') assert.equal(validations, 0)
    }
  }
})

test('template is accessible, local-only, button-triggered, and accepts only local photo packages without camera/network access', () => {
  const result = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'visitor-photos-test', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(source, /capture: \(\) => Promise<Blob>/)
  assert.match(source, /@keydown="keydown"/)
  assert.match(source, /@compositionstart="composing = true"/)
  assert.match(source, /@compositionend="composing = false"/)
  assert.match(source, /@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none !important;[\s\S]*transition: none !important;/)
  assert.match(source, /role="status"/)
  assert.match(source, /关闭、切到后台或场景失效时会清空/)
  assert.match(source, /不拍摄真实访客人像/)
  assert.match(source, /<input type="file" accept=".nestphotos"[^\n]*@change="importPackage"/)
  assert.match(source, /download="nest-room.nestphotos" @click="downloadPackage"/)
  assert.doesNotMatch(source, /getUserMedia|localStorage|sessionStorage|fetch\(|sendBeacon|https?:\/\/|\.click\(\)|html2canvas|domtoimage/)
  assert.match(source, /<svg/)
})


test('images-only package round trips in order through sequential bounded PNG normalization', async t => {
  const { bitmaps, canvases } = graphics(t)
  const pack = packageVisitorPhotos([png(), png(100, 80, 60)])
  assert.equal(pack.size, 20 + 33 + 60)
  const photos = await readVisitorPhotoPackage(pack, 2, 0, () => true)
  assert.deepEqual(bitmaps.map(b => b.blob.size), [33, 60])
  assert.deepEqual(photos.map(b => b.size), [64, 64])
  assert.ok(bitmaps.every(b => b.closed === 1))
  assert.ok(canvases.every(c => !c.width && !c.height))
})

test('package rejects bad version, lengths, trailing bytes, counts and byte overflow before decoding', async t => {
  const { bitmaps } = graphics(t)
  const pack = packageVisitorPhotos([png(), png()])
  const bytes = new Uint8Array(await pack.arrayBuffer())
  const invalid = [pack.slice(0, 19), pack.slice(0, -1), new Blob([pack, 'text']), new Blob([new Uint8Array(VISITOR_PHOTO_PACKAGE_MAX_BYTES + 1)])]
  for (const [offset, value] of [[7, 2], [11, 5], [11, 0], [15, 0], [12, 255]]) {
    const copy = bytes.slice(); copy[offset] = value; invalid.push(new Blob([copy]))
  }
  for (const file of invalid) await assert.rejects(readVisitorPhotoPackage(file, 0, 0, () => true))
  await assert.rejects(readVisitorPhotoPackage(pack, 3, 0, () => true))
  await assert.rejects(readVisitorPhotoPackage(pack, 0, VISITOR_PHOTO_TOTAL_BYTES - 65, () => true))
  assert.throws(() => packageVisitorPhotos([]))
  assert.throws(() => packageVisitorPhotos(Array(5).fill(png())))
  assert.equal(bitmaps.length, 0)
  await assert.rejects(readVisitorPhotoPackage(pack, 0, VISITOR_PHOTO_TOTAL_BYTES - 100, () => true))
  assert.equal(bitmaps.length, 2)
  await assert.rejects(readVisitorPhotoPackage(pack, 0, 0, () => bitmaps.length < 3))
  assert.equal(bitmaps.length, 3, 'cancelled after first decode')
})

function fileEvent(file, isTrusted = true) { return { isTrusted, currentTarget: { files: [file], value: 'selected' } } }

test('wall exports only on request, invalidates stale downloads, and appends imports without capturing', async t => {
  graphics(t)
  let captures = 0
  const c = component({ capture: async () => { captures++; return png() } })
  await c.state.capture()
  c.state.exportPackage({ isTrusted: false })
  assert.equal(c.urls.length, 1)
  c.state.exportPackage({ isTrusted: true })
  const pack = c.urls[1].blob
  const link = key('click', { isTrusted: true, currentTarget: { getAttribute: () => c.urls[1].url } })
  c.state.downloadPackage(link)
  assert.equal(link.prevented, false)
  const input = fileEvent(pack)
  await c.state.importPackage(input)
  assert.equal(input.currentTarget.value, '')
  assert.equal(c.state.photos.value.length, 2)
  assert.equal(captures, 1)
  assert.deepEqual(c.revoked, ['blob:visitor-1'])
  c.state.downloadPackage(link)
  assert.equal(link.prevented, true)
  c.state.exportPackage({ isTrusted: true })
  c.state.close()
  assert.deepEqual(c.revoked.sort(), c.urls.map(u => u.url))
})

test('bad second PNG leaves existing wall intact; late import cannot restore a hidden or closed session', async t => {
  graphics(t)
  const bad = packageVisitorPhotos([png(), new Blob([new Uint8Array(33)], { type: 'image/png' })])
  const c = component()
  await c.state.capture()
  await c.state.importPackage(fileEvent(bad))
  assert.equal(c.state.photos.value.length, 1)
  assert.equal(c.urls.length, 1)
  assert.match(c.state.status.value, /导入失败/)
  for (const stop of ['hidden', 'close', 'unmount', 'unavailable']) {
    const pending = deferred()
    const d = component({ readPackage: () => pending.promise })
    const task = d.state.importPackage(fileEvent(bad))
    await d.state.capture()
    if (stop === 'hidden') d.document.hidden = true
    if (stop === 'close') d.state.close()
    if (stop === 'unmount') d.cleanup[0]()
    if (stop === 'unavailable') d.watchers[0].callback(false)
    pending.resolve([png()])
    await task
    assert.equal(d.urls.length, 0)
    assert.equal(d.state.busy.value, false)
  }
})
