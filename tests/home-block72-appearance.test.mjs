import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'

const source = readFileSync(new URL('../src/lib/home-appearance.ts', import.meta.url), 'utf8')
const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const module = { exports: {} }
new Function('module', 'exports', output)(module, module.exports)
const appearance = module.exports
const view = readFileSync(new URL('../src/views/HomeView.vue', import.meta.url), 'utf8')
const defaults = ['Blog', 'Love', 'Todos', 'Subhub']

test('home appearance restores only configured profile shortcuts and deduplicates stale storage', () => {
  const loaded = appearance.readHomeAppearance(JSON.stringify({ theme: 'autumn', order: ['Love', 'unknown', 'Love', 'Blog'] }), defaults)
  assert.deepEqual(Array.from(loaded.order), ['Love', 'Blog', 'Todos', 'Subhub'])
  assert.equal(loaded.theme, 'autumn')
  for (const raw of [null, '{', 'x'.repeat(2049), JSON.stringify({ theme: '__proto__', order: [null, 4] })]) {
    assert.deepEqual(appearance.readHomeAppearance(raw, defaults), { theme: 'original', order: defaults })
  }
})

test('home appearance export is allowlisted and shortcut ordering swaps one adjacent configured tile', () => {
  const encoded = appearance.encodeHomeAppearance({ theme: 'festive', order: ['Love', 'foreign://secret'] }, defaults)
  assert.deepEqual(JSON.parse(encoded), { theme: 'festive', order: ['Love', 'Blog', 'Todos', 'Subhub'] })
  assert.deepEqual(appearance.moveHomeShortcut(defaults, 0, 1), ['Love', 'Blog', 'Todos', 'Subhub'])
  assert.deepEqual(appearance.moveHomeShortcut(defaults, 0, -1), defaults)
  assert.deepEqual(appearance.moveHomeShortcut(defaults, 99, 1), defaults)
})

test('manual home atmosphere is visible and scoped without calendar or background mutation', () => {
  const { descriptor, errors } = parse(view)
  assert.deepEqual(errors, [])
  assert.deepEqual(compileTemplate({ source: descriptor.template.content, filename: 'HomeView.vue', id: 'block72-appearance' }).errors, [])
  compileScript(descriptor, { id: 'block72-appearance' })
  assert.match(view, /:data-atmosphere="atmosphere"/)
  for (const key of ['spring', 'summer', 'autumn', 'winter', 'festive']) {
    assert.match(view, new RegExp(`data-atmosphere=['\"]${key}['\"]`))
  }
  assert.match(view, /恢复默认顺序与氛围/)
  assert.match(view, /data-page-loading="changingProfile"/)
  assert.doesNotMatch(view, /setInterval|Date\.now\(\).*atmosphere|Backdrop\.vue/)
})
