import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'

const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const helperSource = source('src/lib/home-appearance.ts')
const output = ts.transpileModule(helperSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const module = { exports: {} }
new Function('module', 'exports', output)(module, module.exports)
const appearance = module.exports
const view = source('src/components/HomeManagementPanel.vue')
const publicHome = source('src/views/HomeView.vue')

test('home appearance restores only configured profile shortcuts and deduplicates stale storage', () => {
  const defaults = ['Blog', 'Love', 'Todos', 'Subhub']
  const loaded = appearance.readHomeAppearance(JSON.stringify({ theme: 'autumn', order: ['Love', 'unknown', 'Love', 'Blog'] }), defaults)
  assert.deepEqual(Array.from(loaded.order), ['Love', 'Blog', 'Todos', 'Subhub'])
  assert.equal(loaded.theme, 'autumn')
  for (const raw of [null, '{', 'x'.repeat(2049), JSON.stringify({ theme: '__proto__', order: [null, 4] })]) assert.deepEqual(appearance.readHomeAppearance(raw, defaults), { theme: 'original', order: defaults })
})

test('owner can edit browser-local appearance and site order but visitors only consume saved presentation', () => {
  const { descriptor, errors } = parse(view)
  assert.deepEqual(errors, [])
  assert.deepEqual(compileTemplate({ source: descriptor.template.content, filename: 'HomeManagementPanel.vue', id: 'block72-appearance' }).errors, [])
  compileScript(descriptor, { id: 'block72-appearance' })
  assert.match(view, /data-atmosphere="atmosphere"/)
  for (const key of ['spring', 'summer', 'autumn', 'winter', 'festive']) assert.ok(view.includes(`.home-management[data-atmosphere='${key}']`))
  assert.match(view, /恢复默认顺序与氛围/)
  assert.match(view, /window\.localStorage\.setItem\(appearanceKey\.value/)
  assert.match(publicHome, /:data-atmosphere="atmosphere"/)
  assert.match(publicHome, /readHomeAppearance\(window\.localStorage\.getItem\(key\), names\)/)
  assert.doesNotMatch(publicHome, /encodeHomeAppearance|saveAppearance|本机外观|快捷入口顺序/)
  assert.match(publicHome, /data-page-loading="changingProfile"/)
  assert.doesNotMatch(publicHome, /setInterval|Date\.now\(\).*atmosphere|Backdrop\.vue/)
})
