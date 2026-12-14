import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const source = read('src/components/HomeCountdown.vue')
const descriptor = parse(source).descriptor
const transpile = text => ts.transpileModule(text, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const helperCode = transpile(read('src/lib/home-countdown.ts'))
const componentCode = transpile(compileScript(descriptor, { id: 'home-stage9-countdown', inlineTemplate: true }).content)
const helperModule = { exports: {} }
vm.runInNewContext(helperCode, { module: helperModule, exports: helperModule.exports })
const { parseHomeCountdownTarget, normalizeHomeCountdown, getHomeCountdownRemaining } = helperModule.exports
const target = '2030-01-02T03:04:05Z'
const targetMs = Date.parse(target)
const plain = value => JSON.parse(JSON.stringify(value))

// Mount the compiled SFC with Vue's real renderer/lifecycle/watchers and a tiny in-memory host.
function mount({ countdown, hidden = false, active, now = targetMs - 90_000 } = {}) {
  const config = vue.reactive(countdown === undefined ? {} : { countdown })
  const props = vue.reactive(active === undefined ? {} : { active })
  const timers = new Map()
  const listeners = new Set()
  let clock = now
  let nextTimer = 0
  let lastCallback
  const document = {
    hidden,
    addEventListener(name, callback) { assert.equal(name, 'visibilitychange'); listeners.add(callback) },
    removeEventListener(name, callback) { assert.equal(name, 'visibilitychange'); listeners.delete(callback) },
  }
  const module = { exports: {} }
  vm.runInNewContext(componentCode, {
    module, exports: module.exports, document,
    Date: class extends Date { static now() { return clock } },
    window: {
      setTimeout(callback, delay) {
        lastCallback = callback
        timers.set(++nextTimer, { callback, delay })
        return nextTimer
      },
      clearTimeout(id) { timers.delete(id) },
    },
    require(id) {
      if (id === 'vue') return vue
      if (id === '@/composables/useSiteConfig') return { useSiteConfig: () => config }
      if (id === '@/lib/home-countdown') return helperModule.exports
      throw new Error(`Unexpected import ${id}`)
    },
  })
  const node = (kind, text = '') => ({ kind, text, children: [], props: {}, parent: null })
  const renderer = vue.createRenderer({
    createElement: tag => node(tag), createText: text => node('text', text), createComment: text => node('comment', text),
    setText: (item, text) => { item.text = text },
    setElementText: (item, text) => { item.text = text; item.children = [] },
    parentNode: item => item.parent,
    nextSibling: item => item.parent?.children[item.parent.children.indexOf(item) + 1] ?? null,
    patchProp: (item, key, _old, value) => { item.props[key] = value },
    insert(item, parent, anchor = null) {
      if (item.parent) item.parent.children.splice(item.parent.children.indexOf(item), 1)
      const index = anchor ? parent.children.indexOf(anchor) : parent.children.length
      parent.children.splice(index, 0, item)
      item.parent = parent
    },
    remove(item) {
      if (item.parent) item.parent.children.splice(item.parent.children.indexOf(item), 1)
      item.parent = null
    },
  })
  const root = node('root')
  const app = renderer.createApp({ render: () => vue.h(module.exports.default, props) })
  app.mount(root)
  const text = item => item.kind === 'comment' ? '' : item.text + item.children.map(text).join('')
  return {
    config, props, timers, listeners, root,
    text: () => text(root),
    setNow(value) { clock = value },
    visibility(value) { document.hidden = value; for (const callback of [...listeners]) callback() },
    tick() {
      assert.equal(timers.size, 1)
      const [id, timer] = [...timers][0]
      timers.delete(id)
      clock += timer.delay
      timer.callback()
    },
    staleCallback: () => lastCallback?.(),
    unmount: () => app.unmount(),
  }
}

test('strict timestamp validation accepts real leap dates and explicit timezone-equivalent instants', () => {
  for (const value of ['2030-01-02T11:04:05+08:00', '2030-01-01T22:04:05-05:00', target]) {
    assert.equal(parseHomeCountdownTarget(value), targetMs)
  }
  for (const value of ['2000-02-29T00:00:00Z', '2028-02-29T23:59:59.123+14:00', '2030-01-02T03:04:05.1+00:00', '0001-01-01T00:00:00Z']) {
    assert.equal(parseHomeCountdownTarget(value), Date.parse(value))
  }
})

test('strict timestamp validation rejects missing timezone, rollover dates, malformed fields and unknown offsets', () => {
  const invalid = [undefined, null, 123, {}, '', '2030-01-02', '2030-01-02T03:04:05',
    '2030-02-29T00:00:00Z', '1900-02-29T00:00:00Z', '2030-02-30T00:00:00Z', '2030-04-31T00:00:00Z',
    '0000-01-01T00:00:00Z', '2030-00-01T00:00:00Z', '2030-13-01T00:00:00Z', '2030-01-00T00:00:00Z',
    '2030-01-32T00:00:00Z', '2030-01-01T24:00:00Z', '2030-01-01T23:60:00Z', '2030-01-01T23:59:60Z',
    '2030-01-01T00:00:00+14:01', '2030-01-01T00:00:00-15:00', '2030-01-01T00:00:00+08:60',
    '2030-01-01T00:00:00-00:00', '2030-01-01T00:00:00+0800', '2030-1-01T00:00:00Z',
    '2030-01-01 00:00:00Z', ' 2030-01-01T00:00:00Z', '2030-01-01T00:00:00Z\n',
    '2030-01-01T00:00:00.1234Z', '2030-01-01T00:00Z']
  for (const value of invalid) assert.equal(parseHomeCountdownTarget(value), null, String(value))
})

test('config requires an explicit title and target; helper splits time and clamps reached values', () => {
  for (const value of [undefined, null, {}, { title: ' ', target }, { title: '出发', target: '2030-02-30T00:00:00Z' }]) {
    assert.equal(normalizeHomeCountdown(value), null)
  }
  assert.deepEqual(plain(normalizeHomeCountdown({ title: ' 出发 ', target })), { title: '出发', target, targetMs })
  assert.deepEqual(plain(getHomeCountdownRemaining(targetMs, targetMs - 183_845_000)), {
    days: 2, hours: 3, minutes: 4, seconds: 5, reached: false,
  })
  assert.equal(getHomeCountdownRemaining(targetMs, targetMs - 1).seconds, 1)
  assert.equal(getHomeCountdownRemaining(targetMs, targetMs - 1).reached, false)
  for (const now of [targetMs, targetMs + 1, targetMs + 999_000]) {
    assert.deepEqual(plain(getHomeCountdownRemaining(targetMs, now)), { days: 0, hours: 0, minutes: 0, seconds: 0, reached: true })
  }
  assert.equal(getHomeCountdownRemaining(NaN, targetMs), null)
  assert.equal(getHomeCountdownRemaining(targetMs, Infinity), null)
})

test('compiled SFC shows honest unconfigured/invalid states and starts no timer', () => {
  for (const countdown of [undefined, { title: '测试', target: '2030-02-30T00:00:00Z' }]) {
    const h = mount({ countdown })
    assert.match(h.text(), countdown ? /配置无效/ : /尚未设置公开倒计时/)
    assert.equal(h.timers.size, 0)
    h.unmount()
    assert.equal(h.listeners.size, 0)
  }
})

test('compiled SFC ticks while visible, pauses when hidden and immediately recalculates after clock changes', async () => {
  const h = mount({ countdown: { title: '公开计划', target } })
  try {
    assert.match(h.text(), /公开计划/)
    assert.match(h.text(), /1 分 30 秒/)
    assert.equal(h.timers.size, 1)
    h.tick()
    await vue.nextTick()
    assert.match(h.text(), /1 分 29 秒/)
    h.visibility(true)
    assert.equal(h.timers.size, 0)
    h.setNow(targetMs - 1000)
    h.visibility(false)
    await vue.nextTick()
    assert.match(h.text(), /0 分 1 秒/)
    assert.equal(h.timers.size, 1)
    h.tick()
    await vue.nextTick()
    assert.match(h.text(), /目标时间已到/)
    assert.equal(h.timers.size, 0)
    h.setNow(targetMs - 5000)
    h.visibility(false)
    await vue.nextTick()
    assert.match(h.text(), /0 分 5 秒/)
    assert.equal(h.timers.size, 1)
  } finally { h.unmount() }
  assert.equal(h.timers.size, 0)
  assert.equal(h.listeners.size, 0)
  h.staleCallback()
  assert.equal(h.timers.size, 0)
})

test('hidden mount, active pause/resume, target replacement and removal manage exactly one timer', async () => {
  const h = mount({ countdown: { title: '公开计划', target }, hidden: true })
  try {
    assert.equal(h.timers.size, 0)
    h.visibility(false)
    assert.equal(h.timers.size, 1)
    h.props.active = false
    await vue.nextTick()
    assert.equal(h.timers.size, 0)
    h.setNow(targetMs - 20_000)
    h.props.active = true
    await vue.nextTick()
    assert.match(h.text(), /0 分 20 秒/)
    assert.equal(h.timers.size, 1)
    h.config.countdown = { title: '已经到达', target: '2020-01-01T00:00:00Z' }
    await vue.nextTick()
    assert.match(h.text(), /已经到达/)
    assert.match(h.text(), /目标时间已到/)
    assert.equal(h.timers.size, 0)
    h.config.countdown = { title: '公开计划', target }
    await vue.nextTick()
    assert.equal(h.timers.size, 1)
    delete h.config.countdown
    await vue.nextTick()
    assert.match(h.text(), /尚未设置公开倒计时/)
    assert.equal(h.timers.size, 0)
  } finally { h.unmount() }
})

test('fractional final second reaches on time; mounted output avoids live announcements and side effects', async () => {
  const h = mount({ countdown: { title: '<img src=x>', target }, now: targetMs - 250 })
  try {
    assert.equal([...h.timers.values()][0].delay, 250)
    const elements = item => [item, ...item.children.flatMap(elements)]
    const nodes = elements(h.root)
    assert.equal(nodes.find(item => item.kind === 'h2').text, '<img src=x>')
    assert.equal(nodes.find(item => item.kind === 'section').props['aria-labelledby'], nodes.find(item => item.kind === 'h2').props.id)
    assert.equal(nodes.find(item => item.kind === 'time').props.datetime, target)
    assert.ok(nodes.some(item => item.props['aria-live'] === 'off'))
    assert.ok(nodes.every(item => !['status', 'alert', 'timer'].includes(item.props.role)))
    h.tick()
    await vue.nextTick()
    assert.match(h.text(), /目标时间已到/)
    assert.equal(h.timers.size, 0)
  } finally { h.unmount() }
  assert.doesNotMatch(source, /fetch\(|fetchJson|localStorage|sessionStorage|Authorization|v-html/)
  assert.match(descriptor.styles[0].content, /@media print\s*\{\s*\.home-countdown\s*\{ display: none;/)
  assert.match(descriptor.styles[0].content, /prefers-reduced-motion: reduce/)
  assert.match(descriptor.styles[0].content, /overflow-wrap: anywhere/)
})
