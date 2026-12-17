import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const entryPath = new URL('../src/views/NestView.vue', import.meta.url)
const entrySource = readFileSync(entryPath, 'utf8')
const entrySfc = parse(entrySource, { filename: entryPath.pathname }).descriptor
const entryScript = compileScript(entrySfc, { id: 'nest-route-loading' })
const entryTemplate = compileTemplate({ source: entrySfc.template.content, filename: entryPath.pathname, id: 'nest-route-loading', compilerOptions: { bindingMetadata: entryScript.bindings } })
assert.deepEqual(entryTemplate.errors, [])
const js = ts.transpileModule(entryScript.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const template = ts.transpileModule(entryTemplate.code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

const settleImport = () => new Promise(resolve => setImmediate(resolve))

function routeInstance() {
  const mounted = [], unmounted = [], frames = new Map(), loads = [], focused = []
  let frameId = 0, resolveExperience, rejectExperience, activeElement = null, mainElement = null
  const document = {
    body: {},
    get activeElement() { return activeElement },
    set activeElement(value) { activeElement = value },
    querySelector(selector) { assert.equal(selector, '[data-route-path="/nest"] main'); return mainElement },
  }
  const experienceModule = new Promise((resolve, reject) => { resolveExperience = resolve; rejectExperience = reject })
  const module = { exports: {} }
  vm.runInNewContext(js, {
    module, exports: module.exports, Promise, HTMLElement: class HTMLElement { constructor() { this.isConnected = true } focus(options) { focused.push({ element: this, options }) } }, document,
    requestAnimationFrame(callback) { const id = ++frameId; frames.set(id, callback); return id },
    cancelAnimationFrame(id) { frames.delete(id) },
    require(id) {
      if (id === 'vue') return { ...vue, onMounted: callback => mounted.push(callback), onBeforeUnmount: callback => unmounted.push(callback) }
      if (id === '@/composables/useProfileHome') return { useProfileHome: () => ({ homePath: '/' }) }
      if (id === '@/components/NestExperience.vue') { loads.push(id); return experienceModule }
      throw new Error(`Unexpected route dependency ${id}`)
    },
  })
  const setup = module.exports.default.setup({}, { expose() {} })
  return {
    setup, mounted, unmounted, frames, loads, focused, document,
    setMain: value => { mainElement = value },
    setActive: value => { activeElement = value },
    resolve: () => resolveExperience({ default: { name: 'NestExperience' } }),
    reject: () => rejectExperience(new Error('chunk unavailable')),
    async frame() { const item = frames.entries().next().value; assert.ok(item); frames.delete(item[0]); item[1](16); await Promise.resolve() },
  }
}

test('Nest route compiles as a lightweight shell and defers the heavy experience import', () => {
  assert.match(entrySource, /data-nest-loading-shell/)
  assert.match(entrySource, /requestAnimationFrame\(\(\) => \{[\s\S]*requestAnimationFrame/)
  assert.match(entrySource, /import\('\@\/components\/NestExperience\.vue'\)/)
  assert.doesNotMatch(entrySource, /from ['"]@\/nest\/(?:scene|room-weather|room-atmosphere|enhanced-scene)['"]|from ['"]@\/components\/NestWeatherPreview\.vue['"]/)
  const experience = readFileSync(new URL('../src/components/NestExperience.vue', import.meta.url), 'utf8')
  assert.match(experience, /class="scene-state"/)
  assert.match(experience, /class="nest-controls"/)
})

test('loading copy announces cold-start stages and recoverable route-module failure', () => {
  assert.match(entrySource, /role="status" aria-live="polite"/)
  assert.match(entrySource, /正在载入房间界面，随后准备三维场景/)
  assert.match(entrySource, /role="alert" data-nest-load-error/)
  assert.match(entrySource, /重新加载小窝/)
  assert.match(entrySource, /prefers-reduced-motion: reduce/)
})

test('toolbar labels are visible text inside original targets and do not replace accessible names', () => {
  const experience = readFileSync(new URL('../src/components/NestExperience.vue', import.meta.url), 'utf8')
  for (const label of ['主页', '电台', '音乐', '书架', '还原', '庭院', '长椅', '灯光', '风铃', '饮水', '摇树', '秋千', '电视', '摸猫', '喂猫', '浇水', '添火', '缩小', '放大', '互动']) {
    assert.ok(experience.includes(`>${label}</span>`), label)
  }
  assert.match(experience, /\.nest-controls \.nest-icon, \.nest-top \.nest-icon \{[^}]*grid-template-rows: 18px 14px/)
  assert.match(experience, /\.nest-icon \{[^}]*flex: 0 0 44px/s)
  assert.match(experience, /class="tool-label" aria-hidden="true">\{\{ state\.lying \? '起身' : '躺下' \}\}/)
  assert.match(experience, /\.tool-label \{ display: block/)
  assert.match(experience, /@media \(max-width: 400px\) \{[^}]*grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\); grid-template-areas: "start tools" "heading heading"/)
  assert.match(experience, /\.nest-heading \{ grid-area: heading; min-width: 0; \}/)
  assert.match(experience, /\.nest-stage \{ top: calc\(max\(22px, env\(safe-area-inset-top\)\) \+ 124px\); \}/)
  assert.match(experience, /@media \(max-width: 400px\) and \(max-height: 650px\) \{\s*\.nest-stage \{ top: calc\(max\(12px, env\(safe-area-inset-top\)\) \+ 124px\); \}/)
  assert.doesNotMatch(experience, /actions-touch-label/)
})


test('cold route paints the accessible shell for two frames before importing the scene experience', async () => {
  const f = routeInstance()
  f.setMain(null)
  f.mounted.forEach(callback => callback())
  assert.equal(f.setup.Experience.value, null)
  assert.equal(f.loads.length, 0)
  await f.frame()
  assert.equal(f.loads.length, 0)
  await f.frame()
  assert.deepEqual(f.loads, ['@/components/NestExperience.vue'])
  assert.equal(f.setup.Experience.value, null)
  f.resolve(); await settleImport()
  assert.equal(f.setup.Experience.value.name, 'NestExperience')
  assert.equal(f.frames.size, 1, 'experience focus waits for the next rendered frame')
  const target = { id: '', tabIndex: 0, focused: null, focus(options) { this.focused = options; f.setActive(this) } }
  f.setMain(target)
  await f.frame()
  assert.equal(target.id, 'main-content')
  assert.equal(target.tabIndex, -1)
  assert.equal(target.focused.preventScroll, true)
  f.unmounted.forEach(callback => callback())
  assert.equal(f.setup.Experience.value, null)
})

test('route import failure is recoverable and stale unmounted imports cannot replace the shell', async () => {
  const failure = routeInstance()
  failure.mounted.forEach(callback => callback())
  await failure.frame(); await failure.frame(); failure.reject()
  await settleImport()
  assert.equal(failure.setup.failed.value, true)
  failure.setup.prepare()
  assert.equal(failure.setup.failed.value, false)
  const stale = routeInstance()
  stale.mounted.forEach(callback => callback())
  await stale.frame(); await stale.frame()
  stale.unmounted.forEach(callback => callback())
  stale.resolve(); await settleImport()
  assert.equal(stale.setup.Experience.value, null)
})
