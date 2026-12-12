import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { compileStyle, compileTemplate, parse } from '@vue/compiler-sfc'

const source = readFileSync(new URL('../src/views/HomeView.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor

 test('recent article cards identify authors matching the active profile without changing article links', () => {
  const template = compileTemplate({ source: descriptor.template.content, filename: 'HomeView.vue', id: 'home-stage16-cards' })
  assert.deepEqual(template.errors, [])
  assert.match(template.code, /post\.author === _ctx\.profileKey/)
  assert.match(template.code, /class: "article-current-profile"/)
  assert.match(template.code, /当前主页/)
  assert.match(template.code, /name: 'blog-post'/)
  assert.match(template.code, /params: \{ slug: post\.slug \}/)
  assert.match(source, /fetchPosts\(3, 0, controller\.signal\)/)
})

test('the profile badge remains noninteractive and article cards retain keyboard focus and reduced motion', () => {
  const style = compileStyle({ source: descriptor.styles[0].content, filename: 'HomeView.vue', id: 'home-stage16-cards', scoped: true })
  assert.deepEqual(style.errors, [])
  assert.match(style.code, /\.article-meta \.article-current-profile[^}]*border-radius:\s*999px/)
  assert.match(style.code, /\.latest-article\[data-v-home-stage16-cards\]:focus-visible/)
  assert.match(style.code, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.latest-article\[data-v-home-stage16-cards\]\s*\{[^}]*transition:\s*none/)
  assert.match(style.code, /\.latest-article[^}]*min-height:\s*100%/)
  assert.match(source, /class="latest-article"/)
})
