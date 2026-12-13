import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { renderToString } from 'vue/server-renderer'
import * as lane13 from '../src/nest/cat-diary-lane13.ts'
import { sampleCatDiary } from '../src/nest/cat-diary.ts'
import { sampleCatRoutine } from '../src/nest/cat-routine.ts'

const local = (month = 12, day = 12, hour = 12, minute = 0, year = 2026) => new Date(year, month - 1, day, hour, minute)
const filename = new URL('../src/components/NestCatDiaryLane13.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const parsed = parse(source, { filename: filename.pathname })
assert.deepEqual(parsed.errors, [])
const compiled = compileScript(parsed.descriptor, { id: 'cat-diary-lane13-test', inlineTemplate: true })
const code = ts.transpileModule(compiled.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const module = { exports: {} }
vm.runInNewContext(code, { Date, module, exports: module.exports, require(id) {
  if (id === 'vue') return vue
  assert.equal(id, '@/nest/cat-diary-lane13')
  return lane13
} })
const NestCatDiaryLane13 = module.exports.default
const renderCard = props => renderToString(vue.createSSRApp({ render: () => vue.h(NestCatDiaryLane13, props) }))

test('lane13 selector is authored, deterministic, immutable, and distinct from visit history', () => {
  const date = local(4, 18, 8, 20)
  const before = date.getTime()
  const first = lane13.sampleCatDiaryLane13(date, 'notice')
  const again = lane13.sampleCatDiaryLane13(date, 'notice')
  assert.deepEqual(first, again)
  assert.equal(date.getTime(), before)
  assert.ok(first)
  assert.equal(first.id, '2026-04-18:440:notice')
  assert.equal(first.activity, sampleCatRoutine(date).activity)
  assert.equal(first.chapter, 'notice')
  assert.equal(first.paragraphs.length, 2)
  assert.ok(Object.isFrozen(first))
  assert.ok(Object.isFrozen(first.paragraphs))
  assert.throws(() => first.paragraphs.push('history'), TypeError)
  assert.notEqual(lane13.sampleCatDiaryLane13(date, 'notice').title, lane13.sampleCatDiaryLane13(date, 'try').title)
  assert.doesNotMatch(JSON.stringify(first), /revision|care|interaction|history|health|private|token/)
})

test('lane13 chapters are a fixed allowlist and do not derive progress from any input', () => {
  assert.deepEqual(lane13.CAT_DIARY_LANE13_CHAPTERS.map(item => item.id), ['notice', 'try', 'settle'])
  for (const unknown of [null, '', 'cat', 'notice ', {}, 1]) {
    assert.equal(lane13.sampleCatDiaryLane13(local(), unknown), null)
  }
  const date = local(7, 3, 23, 59)
  const pages = lane13.CAT_DIARY_LANE13_CHAPTERS.map(item => lane13.sampleCatDiaryLane13(date, item.id))
  assert.deepEqual(pages.map(page => page.chapter), ['notice', 'try', 'settle'])
  assert.deepEqual(pages.map(page => page.dateKey), ['2026-07-03', '2026-07-03', '2026-07-03'])
  assert.notDeepEqual(pages[0].paragraphs, pages[1].paragraphs)
  assert.equal(lane13.sampleCatDiaryLane13(date, 'settle').weatherLabel.includes('非实时天气'), true)
  assert.equal(lane13.sampleCatDiaryLane13(new Date(NaN), 'notice'), null)
})

test('lane13 follows the existing local date and offline season frame across all months', () => {
  for (let month = 1; month <= 12; month++) {
    const date = local(month, 9, 12)
    const page = lane13.sampleCatDiaryLane13(date, 'notice')
    const diary = sampleCatDiary(date)
    assert.ok(page && diary)
    assert.equal(page.dateKey, diary.dateKey)
    assert.equal(page.timeLabel, diary.current.timeLabel)
    assert.equal(page.isDay, diary.current.isDay)
    assert.equal(page.activity, diary.current.activity)
    assert.equal(page.season, diary.season)
    assert.equal(page.weatherLabel, diary.weatherLabel)
    assert.match(page.paragraphs[1], /本地月份选出的/)
  }
})

test('compiled lane13 card renders honest fiction copy and exactly three native chapter buttons', async () => {
  const html = await renderCard({ date: local() })
  assert.match(html, /麦麦的成长小笺/)
  assert.match(html, /原创虚构续篇/)
  assert.match(html, /不是 AI 生成或私密手账/)
  assert.match(html, /不代表真实成长、健康、访问或互动历史/)
  assert.match(html, /非实时天气/)
  assert.equal([...html.matchAll(/<button/g)].length, 3)
  assert.equal([...html.matchAll(/aria-pressed="true"/g)].length, 1)
  assert.match(html, /选择故事章节/)
  assert.match(html, /当前章节的虚构成长故事/)
})

test('compiled lane13 card has unique accessible associations and quiet invalid-date fallback', async () => {
  const html = await renderToString(vue.createSSRApp({ render: () => vue.h('div', [
    vue.h(NestCatDiaryLane13, { date: local() }),
    vue.h(NestCatDiaryLane13, { date: local() }),
  ]) }))
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1])
  const labels = [...html.matchAll(/aria-(?:labelledby|describedby)="([^"]+)"/g)].map(match => match[1])
  assert.equal(ids.length, 4)
  assert.equal(new Set(ids).size, 4)
  assert.deepEqual(labels.sort(), ids.sort())
  const empty = await renderCard({ date: new Date(NaN) })
  assert.match(empty, /暂时无法读取本地日期/)
  assert.doesNotMatch(empty, /<time|<article|NaN/)
})

test('lane13 sources contain no clocks, persistence, networking, scene callbacks, or dynamic HTML', () => {
  assert.doesNotMatch(source, /onMounted|onUnmounted|setInterval|setTimeout|requestAnimationFrame|localStorage|sessionStorage|fetch\(|sendBeacon|Math\.random|Date\.now|new Date\(|defineEmits|v-html/)
  assert.match(source, /min-height: 44px/)
  assert.match(source, /button\[aria-pressed="true"\]/)
})
