import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, compileStyle, compileTemplate, parse } from '@vue/compiler-sfc'
import { baseParse } from '@vue/compiler-dom'
import ts from 'typescript'
import * as vue from 'vue'
import { lixqConfig, tangwzConfig } from '../src/config.ts'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const parseSfc = path => {
  const { descriptor, errors } = parse(read(path))
  assert.deepEqual(errors, [])
  assert.deepEqual(compileTemplate({ source: descriptor.template.content, filename: path, id: 'block93' }).errors, [])
  compileScript(descriptor, { id: 'block93' })
  for (const style of descriptor.styles) assert.deepEqual(compileStyle({ source: style.content, filename: path, id: 'block93', scoped: true }).errors, [])
  return descriptor
}
const home = parseSfc('src/views/HomeView.vue')
const hero = parseSfc('src/components/HeroCard.vue')
const entry = parseSfc('src/components/HomeManagementEntry.vue')
const panel = parseSfc('src/components/HomeManagementPanel.vue')
const admin = parseSfc('src/views/AdminView.vue')
const tileComponent = read('src/components/SiteList.vue')
const siteOrderHelper = read('src/lib/home-appearance.ts')

const visitHome = home.template.content
const visitText = visitHome.replace(/<!--[\s\S]*?-->/g, '')
const sixSites = [
  { name: '小窝', icon: 'home', url: '/nest' }, { name: 'Blog', icon: 'rss', url: '/blog' },
  { name: '情侣空间', icon: 'love', url: '/love' }, { name: '想做的事', icon: 'todo', url: '/todos' },
  { name: '留言板', icon: 'chat', url: '/guestbook' }, { name: '关于', icon: 'info', url: '/about' },
]

function harness(source, imports, globals = {}) {
  const output = ts.transpileModule(source.replaceAll('import.meta.env.VITE_API_BASE', 'undefined'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText
  const module = { exports: {} }
  vm.runInNewContext(output, { module, exports: module.exports, AbortController, URL,
    setTimeout, clearTimeout, ...globals,
    require(name) { assert.ok(Object.hasOwn(imports, name), `Unexpected dependency: ${name}`); return imports[name] },
  })
  return module.exports.default
}

test('visitor Home has only the six approved sections and no extra modules, requests, panels or tools', () => {
  assert.match(visitText, /class="home-toolbar"/)
  assert.match(visitText, /回到共同主页/)
  assert.match(visitText, /class="profile-switch glass-chip"/)
  assert.match(visitText, /aria-label="极简模式"/)
  assert.match(visitText, /class="m-hero"/)
  assert.match(visitText, /class="m-device"/)
  assert.match(visitText, /class="m-time"/)
  assert.match(visitText, /class="m-sites"/)
  assert.match(read('src/components/SiteList.vue'), /Math\.min\(0\.24, 0\.08 \+ index \* 0\.025\)/)
  assert.match(visitText, /<PageFooter/)
  assert.doesNotMatch(visitHome, /HomeGreeting|home-directory|home-latest|home-timeline|home-tools|home-journeys|HomeTimeline|HomeOptionalTools|fetchPosts|\/api\/couple\/moments/)
  const code = compileScript(home, { id: 'block93-home' }).content
  assert.doesNotMatch(code, /fetchPosts|HomeTimeline|HomeOptionalTools|HomeFootprints|home-widget-market/)
  assert.match(home.scriptSetup.content, /readHomeAppearance\(window\.localStorage\.getItem\(key\), names\)/)
  assert.doesNotMatch(home.scriptSetup.content, /localStorage\.setItem|encodeHomeAppearance/)
  assert.match(tileComponent, /siteConfig\.sites/)
  assert.match(tileComponent, /const siteConfig = computed\(\(\) => \{/)
  assert.match(siteOrderHelper, /readHomeAppearance/)
  assert.match(panel.scriptSetup.content, /saveAppearance\(moveHomeShortcut\(siteOrder\.value, index, offset\), atmosphere\.value\)/)
  assert.match(read('src/lib/home-appearance.ts'), /moveHomeShortcut/)
  assert.deepEqual(tangwzConfig.sites, sixSites)
  assert.deepEqual(lixqConfig.sites, [sixSites[0], sixSites[2], sixSites[1], ...sixSites.slice(3)])
  assert.deepEqual(tangwzConfig.socials.map(item => item.name), ['GitHub', 'Bilibili', 'Discord', 'QQ', '邮箱', '订阅管家'])
  assert.deepEqual(lixqConfig.socials, [])
  assert.doesNotMatch(read('src/views/HubView.vue'), /HubCommandBar|HubDataCards|HubWidgetsBar|全站数据概览|自定义小组件/)
})

test('visitor Home and Hub keep the complete layout without duplicate components or extra panels and controls', () => {
  const structure = (template) => {
    const tags = []
    const walk = (node) => {
      if (node.type === 1 && !['svg', 'path', 'span', 'img', 'p'].includes(node.tag)) {
        const layout = node.props.find(prop => prop.name === 'class')?.value?.content.split(' ')[0]
        tags.push(node.tag === 'div' ? `div.${layout}` : node.tag)
      }
      for (const child of node.children ?? []) walk(child)
    }
    walk(template.ast)
    return tags
  }
  assert.deepEqual(structure(home.template), [
    'div.page', 'header', 'RouterLink', 'nav', 'RouterLink', 'button', 'Transition', 'ProfileScope', 'main',
    'div.col-side', 'div.m-hero', 'HeroCard', 'div.m-device', 'DevicePanel',
    'div.col-main', 'div.m-time', 'TimePanel', 'div.m-sites', 'SiteList', 'PageFooter',
  ])
  const hub = parseSfc('src/views/HubView.vue')
  assert.deepEqual(structure(hub.template), [
    'div.hub-page', 'main', 'header', 'h1', 'div.profiles', 'template', 'div.cell', 'RouterLink',
    'div.avatar', 'div.profile-copy', 'h2', 'div.heart-cell', 'RouterLink',
  ])
  assert.match(hub.template.content, /class="sub"/)
  assert.match(hub.template.content, /class="hub-milestone"[^>]*>[\s\S]*?在一起第 {{ daysTogether }} 天/)
  assert.match(hub.template.content, /class="heart" to="\/love"/)
})

test('profile name is the subtle keyboard-accessible /admin entry and keeps the original heading identity', () => {
  const template = hero.template.content
  assert.match(template, /<h1 class="name"><RouterLink class="management-name" :to="\{ path: '\/admin', query: \{ profile: profileKey/)
  assert.ok(template.includes(':aria-label="`${siteConfig.name} · 进入管理后台`">{{ siteConfig.name }}</RouterLink></h1>'))
  assert.doesNotMatch(template, /title="进入管理后台"/, 'hidden entry must not leak through a visitor-visible hover tooltip')
  assert.match(template, /<button[\s\S]*?aria-label="`查看 \$\{siteConfig\.name\} 的头像`"[\s\S]*?@click="openAvatar"/)
  assert.match(template, /<SocialLinks class="hero-socials" \/>/)
  const css = hero.styles.map(style => style.content).join('\n')
  assert.match(css, /\.management-name \{[^}]*cursor: pointer/)
  assert.match(css, /\.management-name:hover \{[^}]*text-decoration: underline/)
  assert.match(css, /\.management-name:focus-visible \{[^}]*outline: 2px solid/)
  assert.match(hero.scriptSetup.content, /defineProps<\{ managementHash\?: string \}>/)
})

test('admin hides lazy Home entry from unknown identities and never passes its post-login secret', () => {
  assert.match(admin.template.content, /<HomeManagementEntry v-if="myAuthor !== 'unknown'" :key="`\$\{sessionId\}-\$\{myAuthor\}`" :author="myAuthor" \/>/)
  const loginSource = admin.scriptSetup.content
  assert.match(loginSource, /myAuthor\.value = who \?\? 'all'/)
  const tree = baseParse(admin.template.content)
  const directive = (node, name) => node.props?.find(prop => prop.type === 7 && prop.name === name)
  function findEntry(node, ancestors = []) {
    if (node.type === 1 && node.tag === 'HomeManagementEntry') return { node, ancestors }
    for (const child of node.children ?? []) {
      const match = findEntry(child, node.type === 1 ? [...ancestors, node] : ancestors)
      if (match) return match
    }
  }
  const placement = findEntry(tree)
  assert.ok(placement, 'the management entry exists')
  const authenticatedBranch = placement.ancestors.find(node => node.tag === 'template' && directive(node, 'else'))
  assert.ok(authenticatedBranch, 'entry stays in the post-login branch')
  const container = placement.ancestors.at(-2)
  const siblings = container.children.filter(node => node.type === 1)
  const branchIndex = siblings.indexOf(authenticatedBranch)
  assert.equal(siblings[branchIndex - 1]?.tag, 'form')
  assert.equal(directive(siblings[branchIndex - 1], 'if')?.exp.content, '!loggedIn')
  assert.equal(directive(placement.node, 'if')?.exp.content, "myAuthor !== 'unknown'")
  assert.match(loginSource, /sessionId\+\+/)
  assert.match(entry.scriptSetup.content, /revision\+\+/)
  const setup = compileScript(admin, { id: 'block93-admin' }).content
  assert.match(setup, /import HomeManagementEntry from '\@\/components\/HomeManagementEntry\.vue'/)
  assert.match(read('src/router/index.ts'), /path:\s*'\/admin'[\s\S]*import\('\@\/views\/AdminView\.vue'\)/)
  assert.doesNotMatch(admin.template.content, /<HomeManagementEntry[^>]*(?:token|credential)/i)
  assert.match(entry.scriptSetup.content, /watch\(\(\) => \[props\.author, route\.query\.profile\]/)
  assert.match(entry.scriptSetup.content, /props\.author === 'all' \? selectedProfile\.value : props\.author/)
  assert.match(entry.scriptSetup.content, /if \(hidden\.value\) close\(\)/)
  assert.match(entry.scriptSetup.content, /await import\('\@\/components\/HomeManagementPanel\.vue'/)
  assert.match(entry.template.content, /author === 'all'/)
  assert.match(entry.template.content, /本机个人配置/)
  assert.doesNotMatch(entry.scriptSetup.content, /token|authorization/i)
})

test('management migration preserves explicit summary load, local choices, public timeline and optional widgets', () => {
  assert.match(panel.scriptSetup.content, /watch\(\[profileKey, homeToolsActive\]/)
  assert.match(panel.scriptSetup.content, /fetchPosts\(3, 0, controller\.signal\)/)
  assert.match(panel.scriptSetup.content, /recommendationSort/)
  assert.match(panel.scriptSetup.content, /saveAppearance\(order: string\[\], theme: HomeAtmosphere\)/)
  assert.match(panel.scriptSetup.content, /tangwz:home-appearance:/)
  assert.match(panel.scriptSetup.content, /import\('\@\/components\/HomeTimeline\.vue'\)/)
  assert.match(panel.scriptSetup.content, /import\('\@\/components\/HomeOptionalTools\.vue'\)/)
  assert.match(panel.template.content, /aria-label="公开内容 · 有限时间线"|公开内容 · 有限时间线/)
  assert.match(panel.template.content, /打开可选工具与本机足迹/)
  assert.match(panel.template.content, /v-model="recommendationSort"/)
  assert.match(panel.scriptSetup.content, /window\.localStorage\.setItem\(appearanceKey\.value/)
  assert.match(panel.scriptSetup.content, /saveAppearance\(moveHomeShortcut\(siteOrder\.value, index, offset\), atmosphere\.value\)/)
  assert.match(read('src/components/HomeOptionalTools.vue'), /import\('\@\/components\/HomeFootprints\.vue'\)/)
  assert.match(read('src/components/HomeTimeline.vue'), /\/api\/couple\/moments\?limit=/)
})

function entryHarness(author = 'tangwz') {
  const source = compileScript(entry, { id: 'block93-entry' }).content
    .replace("import('@/components/HomeManagementPanel.vue')", '__panelImport()')
  const mounted = [], unmounted = [], listeners = new Map(), imports = []
  const route = vue.reactive({ query: { profile: 'lixq', view: '#wall-view%3Ax' }, hash: '' })
  const props = vue.reactive({ author })
  const document = { hidden: false,
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: name => listeners.delete(name) }
  const scope = vue.effectScope()
  const component = harness(source, {
    vue: { ...vue, useId: () => 'entry-test', onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) },
    'vue-router': { useRoute: () => route },
    '@/components/ProfileScope.vue': { default: { name: 'ProfileScope' } },
  }, { document, __panelImport() {
    const pending = Promise.withResolvers()
    imports.push(pending)
    return pending.promise
  } })
  const state = scope.run(() => component.setup(props, { expose() {} }))
  mounted.forEach(fn => fn())
  return { state, props, route, imports, listeners,
    visible(value) { document.hidden = !value; listeners.get('visibilitychange')?.() },
    unmount() { scope.stop(); unmounted.forEach(fn => fn()) } }
}

test('authenticated entry imports only on explicit opening and invalidates old identity or profile results', async () => {
  const h = entryHarness()
  try {
    assert.equal(h.imports.length, 0, 'authentication and route hints do not open tools')
    assert.equal(h.state.profileKey.value, 'tangwz', 'a route preference cannot override an author credential')
    assert.equal(h.state.viewHash.value, '#wall-view%3Ax')
    const old = h.state.open()
    assert.equal(h.imports.length, 1)
    void h.state.open()
    assert.equal(h.imports.length, 1, 'duplicate opening shares the pending import')
    h.props.author = 'lixq'
    assert.equal(h.state.opened.value, false)
    h.imports[0].resolve({ default: { name: 'OldProfilePanel' } })
    await old
    assert.equal(h.state.panel.value, undefined, 'late component cannot mount after an identity switch')
    h.props.author = 'all'
    assert.equal(h.state.profileKey.value, 'lixq', 'all-author local context may use the validated hint')
    const next = h.state.open()
    h.imports[1].resolve({ default: { name: 'CurrentPanel' } })
    await next
    assert.equal(h.state.panel.value.name, 'CurrentPanel')
    h.state.selectedProfile.value = 'tangwz'
    assert.equal(h.state.opened.value, false)
    assert.equal(h.state.panel.value, undefined)
    h.route.query.view = ['#wall-invalid']
    assert.equal(h.state.viewHash.value, '')
    h.props.author = 'unknown'
    await h.state.open()
    assert.equal(h.imports.length, 2, 'unknown identity cannot open the tools')
  } finally { h.unmount() }
  assert.equal(h.listeners.size, 0)
})

test('hidden tabs and disposal cancel pending entry imports without replay; load failures allow explicit retry', async () => {
  const h = entryHarness('all')
  try {
    assert.ok(h.listeners.has('visibilitychange'))
    const hiddenImport = h.state.open()
    h.visible(false)
    assert.equal(h.state.opened.value, false)
    h.imports[0].resolve({ default: { name: 'HiddenPanel' } })
    await hiddenImport
    assert.equal(h.state.panel.value, undefined)
    h.visible(true)
    assert.equal(h.imports.length, 1, 'returning to the tab does not reopen')
    const failed = h.state.open()
    h.imports[1].reject(new Error('chunk unavailable'))
    await failed
    assert.equal(h.state.failed.value, true)
    assert.equal(h.state.loading.value, false)
    const retry = h.state.open()
    h.unmount()
    h.imports[2].resolve({ default: { name: 'DisposedPanel' } })
    await retry
    assert.equal(h.state.panel.value, undefined)
    assert.equal(h.state.opened.value, false)
    await h.state.open()
    assert.equal(h.imports.length, 3)
  } finally { if (h.listeners.size) h.unmount() }
  assert.equal(h.listeners.size, 0)
})
