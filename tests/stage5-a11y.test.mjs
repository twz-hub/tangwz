import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileStyle, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import postcss from 'postcss'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const style = postcss.parse(read('src/style.css'))
const component = name => parse(read(`src/components/${name}.vue`)).descriptor
const blog = parse(read('src/views/BlogListView.vue')).descriptor
const app = parse(read('src/App.vue')).descriptor
const declarations = rule => Object.fromEntries(rule.nodes.filter(node => node.type === 'decl').map(node => [node.prop, node.value]))
function rules(css, selector) {
  const result = []
  css.walkRules(rule => { if (rule.selectors.includes(selector)) result.push(rule) })
  return result
}
function tokens(scope) {
  return Object.assign({}, ...rules(style, scope).filter(rule => rule.parent.type === 'root').map(declarations))
}
function css(descriptor) { return postcss.parse(descriptor.styles.map(block => block.content).join('\n')) }
function ring(descriptor, selector, color = 'var(--accent-soft)') {
  assert.ok(rules(css(descriptor), selector).some(rule => {
    const values = declarations(rule)
    return values.outline === `2px solid ${color}` && values['outline-offset'] === '2px'
  }), `Missing explicit ring for ${selector}`)
}
function color(value) {
  if (value.startsWith('#')) return [...value.slice(1).matchAll(/../g)].map(match => parseInt(match[0], 16) / 255).concat(1)
  const channels = value.match(/[\d.]+/g)?.map(Number)
  assert.ok(channels?.length >= 3, `Unsupported color: ${value}`)
  return [...channels.slice(0, 3).map(channel => channel / 255), channels[3] ?? 1]
}
function composite(foreground, background) {
  return foreground.slice(0, 3).map((channel, index) => channel * foreground[3] + background[index] * (1 - foreground[3])).concat(1)
}
function luminance(rgb) {
  const linear = rgb.slice(0, 3).map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722
}
function contrast(foreground, background) {
  const a = luminance(composite(foreground, background)), b = luminance(background)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

// Dark-surface arithmetic only, not acceptance over arbitrary wallpaper/video, filters or highlights.
const bases = ['#080b18', '#0f172a'].map(color)
const backgrounds = bases.flatMap(base => [base, ...['rgba(9,14,28,0.64)', 'rgba(13,18,42,0.72)', 'rgba(255,255,255,0.04)'].map(surface => composite(color(surface), base))])

test('B-lane text tiers pass 4.5:1 on the specified dark/composited surfaces; root remains unchanged', () => {
  const root = tokens(':root')
  assert.equal(root['--text-dim'], 'rgba(255, 255, 255, 0.5)')
  assert.equal(root['--text-normal'], 'rgba(255, 255, 255, 0.72)')
  assert.equal(root['--text-strong'], 'rgba(255, 255, 255, 0.92)')
  // Measure the unchanged root tiers too; they are not a sitewide AA guarantee.
  for (const name of ['--text-strong', '--text-normal', '--text-dim']) {
    for (const background of backgrounds) assert.ok(Number.isFinite(contrast(color(root[name]), background)))
  }
  for (const scope of ['.home-page', '.blog-page', '.post-page']) {
    const values = tokens(scope)
    const names = ['--text-strong', '--text-normal', '--text-dim', ...(scope === '.home-page'
      ? ['--home-ink-strong', '--home-ink', '--home-ink-muted'] : ['--blog-ink-strong', '--blog-ink', '--blog-ink-muted'])]
    for (const name of names) {
      assert.ok(values[name], `${scope}: ${name}`)
      for (const background of backgrounds) {
        const ratio = contrast(color(values[name]), background)
        assert.ok(ratio >= 4.5, `${scope} ${name}: ${ratio.toFixed(2)}:1`)
      }
    }
  }
  // Small accent controls remain readable on the stat/chip surface too.
  for (const background of backgrounds) assert.ok(contrast(color(root['--accent']), background) >= 4.5)
  assert.equal(tokens('.home-page')['--home-ink-muted'], tokens('.blog-page')['--blog-ink-muted'])
})

test('negative-tabindex focus restores a keyboard ring without changing pointer focus', () => {
  const global = declarations(rules(style, ':focus-visible')[0])
  assert.equal(global.outline, '2px solid rgba(129, 140, 248, 0.65)')
  for (const selector of ['.home-page :focus-visible', '.blog-page :focus-visible', '.post-page :focus-visible', '.skip-link:focus', '.skip-link:focus-visible']) {
    const values = declarations(rules(style, selector)[0])
    assert.equal(values.outline, '2px solid var(--accent-soft)')
    assert.equal(values['outline-offset'], '2px')
  }
  assert.equal(declarations(rules(style, '.skip-link:focus')[0]).transform, 'none')
  const pointerResets = rules(style, "[tabindex='-1']:focus")
  assert.equal(pointerResets.length, 1, 'only the reset should match focus without keyboard modality')
  const [pointerReset] = pointerResets
  assert.equal(declarations(pointerReset).outline, 'none')
  const [keyboardRing] = rules(style, "[tabindex='-1']:focus-visible")
  assert.ok(keyboardRing, 'unscoped negative-tabindex targets must keep a keyboard ring')
  assert.equal(declarations(keyboardRing).outline, '2px solid rgba(129, 140, 248, 0.65)')
  assert.equal(declarations(keyboardRing)['outline-offset'], '2px')
  assert.ok(style.nodes.indexOf(keyboardRing) > style.nodes.indexOf(pointerReset), 'the equally specific keyboard ring must come after the reset')
  for (const scope of ['.home-page', '.blog-page', '.post-page']) {
    assert.equal(rules(style, `${scope} [tabindex='-1']:focus`).length, 0)
    assert.equal(declarations(rules(style, `${scope} [tabindex='-1']:focus-visible`)[0]).outline, '2px solid var(--accent-soft)')
  }
})

function setup(descriptor, globals) {
  const script = compileScript(descriptor, { id: 'stage5-a11y' })
  const code = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const module = { exports: {} }
  const require = name => {
    const value = globals.require(name)
    return name === 'vue' ? { defineComponent: options => options, ...value } : value
  }
  vm.runInNewContext(code, { module, exports: module.exports, ...globals, require })
  return module.exports.default.setup({}, { expose() {} })
}

test('App prepares main IDs without consuming pending focus until data and transition are ready', () => {
  const route = { path: '/blog' }, body = {}, focus = []
  let titleReady = false
  const main = { id: '', focus: options => focus.push(['main', options]), scrollIntoView: () => focus.push(['scroll']), querySelector: () => titleReady ? heading : null }
  const heading = { focus: options => focus.push(['heading', options]) }
  let routeWatcher, blocked = false
  const document = { body, documentElement: {}, activeElement: body, querySelector: selector => {
    if (selector.includes('data-page-loading')) return blocked ? {} : null
    assert.equal(selector, '[data-route-path]:is(main), [data-route-path] main', 'skip target must include route-root main elements')
    return main
  } }
  const state = setup(app, {
    document,
    require: name => name === 'vue' ? { watch(_source, fn) { routeWatcher = fn }, onMounted() {}, onUnmounted() {}, nextTick() {} }
      : name === 'vue-router' ? { useRoute: () => route } : {},
  })
  state.onKeyDown({ key: 'Enter' })
  routeWatcher('/blog', '/')
  state.prepareMainContent()
  assert.equal(main.id, 'main-content')
  assert.equal(main.tabIndex, -1)
  assert.equal(focus.length, 0)
  blocked = true
  state.finishNavigation()
  assert.equal(focus.length, 0)
  blocked = false
  titleReady = true
  state.finishNavigation()
  assert.equal(focus[0][0], 'heading')
  state.finishNavigation()
  assert.equal(focus.length, 1)
  state.focusContent()
  assert.equal(focus[1][0], 'main')
  assert.equal(focus[2][0], 'scroll')
  assert.match(app.template.content, /class="skip-link" href="#main-content" @click\.prevent="focusContent"/)
  assert.match(app.template.content, /@after-enter="finishNavigation"/)
  assert.match(app.template.content, /@vue:mounted="prepareMainContent"/)
})

test('panels expose named regions and weather announces changes without the ticking clock', () => {
  const time = component('TimePanel').template.content
  assert.match(time, /<section class="time glass" aria-label="当前时间与天气">/)
  assert.match(time, /<p class="meta" role="status" aria-live="polite" aria-atomic="true">/)
  assert.match(time, /<time[^>]*aria-live="off"/)
  const device = component('DevicePanel').template.content
  assert.match(device, /aria-labelledby="device-panel-title"/)
  assert.match(device, /<h2 id="device-panel-title"/)
  assert.match(component('ErrorBoundary').template.content, /class="crash glass" role="alert"/)
  ring(component('ErrorBoundary'), '.crash-btn:focus-visible')
  assert.match(component('PageFooter').template.content, /<footer[^>]*aria-label="版权信息"/)
  assert.match(component('PageFooter').template.content, /class="dot" aria-hidden="true"/)
  assert.equal(declarations(rules(css(component('PageFooter')), '.footer')[0]).color, 'var(--text-dim)')
})

test('shared links, bookmark toggles and tags retain names, 44px targets and focus rings', () => {
  const social = component('SocialLinks'), nav = component('PageNav')
  assert.match(social.template.content, /<nav class="socials" aria-label="社交链接">/)
  assert.match(social.template.content, /:aria-label="social.name"/)
  assert.match(social.template.content, /class="social-tooltip" aria-hidden="true"/)
  assert.equal(declarations(rules(css(social), '.social-tooltip')[0])['pointer-events'], 'none')
  assert.equal(declarations(rules(css(social), '.social')[0]).height, '48px')
  assert.match(nav.template.content, /<nav class="shortcuts" aria-label="站内导航">/)
  assert.match(nav.template.content, /:aria-label="link.label"/)
  assert.equal(Object.assign({}, ...rules(css(nav), '.shortcut').filter(rule => rule.parent.type === 'root').map(declarations))['min-width'], '44px')
  assert.ok(rules(css(nav), '.shortcut:focus-visible').length)
  for (const [name, selector] of [['BlogBookmarkButton', '.bookmark-button'], ['BlogPostTags', '.post-tag']]) {
    const descriptor = component(name), values = declarations(rules(css(descriptor), selector)[0])
    assert.equal(values['min-width'], '44px')
    assert.equal(values['min-height'], '44px')
    assert.match(descriptor.template.content, /:aria-pressed=/)
    ring(descriptor, `${selector}:focus-visible`, 'var(--blog-accent-soft)')
  }
})

test('blog compact shell keeps semantic headings and explicit avatar dimensions without a sidebar', () => {
  const template = blog.template.content
  const headings = [...template.matchAll(/<h([1-6])\b/g)].map(match => +match[1])
  assert.ok(headings.includes(1))
  assert.ok(!headings.slice(0, headings.indexOf(2)).includes(3))
  assert.doesNotMatch(template, /<h3[^>]*class="side-title"/)
  assert.match(template, /class="brand-avatar"[^>]*width="44"[^>]*height="44"[^>]*decoding="async"/)
  assert.match(template, /class="profile-avatar"[^>]*width="64"[^>]*height="64"[^>]*loading="lazy"[^>]*decoding="async"/)
  assert.match(template, /class="post-list"/)
  assert.match(template, /placeholder="搜索标题、摘要、标签或作者…"/)
  assert.doesNotMatch(template, /side-section|side-nav|filter-toggle|BlogFeedLinks/)
  for (const selector of ['.brand', '.tag-chip', '.clear-btn', '.btn.ghost', '.search']) ring(blog, `${selector}:focus-visible`)
})

test('Lightbox keeps its trap, IME/inert restoration contracts and compiled explicit white focus rings', () => {
  const descriptor = component('Lightbox'), source = descriptor.scriptSetup.content
  assert.match(descriptor.template.content, /role="dialog" aria-modal="true"/)
  assert.match(descriptor.template.content, /class="lb-count" role="status" aria-live="polite" aria-atomic="true"/)
  assert.match(source, /event\.isComposing \|\| event\.keyCode === 229/)
  assert.match(source, /event\.key === 'Tab'/)
  assert.match(source, /event\.shiftKey && document\.activeElement === first/)
  assert.match(source, /!event\.shiftKey && document\.activeElement === last/)
  assert.match(source, /background\.inert = previousInert/)
  assert.match(source, /previousFocus\?\.isConnected.*previousFocus\.focus/)
  for (const selector of ['.lb-close', '.lb-nav', '.lb-retry']) ring(descriptor, `${selector}:focus-visible`, '#fff')
  const compiled = compileStyle({ source: descriptor.styles[0].content, filename: 'Lightbox.vue', id: 'data-v-stage5', scoped: true })
  assert.deepEqual(compiled.errors, [])
  assert.match(compiled.code, /\.lb-close\[data-v-stage5\]:focus-visible/)
})

test('BackTop transfers focus before hiding the button, respects reduced motion and compiles its scoped ring', () => {
  const descriptor = component('BackTop'), calls = []
  let blur
  const target = { hasAttribute: () => false, setAttribute: (...args) => calls.push(args), removeAttribute: key => calls.push(['remove', key]),
    focus: () => calls.push(['focus']), addEventListener: (name, fn) => { assert.equal(name, 'blur'); blur = fn } }
  const state = setup(descriptor, { window: { matchMedia: () => ({ matches: true }), scrollTo: options => calls.push(['scroll', options.behavior]) },
    require: () => ({ ref: value => ({ value }), onMounted() {}, onUnmounted() {} }) })
  state.sentinel.value = { closest: () => ({ querySelector: () => target }) }
  state.backToTop()
  assert.deepEqual(calls, [['tabindex', '-1'], ['focus'], ['scroll', 'auto']])
  blur()
  assert.deepEqual(calls.at(-1), ['remove', 'tabindex'])
  ring(descriptor, '.back-top:focus-visible')
  const compiled = compileStyle({ source: descriptor.styles[0].content, filename: 'BackTop.vue', id: 'data-v-stage5', scoped: true })
  assert.deepEqual(compiled.errors, [])
  assert.match(compiled.code, /\.back-top\[data-v-stage5\]:focus-visible/)
})

test('changed SFC templates and scoped styles compile without a production build', () => {
  for (const descriptor of [app, blog, ...['BackTop', 'Lightbox', 'DevicePanel', 'TimePanel', 'ErrorBoundary', 'PageFooter', 'BlogPostTags'].map(component)]) {
    const compiled = compileTemplate({ source: descriptor.template.content, filename: 'Stage5.vue', id: 'stage5' })
    assert.deepEqual(compiled.errors, [])
    for (const block of descriptor.styles) assert.deepEqual(compileStyle({ source: block.content, filename: 'Stage5.vue', id: 'data-v-stage5', scoped: block.scoped }).errors, [])
  }
})
