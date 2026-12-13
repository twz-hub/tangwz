import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import { baseParse } from '@vue/compiler-dom'
import postcss from 'postcss'
import ts from 'typescript'
import * as vue from 'vue'

const components = Object.fromEntries([
  ['hero', 'src/components/HeroCard.vue'],
  ['home', 'src/views/HomeView.vue'],
  ['sites', 'src/components/SiteList.vue'],
  ['backdrop', 'src/components/Backdrop.vue'],
].map(([name, path]) => {
  const { descriptor, errors } = parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'))
  assert.deepEqual(errors, [])
  return [name, {
    descriptor,
    template: baseParse(descriptor.template.content),
    css: postcss.parse(descriptor.styles.map(style => style.content).join('\n')),
  }]
}))
const attribute = (node, name) => node.props.find(prop => prop.type === 6 && prop.name === name)?.value?.content
const classes = node => (attribute(node, 'class') ?? '').split(/\s+/)
function elements(node, predicate, ancestors = []) {
  const matches = node.type === 1 && predicate(node) ? [{ node, ancestors }] : []
  return matches.concat((node.children ?? []).flatMap(child =>
    elements(child, predicate, node.type === 1 ? [...ancestors, node] : ancestors)))
}
function element(name, predicate) {
  const matches = elements(components[name].template, predicate)
  assert.equal(matches.length, 1)
  return matches[0].node
}
function declarations(name, selector, reduced = false) {
  const matches = []
  components[name].css.walkRules(rule => {
    if (!rule.selectors.includes(selector)) return
    if (reduced ? rule.parent.type === 'atrule' && /prefers-reduced-motion:\s*reduce/.test(rule.parent.params)
      : rule.parent.type === 'root') matches.push(rule)
  })
  assert.ok(matches.length, `${name}: ${selector}`)
  return Object.fromEntries(matches.flatMap(rule => rule.nodes.filter(node => node.type === 'decl')
    .map(node => [node.prop, node.value])))
}

test('hero avatar reserves intrinsic dimensions and requests eager high-priority async decoding', () => {
  const avatar = element('hero', node => node.tag === 'img' && classes(node).includes('avatar-img'))
  for (const [key, value] of Object.entries({ width: '88', height: '88', loading: 'eager', fetchpriority: 'high', decoding: 'async' })) {
    assert.equal(attribute(avatar, key), value)
  }
})

test('hero identity, name, quote and avatar have no component-local entrance opacity gate', () => {
  const targets = ['identity-header', 'name', 'quote', 'avatar-img']
  for (const target of targets) {
    const matches = elements(components.hero.template, node => classes(node).includes(target))
    assert.equal(matches.length, 1, target)
    const { node, ancestors } = matches[0]
    for (const ancestor of [...ancestors, node]) {
      assert.ok(!classes(ancestor).some(name => name === 'enter' || name === 'enter-blur'), target)
      assert.doesNotMatch(attribute(ancestor, 'style') ?? '', /opacity\s*:\s*0(?:\D|$)|--d:/)
    }
    const css = declarations('hero', `.${target}`)
    assert.ok(!css.opacity || Number(css.opacity) === 1)
    assert.ok(!css.animation && !css['animation-duration'] && !css['animation-fill-mode'])
  }
})

test('avatar loads the shared viewer only on click with failure feedback', () => {
  const script = components.hero.descriptor.scriptSetup.content
  assert.doesNotMatch(script, /^import Lightbox from/m)
  assert.match(script, /await import\('@\/components\/Lightbox\.vue'\)/)
  assert.match(components.hero.descriptor.template.content, /<Lightbox v-if="avatarOpen && avatarImg && Lightbox"/)
  assert.match(components.hero.descriptor.template.content, /@click="openAvatar"/)
  assert.match(components.hero.descriptor.template.content, /role="status"/)
})

function heroHarness(loadViewer, document = {}) {
  const { content } = compileScript(components.hero.descriptor, { id: 'home-stage5-hero' })
  const source = content.replace("import('@/components/Lightbox.vue')", 'loadViewer()')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
  const module = { exports: {} }
  let unmount
  vm.runInNewContext(outputText, {
    module, exports: module.exports, AbortController, loadViewer, document,
    require(id) {
      if (id === 'vue') return { ...vue, inject: () => 'tangwz', onMounted() {}, onUnmounted(fn) { unmount = fn } }
      if (id === '@/composables/useSiteConfig') return { useSiteConfig: () => ({ avatar: '/avatar.webp', quote: 'Hello' }) }
      if (id === '@/composables/useSiteSettings') return { useSiteSettings: () => vue.ref(null) }
      if (id === '@/composables/useCoupleProfile') return { useCoupleProfile: () => vue.ref(null) }
      if (id === '@/composables/useMinimal') return { useMinimal: () => ({ minimal: vue.ref(false) }) }
      return {}
    },
  })
  return { state: module.exports.default.setup({}, { expose() {} }), unmount: () => unmount() }
}

test('compiled hero defers viewer, suppresses duplicate imports and opens the selected avatar', async () => {
  const loadedComponent = vue.defineComponent({ render: () => null })
  let imports = 0, resolve
  const { state } = heroHarness(() => { imports++; return new Promise(done => { resolve = done }) })
  assert.equal(imports, 0)
  assert.equal(state.avatarOpen.value, false)
  const opening = state.openAvatar()
  await state.openAvatar()
  assert.equal(imports, 1)
  assert.equal(state.avatarLoading.value, true)
  resolve({ default: loadedComponent })
  await opening
  assert.equal(state.Lightbox.value, loadedComponent)
  assert.equal(state.avatarLoading.value, false)
  assert.equal(state.avatarOpen.value, true)
  assert.equal(state.avatarImg.value, '/avatar.webp')
  state.avatarOpen.value = false
  await state.openAvatar()
  assert.equal(imports, 1)
  assert.equal(state.avatarOpen.value, true)
})

test('avatar import failure is retryable and a late completion cannot open after disposal', async () => {
  let imports = 0
  const viewer = vue.defineComponent({ render: () => null })
  const { state } = heroHarness(async () => { if (++imports === 1) throw Error('offline'); return { default: viewer } })
  await state.openAvatar()
  assert.equal(state.avatarError.value, true)
  assert.equal(state.avatarLoading.value, false)
  assert.equal(state.avatarOpen.value, false)
  await state.openAvatar()
  assert.equal(state.avatarError.value, false)
  assert.equal(state.avatarOpen.value, true)
  let resolve
  const delayed = heroHarness(() => new Promise(done => { resolve = done }))
  const pending = delayed.state.openAvatar()
  delayed.unmount()
  resolve({ default: viewer })
  await pending
  assert.equal(delayed.state.avatarOpen.value, false)
  assert.equal(delayed.state.Lightbox.value, undefined)
})

test('late avatar imports preserve newer focus instead of unexpectedly opening a dialog', async () => {
  const document = {}, trigger = { focus() { document.activeElement = trigger } }
  let resolve
  const { state } = heroHarness(() => new Promise(done => { resolve = done }), document)
  const pending = state.openAvatar({ currentTarget: trigger })
  assert.equal(document.activeElement, trigger)
  document.activeElement = {}
  resolve({ default: vue.defineComponent({ render: () => null }) })
  await pending
  assert.equal(state.avatarOpen.value, false)
  await state.openAvatar({ currentTarget: trigger })
  assert.equal(state.avatarOpen.value, true)
})

test('background media stays low priority with no video preload and frame/idle-deferred startup', () => {
  const videos = elements(components.backdrop.template, node => node.tag === 'video')
  assert.equal(videos.length, 2)
  for (const { node } of videos) assert.equal(attribute(node, 'preload'), 'none')
  const image = element('backdrop', node => classes(node).includes('bg-image'))
  for (const [key, value] of Object.entries({ loading: 'lazy', decoding: 'async', fetchpriority: 'low' })) {
    assert.equal(attribute(image, key), value)
  }
  const script = components.backdrop.descriptor.scriptSetup.content
  assert.match(script, /slotSrcs = ref[^\n]+\(\[undefined, undefined\]\)/)
  assert.match(script, /requestAnimationFrame\([\s\S]*requestIdleCallback\([\s\S]*playSlot\(frontSlot\.value\)/)
  assert.match(script, /motionPreference\?\.matches \|\| connection\?\.saveData/)
})

test('toolbar paints without an entrance animation and secondary delays stay within 240ms', () => {
  const toolbar = element('home', node => classes(node).includes('home-toolbar'))
  assert.deepEqual(classes(toolbar), ['home-toolbar'])
  assert.equal(attribute(toolbar, 'style'), undefined)
  assert.ok(!declarations('home', '.home-toolbar')['animation-duration'])
  for (const [name, predicate, delay] of [
    ['home', node => node.tag === 'DevicePanel', 0.08],
    ['home', node => node.tag === 'TimePanel', 0.06],
    ['home', node => classes(node).includes('home-latest'), 0.14],
    ['home', node => classes(node).includes('home-journeys'), 0.18],
    ['home', node => node.tag === 'PageFooter', 0.2],
    ['hero', node => classes(node).includes('socials-row'), 0.06],
  ]) {
    assert.equal(attribute(element(name, predicate), 'style'), `--d: ${delay}s`)
  }
  for (const name of ['home', 'hero']) {
    const delays = [...components[name].descriptor.template.content.matchAll(/--d:\s*([\d.]+)s/g)]
    assert.ok(delays.length)
    assert.ok(delays.every(([, delay]) => Number(delay) <= 0.24))
  }
  assert.match(components.sites.descriptor.template.content, /Math\.min\(0\.24, 0\.08 \+ index \* 0\.025\)/)
  assert.match(components.sites.descriptor.template.content, /class="cell enter"/)
})

test('secondary sections use layout/style containment without skipping measurable content', () => {
  for (const selector of ['.home-latest', '.home-journeys']) {
    assert.equal(declarations('home', selector).contain, 'layout style')
  }
  assert.doesNotMatch(components.home.css.toString(), /content-visibility\s*:\s*auto/)
})

test('reduced-motion and keyboard navigation safeguards survive the faster staging', () => {
  assert.equal(declarations('hero', '.socials-row', true).animation, 'none')
  for (const [name, selector] of [
    ['hero', '.hero-avatar:hover'], ['home', '.toolbar-button:active'],
    ['sites', '.site-tile:not(.is-disabled):hover'],
  ]) assert.equal(declarations(name, selector, true).transform, 'none')
  for (const [name, selector] of [
    ['hero', '.hero-avatar:focus-visible'], ['home', '.latest-article:focus-visible'],
    ['home', '.latest-more:focus-visible'], ['sites', '.site-tile:not(.is-disabled):focus-visible'],
  ]) assert.match(declarations(name, selector).outline, /^2px solid /)
  assert.match(components.home.descriptor.template.content, /aria-label="回到共同主页"/)
  assert.match(components.home.descriptor.template.content, /aria-label="极简模式"/)
  assert.match(components.home.descriptor.template.content, /<Transition :name="profileDirection" mode="out-in" @after-enter="changingProfile = false">/)
})
