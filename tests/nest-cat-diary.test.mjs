import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { renderToString } from 'vue/server-renderer'
import * as diary from '../src/nest/cat-diary.ts'
import { sampleCatRoutine } from '../src/nest/cat-routine.ts'
import { isDaytime } from '../src/nest/garden-time.ts'
import { sampleRoomWeather } from '../src/nest/room-weather.ts'

const local = (month = 12, day = 12, hour = 12, minute = 0, year = 2026) => new Date(year, month - 1, day, hour, minute)
const filename = new URL('../src/components/NestCatDiary.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const parsed = parse(source, { filename: filename.pathname })
assert.deepEqual(parsed.errors, [])
// inlineTemplate compiles and executes the actual setup AND template together.
const compiled = compileScript(parsed.descriptor, { id: 'cat-diary-test', inlineTemplate: true })
const code = ts.transpileModule(compiled.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const module = { exports: {} }
vm.runInNewContext(code, { Date, module, exports: module.exports, require(id) {
  if (id === 'vue') return vue
  assert.equal(id, '@/nest/cat-diary')
  return diary
} })
const NestCatDiary = module.exports.default
const renderCard = props => renderToString(vue.createSSRApp({ render: () => vue.h(NestCatDiary, props) }))

test('authored stories are deterministic, fresh outputs and do not mutate caller Date', () => {
  const date = local(), time = date.getTime()
  const first = diary.sampleCatDiary(date)
  assert.deepEqual(first, diary.sampleCatDiary(date))
  first.earlier.pop()
  assert.equal(diary.sampleCatDiary(date).earlier.length, 3)
  assert.equal(date.getTime(), time)
  assert.equal(first.dateKey, '2026-12-12')
  assert.ok(first.current.title.length > 0 && first.current.text.length > 30)
})

test('all minute boundaries agree with shared routine and daylight samplers', () => {
  for (let minute = 0; minute < 1440; minute++) {
    const date = local(12, 12, Math.floor(minute / 60), minute % 60)
    const day = diary.sampleCatDiary(date)
    assert.equal(day.current.activity, sampleCatRoutine(date).activity, `routine at ${minute}`)
    assert.equal(day.current.isDay, isDaytime(date), `daylight at ${minute}`)
    assert.ok(day.current.startMinute <= minute)
    assert.ok(day.earlier.length <= diary.MAX_CAT_DIARY_EARLIER_ENTRIES)
    assert.ok(day.earlier.every(entry => entry.startMinute < day.current.startMinute && entry.id.startsWith(day.dateKey)))
    assert.equal(new Set([...day.earlier, day.current].map(entry => entry.id)).size, day.earlier.length + 1)
    for (let index = 1; index < day.earlier.length; index++) {
      assert.ok(day.earlier[index - 1].startMinute < day.earlier[index].startMinute)
    }
  }
})

test('same slot stays stable and authored daily variation changes on adjacent dates', () => {
  assert.deepEqual(diary.sampleCatDiary(local(12, 12, 12)), diary.sampleCatDiary(local(12, 12, 15, 59)))
  const titles = [12, 13, 14].map(day => diary.sampleCatDiary(local(12, day)).current.title)
  assert.equal(new Set(titles).size, 3)
  assert.notEqual(diary.sampleCatDiary(local(12, 12, 6, 59)).current.id, diary.sampleCatDiary(local(12, 12, 7)).current.id)
  assert.equal(diary.sampleCatDiary(local(12, 12, 18, 59)).current.isDay, true)
  assert.equal(diary.sampleCatDiary(local(12, 12, 19)).current.isDay, false)
})

test('all twelve local months reuse offline weather, including seasonal rollover', () => {
  for (let month = 1; month <= 12; month++) {
    const day = diary.sampleCatDiary(local(month))
    const weather = sampleRoomWeather(local(month))
    assert.equal(day.season, weather.season)
    assert.equal(day.weather, weather.kind)
    assert.equal(day.weatherLabel, weather.label)
    assert.match(day.weatherLabel, /非实时天气/)
    assert.match(day.current.text, /月份插画/)
  }
  assert.equal(diary.sampleCatDiary(local(2, 28, 23, 59)).season, 'winter')
  assert.equal(diary.sampleCatDiary(local(3, 1, 0)).season, 'spring')
})

test('midnight, month, leap-day and year rollovers have no previous-day entries', () => {
  for (const date of [local(1, 1, 0, 0, 2027), local(3, 1, 0), local(2, 29, 0, 0, 2028)]) {
    const before = diary.sampleCatDiary(new Date(date.getTime() - 60_000))
    const after = diary.sampleCatDiary(date)
    assert.notEqual(before.dateKey, after.dateKey)
    assert.deepEqual(after.earlier, [])
    assert.equal(after.current.startMinute, 0)
    assert.ok(after.current.id.startsWith(after.dateKey))
  }
  assert.equal(diary.sampleCatDiary(local(2, 29, 0, 0, 2028)).dateKey, '2028-02-29')
})

test('invalid dates return null rather than inventing current time or weather', () => {
  assert.equal(diary.sampleCatDiary(new Date(NaN)), null)
  assert.equal(diary.sampleCatDiary(new Date(8.65e15)), null)
})

test('local dates stay local in opposing timezones and daylight-saving transitions', () => {
  const helper = new URL('../src/nest/cat-diary.ts', import.meta.url).href
  const script = `import { sampleCatDiary } from ${JSON.stringify(helper)};
    const dates = [new Date(2026, 0, 1, 0, 5), new Date(2026, 11, 31, 23, 55), new Date(2026, 2, 8, 3, 5), new Date(2026, 10, 1, 1, 30)];
    console.log(JSON.stringify(dates.map(date => { const day = sampleCatDiary(date); return [day.dateKey, day.current.startMinute, day.earlier.length] })));`
  for (const TZ of ['Pacific/Kiritimati', 'America/Los_Angeles']) {
    const result = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      env: { ...process.env, TZ }, encoding: 'utf8',
    }))
    assert.deepEqual(result, [['2026-01-01', 0, 0], ['2026-12-31', 1320, 3], ['2026-03-08', 0, 0], ['2026-11-01', 0, 0]])
  }
})

test('actual compiled card renders current and bounded earlier stories with honest labels', async () => {
  const html = await renderCard({ date: local() })
  const sample = diary.sampleCatDiary(local())
  assert.ok(html.includes(sample.current.title))
  assert.ok(html.includes(sample.current.text))
  assert.match(html, /原创虚构小故事/)
  assert.match(html, /不是场景行为记录、AI 生成或私密手账/)
  assert.match(html, /非实时天气/)
  assert.match(html, /不是访问或互动历史/)
  assert.match(html, /<time datetime="2026-12-12">/)
  assert.equal([...html.matchAll(/<li>/g)].length, 3)
  assert.match(html, /<summary>今天更早的故事（3 段）<\/summary>/)
  assert.match(html, /<details>/)
  assert.doesNotMatch(html, /<details open|aria-live/)
})

test('earlier stories can be omitted and midnight has no redundant disclosure', async () => {
  for (const props of [{ date: local(), showEarlier: false }, { date: local(12, 12, 0) }]) {
    const html = await renderCard(props)
    assert.doesNotMatch(html, /<details|<summary|<li>/)
    assert.match(html, /当前时段的虚构小故事/)
  }
})

test('invalid-date card renders a quiet fallback and no fabricated story/date', async () => {
  const html = await renderCard({ date: new Date(NaN) })
  assert.match(html, /暂时无法读取本地日期/)
  assert.doesNotMatch(html, /<time|<article|<details|NaN/)
})

test('multiple actual cards use unique heading and description associations', async () => {
  const html = await renderToString(vue.createSSRApp({ render: () => vue.h('div', [
    vue.h(NestCatDiary, { date: local() }), vue.h(NestCatDiary, { date: local() }),
  ]) }))
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1])
  assert.equal(ids.length, 4)
  assert.equal(new Set(ids).size, 4)
  const labels = [...html.matchAll(/aria-(?:labelledby|describedby)="([^"]+)"/g)].map(match => match[1])
  assert.deepEqual(labels.sort(), ids.sort())
})

// Minimal host renderer exercises updates and real compiled native handlers without
// adding a DOM dependency or starting a browser/scene.
function mountCard() {
  const element = (type, text = '') => ({ type, text, children: [], props: {}, parent: null })
  const renderer = vue.createRenderer({
    createElement: element, createText: text => element('#text', text), createComment: text => element('#comment', text),
    setText(node, text) { node.text = text },
    setElementText(node, text) { node.text = text; node.children = [] },
    patchProp(node, key, _previous, next) { node.props[key] = next },
    parentNode: node => node.parent,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    insert(node, parent, anchor = null) {
      if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, node)
      node.parent = parent
    },
    remove(node) { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null },
  })
  const date = vue.shallowRef(local())
  const root = element('root')
  const app = renderer.createApp({ render: () => vue.h(NestCatDiary, { date: date.value }) })
  app.mount(root)
  function find(type, node = root) { return node.type === type ? node : node.children.map(child => find(type, child)).find(Boolean) }
  return { app, date, find }
}

test('actual compiled card reacts to caller dates, recovers from invalid dates and resets details on rollover', async () => {
  const mounted = mountCard()
  try {
    const first = mounted.find('details')
    mounted.date.value = local(12, 13)
    await vue.nextTick()
    assert.notEqual(mounted.find('details'), first)
    assert.equal(mounted.find('time').props.datetime, '2026-12-13')
    mounted.date.value = new Date(NaN)
    await vue.nextTick()
    assert.equal(mounted.find('article'), undefined)
    mounted.date.value = local(1, 1, 0, 0, 2027)
    await vue.nextTick()
    assert.equal(mounted.find('time').props.datetime, '2027-01-01')
    assert.ok(mounted.find('article'))
    assert.equal(mounted.find('details'), undefined)
  } finally { mounted.app.unmount() }
})

test('card keyboard handlers isolate room shortcuts without preventing native disclosure', () => {
  const mounted = mountCard()
  try {
    for (const handler of ['onKeydown', 'onKeyup']) {
      let stopped = false, prevented = false
      mounted.find('section').props[handler]({ key: ' ', stopPropagation() { stopped = true }, preventDefault() { prevented = true } })
      assert.equal(stopped, true)
      assert.equal(prevented, false)
    }
  } finally { mounted.app.unmount() }
})

test('card stays compact, native and motion-independent with no persistence or side effects', () => {
  const helper = readFileSync(new URL('../src/nest/cat-diary.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(source + helper, /setInterval|setTimeout|requestAnimationFrame|localStorage|sessionStorage|fetch\(|sendBeacon|Math\.random|Date\.now|new Date\(\)/)
  assert.doesNotMatch(source, /v-html|Teleport|onMounted|onUnmounted|animation:|transition:/)
  assert.match(parsed.descriptor.styles[0].content, /min-width: 0/)
  assert.match(parsed.descriptor.styles[0].content, /overflow-wrap: anywhere/)
  assert.match(parsed.descriptor.styles[0].content, /min-height: 44px/)
  assert.match(parsed.descriptor.styles[0].content, /summary:focus-visible/)
})
