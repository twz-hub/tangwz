import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parse } from '@vue/compiler-sfc'
import postcss from 'postcss'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const shared = postcss.parse(read('src/style.css'))
const components = Object.fromEntries([
  ['home', 'src/views/HomeView.vue'],
  ['blog', 'src/views/BlogListView.vue'],
  ['manager', 'src/components/HomeManagementPanel.vue'],
  ['hero', 'src/components/HeroCard.vue'],
  ['sites', 'src/components/SiteList.vue'],
].map(([name, filename]) => {
  const { descriptor, errors } = parse(read(filename))
  assert.deepEqual(errors, [])
  assert.ok(descriptor.styles.every(style => style.scoped), `${filename} styles must stay scoped`)
  return [name, { descriptor, css: postcss.parse(descriptor.styles.map(style => style.content).join('\n')) }]
}))
const selectors = rule => rule.selectors.map(selector => selector.trim())
function rules(root, selector) {
  const found = []
  root.walkRules(rule => { if (selectors(rule).includes(selector)) found.push(rule) })
  return found
}
function base(root, selector) {
  const rule = rules(root, selector).find(rule => rule.parent.type === 'root')
  assert.ok(rule, `missing base rule for ${selector}`)
  return rule
}
function declarations(rule) {
  return Object.fromEntries(rule.nodes.filter(node => node.type === 'decl').map(node => [node.prop, node.value]))
}
function resolveToken(value, tokens, rootTokens) {
  return value.replace(/var\((--[\w-]+)\)/g, (_, key) => {
    const replacement = tokens[key] ?? rootTokens[key]
    assert.ok(replacement, `missing token ${key}`)
    return resolveToken(replacement, tokens, rootTokens)
  }).replace(/\s+/g, '')
}

test('home and blog declarations stay inside their route token scopes without styling shared elements', () => {
  for (const [prefix, allowed] of [
    ['--home-', ['.home-page']],
    ['--blog-', ['.blog-page', '.post-page']],
  ]) {
    let count = 0
    shared.walkDecls(decl => {
      if (!decl.prop.startsWith(prefix)) return
      count += 1
      assert.equal(decl.parent.type, 'rule')
      assert.deepEqual(new Set(selectors(decl.parent)), new Set(allowed))
      for (const node of decl.parent.nodes.filter(node => node.type === 'decl')) {
        assert.ok(node.prop.startsWith(prefix), `${decl.parent.selector} must only declare its own tokens`)
      }
    })
    assert.ok(count > 0, `${prefix} token declarations are required`)
  }
  shared.walkDecls(decl => {
    if (!/var\(--(?:home|blog)-/.test(decl.value)) return
    assert.equal(decl.parent.type, 'rule')
    assert.ok(selectors(decl.parent).every(selector => /\.(?:home-page|blog-page|post-page)\b/.test(selector)),
      `route tokens must not change unrelated routes through ${decl.parent.selector}`)
  })
})

test('home and blog use a consistent resolved spacing and text hierarchy without cross-scope dependencies', () => {
  const home = declarations(base(shared, '.home-page'))
  const blog = declarations(base(shared, '.blog-page'))
  const root = declarations(base(shared, ':root'))
  for (const pair of [
    ['--home-ink-strong', '--blog-ink-strong'],
    ['--home-ink', '--blog-ink'],
    ['--home-ink-muted', '--blog-ink-muted'],
    ...Array.from({ length: 7 }, (_, index) => [`--home-space-${index + 1}`, `--blog-space-${index + 1}`]),
  ]) {
    assert.ok(home[pair[0]], pair[0])
    assert.ok(blog[pair[1]], pair[1])
    assert.equal(resolveToken(home[pair[0]], home, root), resolveToken(blog[pair[1]], blog, root), pair.join(' / '))
  }
  assert.ok(Object.values(home).every(value => !value.includes('--blog-')))
  assert.ok(Object.values(blog).every(value => !value.includes('--home-')))
})

test('shared glass remains transparent and the floating Hero and site list gain no enclosing surface', () => {
  for (const selector of ['.glass', '.glass-chip']) {
    for (const rule of rules(shared, selector)) {
      const decls = declarations(rule)
      if (decls.background) assert.equal(decls.background, 'transparent', selector)
      if (decls['background-color']) assert.equal(decls['background-color'], 'transparent', selector)
    }
    assert.equal(declarations(base(shared, selector)).background, 'transparent')
  }
  for (const [name, selector] of [['hero', '.hero'], ['sites', '.sites']]) {
    for (const rule of rules(components[name].css, selector)) {
      const decls = declarations(rule)
      assert.ok(!decls.background && !decls['background-color'] && !decls['backdrop-filter'], selector)
    }
    assert.doesNotMatch(components[name].descriptor.template.content, /class="(?:hero|sites)[^"]*\bglass\b/)
  }
})

test('latest summaries use readable two-line wrapping and long author names can break inside the flexible byline', () => {
  const css = components.manager.css
  const summary = declarations(base(css, '.article-summary'))
  assert.equal(summary['-webkit-line-clamp'], '2')
  assert.equal(summary['-webkit-box-orient'], 'vertical')
  assert.equal(summary.display, '-webkit-box')
  assert.equal(summary['overflow-wrap'], 'anywhere')
  assert.match(summary['line-height'], /var\(--home-leading-body\b/)
  assert.match(summary.color, /var\(--home-ink\b/)
  assert.notEqual(summary['white-space'], 'nowrap')
  const byline = declarations(base(css, '.article-meta'))
  assert.equal(byline['flex-wrap'], 'wrap')
  const author = declarations(base(css, '.article-meta > span'))
  assert.equal(author['min-width'], '0')
  assert.equal(author['overflow-wrap'], 'anywhere')
  assert.equal(declarations(base(css, '.article-copy'))['min-width'], '0')
})

test('Hero identity cards omit the redundant configured title caption', () => {
  const css = components.hero.css
  assert.doesNotMatch(components.hero.descriptor.template.content, /identity-caption|siteConfig\.title/)
  assert.equal(rules(css, '.identity-caption').length, 0)
})

test('blog typography reuses the homepage body and display stacks without adding font assets', () => {
  const home = declarations(base(shared, '.home-page'))
  const blog = declarations(base(components.blog.css, '.blog-page'))
  for (const font of ['--home-font-body', '--home-font-display']) {
    assert.equal(blog[font].replace(/\s+/g, ''), home[font].replace(/\s+/g, ''))
  }
  assert.equal(blog['font-family'], 'var(--home-font-body)')
  for (const selector of ['.profile-name', '.posts-header .section-title', '.post-title']) {
    assert.equal(declarations(base(components.blog.css, selector))['font-family'], 'var(--home-font-display)')
  }
  assert.doesNotMatch(components.blog.descriptor.styles.map(style => style.content).join('\n'), /@font-face|https?:\/\//)
})

test('homepage keeps equal desktop columns, the 96px gutter and independent configured square tiles', () => {
  const layout = declarations(base(components.home.css, '.container'))
  const columns = layout['grid-template-columns'].match(/minmax\([^)]*\)/g)
  assert.equal(columns?.length, 2)
  assert.equal(columns[0], columns[1])
  assert.equal(layout['column-gap'], '96px')
  assert.equal(layout['justify-content'], 'center')
  const tile = declarations(base(components.sites.css, '.site-tile'))
  assert.equal(tile['aspect-ratio'], '1')
  assert.match(components.sites.descriptor.template.content, /v-for="\(site, index\) in siteConfig\.sites"/)
  assert.doesNotMatch(components.sites.descriptor.scriptSetup.content, /\.sort\(|\.reverse\(/)
  assert.doesNotMatch(tile.animation ?? '', /rise-in/)
  assert.match(components.sites.descriptor.template.content, /class="cell enter"/)
})

test('home article, avatar and tile focus and reduced-motion safeguards remain available', () => {
  for (const [name, selector] of [
    ['manager', '.latest-article:focus-visible'],
    ['manager', '.latest-more:focus-visible'],
    ['hero', '.hero-avatar:focus-visible'],
    ['sites', '.site-tile:not(.is-disabled):focus-visible'],
  ]) {
    assert.match(declarations(base(components[name].css, selector)).outline, /2px solid/)
  }
  for (const [name, selector] of [
    ['home', '.toolbar-button:active'],
    ['hero', '.hero-avatar:hover'],
    ['sites', '.site-tile:not(.is-disabled):hover'],
  ]) {
    assert.ok(rules(components[name].css, selector).some(rule =>
      rule.parent.type === 'atrule' && rule.parent.name === 'media'
      && /prefers-reduced-motion:\s*reduce/.test(rule.parent.params)
      && declarations(rule).transform === 'none'), `${name}: ${selector}`)
  }
})
