import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileStyle, compileTemplate, parse } from '@vue/compiler-sfc'
import { renderToString } from '@vue/server-renderer'
import ts from 'typescript'
import * as vue from 'vue'

const source = readFileSync(new URL('../src/components/HomeManagementPanel.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor

// Render the real card markup without mounting Home or triggering its requests.
const cards = descriptor.template.content.match(/<ol v-else class="latest-list"[^>]*>[\s\S]*?<\/ol>/)[0].replace(' v-else', '')
const compiledCards = compileTemplate({ source: cards, filename: 'HomeManagementPanel.vue', id: 'home-card-label' })
assert.deepEqual(compiledCards.errors, [])
const module = { exports: {} }
vm.runInNewContext(ts.transpileModule(compiledCards.code, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { module, exports: module.exports, require: () => vue })

const helpers = {}
const dateSource = descriptor.scriptSetup.content.match(/function articleDate\([\s\S]*?\n\}/)[0]
vm.runInNewContext(ts.transpileModule(dateSource, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  + '\nObject.assign(helpers, { articleDate })', { helpers })

test('card publication labels accept Unix epoch zero and omit invalid timestamps', () => {
  const epoch = new Date(0)
  const expected = `${epoch.getFullYear()}.${String(epoch.getMonth() + 1).padStart(2, '0')}.${String(epoch.getDate()).padStart(2, '0')}`
  assert.equal(helpers.articleDate(0), expected)
  for (const value of [-1, NaN, Infinity, 8.64e15 + 1]) assert.equal(helpers.articleDate(value), '')
})
const scriptAst = ts.createSourceFile('HomeView.ts', descriptor.scriptSetup.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
const helperSource = scriptAst.statements.filter(statement => ts.isFunctionDeclaration(statement)
  && statement.name?.text === 'publicArticleText').map(statement => statement.getText(scriptAst)).join('\n')
assert.equal(helperSource.match(/function /g)?.length, 1)
vm.runInNewContext(ts.transpileModule(helperSource, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  + '\nObject.assign(helpers, { publicArticleText })', { helpers })

async function renderCards(posts, profileKey = 'tangwz', copies = 1) {
  const CardList = {
    render: module.exports.render,
    setup: () => ({ publicArticleText: helpers.publicArticleText, cardsId: vue.useId(), recommendedPosts: posts, profileKey, articleAuthor: author => author, articleDate: () => '2026.12.13' }),
  }
  const app = vue.createSSRApp({
    render: () => copies === 1 ? vue.h(CardList) : Array.from({ length: copies }, () => vue.h(CardList)),
  })
  app.component('RouterLink', {
    props: ['to'],
    setup: (props, { slots }) => () => vue.h('a', { href: `/blog/${props.to.params.slug}` }, slots.default()),
  })
  return renderToString(app)
}

test('slug fallback labels are sanitized while encoded link destinations stay intact', async () => {
  const html = await renderCards([
    { slug: 'report‮fdp', title: '', summary: '', author: 'lixq', created_at: 1 },
    { slug: '⁠', title: '', summary: '', author: 'tangwz', created_at: 1 },
  ])
  const links = html.match(/<a\b[^>]*>[\s\S]*?<\/a>/g)
  assert.match(links[0], /href="\/blog\/report‮fdp"/)
  assert.match(links[0], /aria-label="reportfdp"/)
  assert.match(links[0], /<h3>reportfdp<\/h3>/)
  assert.match(links[1], /href="\/blog\/⁠"/)
  assert.match(links[1], /aria-label="未命名文章"/)
  assert.match(links[1], /<h3>未命名文章<\/h3>/)
  assert.doesNotMatch(html, /article-summary|home-summary-/)
})

test('copied interior BOM separators stay readable in card names and descriptions', async () => {
  const html = await renderCards([{ slug: 'copied', title: 'First﻿Second', summary: 'One﻿Two', author: 'tangwz', created_at: 1 }])
  assert.match(html, /aria-label="First Second"/)
  assert.match(html, /<h3>First Second<\/h3>/)
  assert.match(html, /class="article-summary">One Two<\/p>/)
  assert.doesNotMatch(html, /﻿/u)
})

test('word-joiner-only card fields cannot create blank link names or descriptions', async () => {
  const html = await renderCards([{ slug: 'joiner', title: '⁠', summary: '⁠', author: 'lixq', created_at: 1 }])
  assert.match(html, /aria-label="joiner"/)
  assert.match(html, /<h3>joiner<\/h3>/)
  assert.doesNotMatch(html, /article-summary|home-summary-/)
  const words = await renderCards([{ slug: 'words', title: 'First⁠Second', summary: 'One⁠Two', author: 'tangwz', created_at: 1 }])
  assert.match(words, /aria-label="First Second"/)
  assert.match(words, /class="article-summary">One Two<\/p>/)
})

test('zero-width-space-only card fields use the existing title fallback and omit empty summaries', async () => {
  const html = await renderCards([{ slug: 'invisible', title: '​ ​', summary: '​', author: 'tangwz', created_at: 1 }])
  assert.match(html, /aria-label="invisible"/)
  assert.match(html, /<h3>invisible<\/h3>/)
  assert.doesNotMatch(html, /article-summary|home-summary-/)
})

test('card copy folds line whitespace consistently in visible text and accessible labels', async () => {
  const html = await renderCards([{ slug: 'wrapped', title: 'First\r\n\tSecond', summary: 'One\v\fTwo', author: 'tangwz', created_at: 1 }])
  assert.match(html, /aria-label="First Second"/)
  assert.match(html, /<h3>First Second<\/h3>/)
  assert.match(html, /class="article-summary">One Two<\/p>/)
})

test('card links use the complete plain-text title as their name, not summary or metadata', async () => {
  const title = '很长的文章标题 '.repeat(20) + '<img src=x onerror=alert(1)> & "结尾"'
  const html = await renderCards([{ slug: 'long-title', title, summary: '这段摘要不是链接名称', author: 'tangwz', created_at: 1797120000000 }])
  const link = html.match(/<a\b[^>]*>/)[0]
  assert.match(link, /href="\/blog\/long-title"/)
  assert.match(link, /aria-label="很长的文章标题/)
  assert.match(link, /&lt;img src=x onerror=alert\(1\)&gt; &amp; &quot;结尾&quot;"/)
  assert.equal((link.match(/很长的文章标题/g) ?? []).length, 20, 'the accessible name is not visually clamped')
  assert.doesNotMatch(link, /这段摘要不是链接名称|当前主页|2026\.12\.13/)
  assert.match(html, /class="article-summary">这段摘要不是链接名称/)
  assert.match(html, /class="article-current-profile">当前主页/)
  assert.doesNotMatch(html, /<img\b/)
})

test('title-only link names preserve other-author cards and cards without summaries on either profile', async () => {
  const posts = [
    { slug: 'one', title: 'Tangwz 的文章', summary: '', author: 'tangwz', created_at: 1797120000000 },
    { slug: 'two', title: 'Lixq 的文章', summary: '', author: 'lixq', created_at: 1797120000000 },
  ]
  for (const profile of ['tangwz', 'lixq']) {
    const html = await renderCards(posts, profile)
    const links = [...html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)].map(match => match[0])
    for (const [index, post] of posts.entries()) {
      assert.match(links[index], new RegExp(`href="/blog/${post.slug}"`))
      assert.match(links[index], new RegExp(`aria-label="${post.title}"`))
      assert.equal(links[index].includes('class="article-current-profile"'), post.author === profile)
    }
    assert.doesNotMatch(html, /class="article-summary"/)
    assert.equal((html.match(/aria-hidden="true"/g) ?? []).length, 4, 'card numbers and arrows stay decorative')
  }
})

test('card summaries provide optional accessible descriptions without changing link names', async () => {
  const summary = '预览 <img src=x onerror=alert(1)> & "内容"'
  const posts = [
    { slug: 'preview', title: '有摘要的文章', summary, author: 'tangwz', created_at: 1797120000000 },
    { slug: 'title-only', title: '没有摘要的文章', summary: '', author: 'lixq', created_at: 1797120000000 },
    { slug: 'other-preview', title: '另一篇文章', summary: '另一段预览', author: 'lixq', created_at: 1797120000000 },
  ]
  for (const profile of ['tangwz', 'lixq']) {
    const html = await renderCards(posts, profile)
    const links = [...html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)].map(match => match[0])
    const ids = new Set()
    for (const [index, post] of posts.entries()) {
      const opening = links[index].match(/^<a\b[^>]*>/)[0]
      assert.ok(opening.includes(`aria-label="${post.title}"`))
      const descriptions = opening.match(/aria-describedby="([^"]+)"/)[1].split(' ')
      assert.equal(descriptions.length, post.summary ? 2 : 1, 'no dangling reference for absent summaries')
      if (post.summary) assert.ok(links[index].includes(`id="${descriptions[0]}" class="article-summary"`))
      for (const id of descriptions) {
        assert.ok(!ids.has(id), 'each card references its own descriptions')
        ids.add(id)
        assert.ok(links[index].includes(`id="${id}"`))
        assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1)
      }
    }
    assert.match(links[0], /预览 &lt;img src=x onerror=alert\(1\)&gt; &amp; &quot;内容&quot;/)
    assert.doesNotMatch(html, /<img\b/)
  }
})

test('title-named card links also describe their visible author and publication metadata', async () => {
  for (const profile of ['tangwz', 'lixq']) {
    const html = await renderCards([
      { slug: 'with-summary', title: '第一篇', summary: '摘要', author: 'tangwz', created_at: 1797120000000 },
      { slug: 'no-summary', title: '第二篇', summary: '', author: 'lixq', created_at: 1797120000000 },
    ], profile)
    const links = [...html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)].map(match => match[0])
    for (const [index, link] of links.entries()) {
      const ids = link.match(/aria-describedby="([^"]+)"/)[1].split(' ')
      assert.equal(ids.length, index === 0 ? 2 : 1)
      const metadataId = ids.at(-1)
      assert.ok(link.includes(`id="${metadataId}" class="article-meta"`))
      assert.ok(link.includes(index === 0 ? 'tangwz' : 'lixq'))
      assert.match(link, /2026\.12\.13/)
    }
  }
})

test('blank card titles fall back to the article slug and whitespace summaries add no description', async () => {
  for (const profile of ['tangwz', 'lixq']) {
    const html = await renderCards(['', ' \t　'].map((title, i) => ({
      slug: `legacy-${i}`, title, summary: ' \n　', author: profile, created_at: 1797120000000,
    })), profile)
    const links = [...html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)].map(match => match[0])
    assert.equal(links.length, 2)
    for (const [i, link] of links.entries()) {
      assert.ok(link.includes(`href="/blog/legacy-${i}"`))
      assert.ok(link.includes(`aria-label="legacy-${i}"`))
      assert.ok(link.includes(`<h3>legacy-${i}</h3>`))
      assert.doesNotMatch(link, /article-summary|home-summary-/)
      const id = link.match(/aria-describedby="([^" ]+)"/)[1]
      assert.ok(link.includes(`id="${id}" class="article-meta"`))
    }
  }
})

test('non-text card fields cannot break neighboring cards or add dangling descriptions', async () => {
  const html = await renderCards([
    { slug: 'legacy', title: 42, summary: { text: '旧数据' }, author: 'lixq', created_at: 1 },
    { slug: 'valid', title: '可读文章', summary: '摘要', author: 'tangwz', created_at: 2 },
  ])
  const [legacy, valid] = html.match(/<a\b[^>]*>[\s\S]*?<\/a>/g)
  assert.match(legacy, /aria-label="legacy"/)
  assert.match(legacy, /<h3>legacy<\/h3>/)
  assert.doesNotMatch(legacy, /home-summary-|article-summary|旧数据/)
  assert.match(valid, /aria-label="可读文章"/)
  assert.match(valid, /class="article-summary">摘要/)
})

test('malformed surrogate units are removed without damaging supplementary title characters', async () => {
  const html = await renderCards([{
    slug: 'unicode', title: '探索 🐈‍⬛ 与星河 \ud800 结束', summary: '照片 🎞️ 与旅行 🧳', author: 'tangwz', created_at: 1,
  }])
  const link = html.match(/<a\b[^>]*>[\s\S]*?<\/a>/)[0]
  assert.match(link, /aria-label="探索 🐈‍⬛ 与星河 结束"/)
  assert.match(link, /<h3>探索 🐈‍⬛ 与星河 结束<\/h3>/)
  assert.match(link, /class="article-summary">照片 🎞️ 与旅行 🧳<\/p>/)
  assert.doesNotMatch(link, /[\ud800-\udfff]/u)
})

test('C1-only card text falls back while next-line controls preserve readable word boundaries', async () => {
  const html = await renderCards([
    { slug: 'control-title', title: '\u009b', summary: '\u009f', author: 'lixq', created_at: 1 },
    { slug: 'next-line', title: '第一\u0085第二', summary: '音乐\u0085🎼\u009b', author: 'tangwz', created_at: 2 },
  ])
  const links = html.match(/<a\b[^>]*>[\s\S]*?<\/a>/g)
  assert.match(links[0], /aria-label="control-title"/)
  assert.doesNotMatch(links[0], /article-summary|home-summary-/)
  assert.match(links[1], /aria-label="第一 第二"/)
  assert.match(links[1], /class="article-summary">音乐 🎼<\/p>/)
  assert.doesNotMatch(html, /[\u0080-\u009f]/u)
})

test('soft-hyphen-only cards use a visible fallback without empty summary descriptions', async () => {
  const html = await renderCards([{ slug: 'readable', title: '­', summary: '­', author: 'lixq', created_at: 1 }])
  assert.match(html, /aria-label="readable"/)
  assert.match(html, /<h3>readable<\/h3>/)
  assert.doesNotMatch(html, /article-summary|home-summary-|­/u)
})

test('bidi formatting controls are removed from visible and accessible card text', async () => {
  const html = await renderCards([{
    slug: 'direction', title: 'PayPa\u202eexe', summary: 'safe\u2066 hidden\u2069 text', author: 'tangwz', created_at: 1,
  }])
  const link = html.match(/<a\b[^>]*>[\s\S]*?<\/a>/)[0]
  assert.match(link, /aria-label="PayPaexe"/)
  assert.match(link, /class="article-summary">safe hidden text/)
  assert.doesNotMatch(link, /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u)
})

test('control-only card fields fall back to a visible title without dangling descriptions', async () => {
  const html = await renderCards([{ slug: 'legacy-control', title: '\u0001\u007f', summary: '\u0000\u001b', author: 'lixq', created_at: 1 }])
  assert.match(html, /aria-label="legacy-control"/)
  assert.match(html, /<h3>legacy-control<\/h3>/)
  assert.doesNotMatch(html, /home-summary-|article-summary|[\u0000-\u0008\u000e-\u001f\u007f]/u)
})

test('two card lists for the same profile do not share description IDs', async () => {
  const html = await renderCards([{ slug: 'one', title: '同一篇', summary: '摘要', author: 'lixq', created_at: 1797120000000 }], 'lixq', 2)
  const links = [...html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)].map(match => match[0])
  assert.equal(links.length, 2)
  const ids = links.flatMap(link => {
    const refs = link.match(/aria-describedby="([^"]+)"/)[1].split(' ')
    for (const id of refs) assert.ok(link.includes(`id="${id}"`))
    return refs
  })
  assert.equal(new Set(ids).size, 4)
  assert.match(source, /const cardsId = useId\(\)/)
})

test('marker-free recent cards retain explicit list semantics and native ordered items', async () => {
  const style = compileStyle({ source: descriptor.styles[0].content, filename: 'HomeManagementPanel.vue', id: 'home-card-list', scoped: true })
  assert.deepEqual(style.errors, [])
  assert.match(style.code, /\.latest-list\[data-v-home-card-list\]\s*\{[^}]*list-style:\s*none;/)

  for (const profile of ['tangwz', 'lixq']) {
    for (const count of [1, 3]) {
      const posts = Array.from({ length: count }, (_, index) => ({
        slug: `article-${index}`, title: `文章 ${index + 1}`, summary: '', author: profile, created_at: 1797120000000,
      }))
      const html = await renderCards(posts, profile)
      assert.match(html, /^<ol\b[^>]*\brole="list"[^>]*>/,
        'explicit list semantics survive list-style:none in WebKit accessibility trees')
      assert.equal((html.match(/<li\b/g) ?? []).length, count)
      assert.equal((html.match(/<a\b/g) ?? []).length, count)
      assert.doesNotMatch(html, /role="(?:presentation|none)"|tabindex=/)
    }
  }
})

test('keyboard-visible card focus reveals the full title while idle previews stay bounded', async () => {
  const style = compileStyle({ source: descriptor.styles[0].content, filename: 'HomeManagementPanel.vue', id: 'home-stage16-cards', scoped: true })
  assert.deepEqual(style.errors, [])
  assert.match(style.code, /\.article-copy h3[^}]*-webkit-line-clamp:\s*2;/)
  assert.match(style.code, /\.latest-article:focus-visible h3\[data-v-home-stage16-cards\]\s*\{\s*-webkit-line-clamp:\s*unset;\s*\}/)
  assert.doesNotMatch(style.code, /\.latest-article:hover h3[^}]*-webkit-line-clamp:/)
  assert.match(style.code, /\.latest-article\[data-v-home-stage16-cards\]\s*\{[^}]*display:\s*grid;[^}]*transition:\s*border-color 0\.2s;/)
  assert.doesNotMatch(style.code, /\.article-copy(?: h3)?\[data-v-home-stage16-cards\]\s*\{[^}]*[;{]\s*(?:position:\s*absolute|(?:max-)?height:|transition:)/)
  assert.match(style.code, /\.article-summary[^}]*-webkit-line-clamp:\s*2;/)

  const title = '无需额外点击即可读完的长标题'.repeat(20)
  for (const profile of ['tangwz', 'lixq']) {
    const html = await renderCards([{ slug: 'full-title', title, summary: '摘要仍为两行预览', author: profile, created_at: 1797120000000 }], profile)
    assert.ok(html.includes(`aria-label="${title}"`))
    assert.ok(html.includes(`<h3>${title}</h3>`))
    assert.equal((html.match(/<a\b/g) ?? []).length, 1)
    assert.match(html, /class="article-current-profile">当前主页/)
    assert.doesNotMatch(html, /tabindex=|<button\b|<input\b/)
  }
})

test('keyboard-visible card focus reveals the full summary without expanding idle or hovered previews', async () => {
  const style = compileStyle({ source: descriptor.styles[0].content, filename: 'HomeView.vue', id: 'home-card-summary', scoped: true })
  assert.deepEqual(style.errors, [])
  assert.match(style.code, /\.article-summary[^}]*-webkit-line-clamp:\s*2;/)
  assert.match(style.code, /\.latest-article:focus-visible \.article-summary\[data-v-home-card-summary\]\s*\{\s*-webkit-line-clamp:\s*unset;\s*\}/,
    'keyboard readers must be able to see the complete description of a focused article link')
  assert.doesNotMatch(style.code, /\.latest-article:hover \.article-summary[^}]*-webkit-line-clamp:/)
  const summary = '键盘阅读时应完整显示的摘要'.repeat(30)
  for (const profile of ['tangwz', 'lixq']) {
    const html = await renderCards([{ slug: 'full-summary', title: '文章标题', summary, author: profile, created_at: 1797120000000 }], profile)
    assert.ok(html.includes(`class="article-summary">${summary}</p>`))
    assert.match(html, /aria-label="文章标题" aria-describedby="[^"]+"/)
    assert.equal((html.match(/<a\b/g) ?? []).length, 1)
    assert.doesNotMatch(html, /tabindex=|<button\b/)
  }
})

test('recent article cards identify authors matching the active profile without changing article links', () => {
  const template = compileTemplate({ source: descriptor.template.content, filename: 'HomeManagementPanel.vue', id: 'home-stage16-cards' })
  assert.deepEqual(template.errors, [])
  assert.match(template.code, /post\.author === _ctx\.profileKey/)
  assert.match(template.code, /class: "article-current-profile"/)
  assert.match(template.code, /当前主页/)
  assert.match(template.code, /name: 'blog-post'/)
  assert.match(template.code, /params: \{ slug: post\.slug \}/)
  assert.match(source, /fetchPosts\(3, 0, controller\.signal\)/)
})

test('the profile badge remains noninteractive and article cards retain keyboard focus and reduced motion', () => {
  const style = compileStyle({ source: descriptor.styles[0].content, filename: 'HomeManagementPanel.vue', id: 'home-stage16-cards', scoped: true })
  assert.deepEqual(style.errors, [])
  assert.match(style.code, /\.article-meta \.article-current-profile[^}]*border-radius:\s*999px/)
  assert.match(style.code, /\.latest-article\[data-v-home-stage16-cards\]:focus-visible/)
  assert.match(style.code, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.latest-article\[data-v-home-stage16-cards\]\s*\{[^}]*transition:\s*none/)
  assert.match(style.code, /\.latest-article[^}]*min-height:\s*100%/)
  assert.match(source, /class="latest-article"/)
})
