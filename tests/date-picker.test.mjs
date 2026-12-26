import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { renderToString } from 'vue/server-renderer'

const filename = 'DatePicker.vue'
const source = readFileSync(new URL('../src/components/DatePicker.vue', import.meta.url), 'utf8')
const compiled = compileScript(parse(source).descriptor, { id: filename, inlineTemplate: true })
const script = ts.transpileModule(compiled.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const module = { exports: {} }
vm.runInNewContext(script, { module, exports: module.exports, require: () => vue })
const DatePicker = module.exports.default

test('date fields rendered together have unique IDs and preserve explicit IDs and labels', async () => {
  const html = await renderToString(vue.createSSRApp({
    render: () => vue.h('form', [
      vue.h(DatePicker, { modelValue: '2026-12-12', label: 'Departure date' }),
      vue.h(DatePicker, { modelValue: '2026-12-13', label: 'Return date' }),
      vue.h(DatePicker, { modelValue: '', id: 'arrival-date', label: 'Arrival date' }),
    ]),
  }))
  const fields = [...html.matchAll(/<input\b[^>]*>/g)].map(([tag]) => ({
    id: tag.match(/\bid="([^"]+)"/)?.[1],
    label: tag.match(/\baria-label="([^"]+)"/)?.[1],
    value: tag.match(/\bvalue="([^"]*)"/)?.[1] ?? '',
  }))
  assert.equal(fields.length, 3)
  assert.ok(fields.every(field => field.id))
  assert.equal(new Set(fields.map(field => field.id)).size, fields.length)
  assert.deepEqual(fields.map(field => field.label), ['Departure date', 'Return date', 'Arrival date'])
  assert.deepEqual(fields.map(field => field.value), ['2026-12-12', '2026-12-13', ''])
  assert.equal(fields[2].id, 'arrival-date')
})

test('year zero is rendered as a valid calendar date', async () => {
  const html = await renderToString(vue.createSSRApp({
    render: () => vue.h(DatePicker, { modelValue: '0000-01-01', label: 'Year zero date' }),
  }))

  assert.match(html, /<span class="dp-display">0 年 1 月 1 日<\/span>/)
})
