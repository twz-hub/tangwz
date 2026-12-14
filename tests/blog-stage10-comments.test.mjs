import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const readSource = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const transpile = source => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const componentCode = transpile(compileScript(parse(readSource('../src/components/BlogComments.vue')).descriptor, {
  id: 'stage10-comments', inlineTemplate: true,
}).content)
const storeCode = transpile(readSource('../src/lib/blog-local-comments.ts'))

// Render the compiled SFC with real Vue reactivity, props, refs and event bindings.
// A fresh module context models a reload; browser storage and network must never be reached.
function mount(t, slugs = ['first']) {
  const accesses = []
  const guarded = Object.fromEntries(['localStorage', 'sessionStorage', 'indexedDB', 'fetch', 'XMLHttpRequest', 'WebSocket', 'navigator'].map(name => [name, {
    get() { accesses.push(name); throw new Error(`Unexpected browser access: ${name}`) },
  }]))
  const globals = Object.defineProperties({ window: Object.defineProperties({}, guarded) }, guarded)
  const store = load(storeCode, { vue })
  const component = load(componentCode, { vue, '@/lib/blog-local-comments': store }).default
  function load(code, imports) {
    const module = { exports: {} }
    vm.runInNewContext(code, { ...globals, module, exports: module.exports, require(id) {
      assert.ok(Object.hasOwn(imports, id), `unexpected import: ${id}`)
      return imports[id]
    } })
    return module.exports
  }

  let focused = null
  class Node {
    constructor(type, text = '') { this.type = type; this.text = text; this.parent = null; this.children = []; this.props = {}; this.value = '' }
    focus() { focused = this }
  }
  function remove(node) {
    const siblings = node.parent?.children
    if (siblings) siblings.splice(siblings.indexOf(node), 1)
    node.parent = null
  }
  const renderer = vue.createRenderer({
    createElement: type => new Node(type),
    createText: text => new Node('#text', text),
    createComment: text => new Node('#comment', text),
    setText: (node, text) => { node.text = text },
    setElementText: (node, text) => { node.children = []; node.text = text },
    parentNode: node => node.parent,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    insert(node, parent, anchor = null) {
      if (node.parent) remove(node)
      node.parent = parent
      parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, node)
    },
    remove,
    patchProp(node, key, _old, value) {
      if (key === 'value') node.value = value ?? ''
      if (value == null) delete node.props[key]
      else node.props[key] = value
    },
  })
  const props = vue.reactive({ slugs })
  const app = renderer.createApp({ render: () => vue.h('div', props.slugs.map(slug => vue.h(component, { key: slug, slug }))) })
  const root = new Node('root')
  app.mount(root)
  t.after(() => { app.unmount(); assert.deepEqual(accesses, []) })

  const all = (type, node = root) => [...(node.type === type ? [node] : []), ...node.children.flatMap(child => all(type, child))]
  const text = node => node.text + node.children.filter(child => child.type !== '#comment').map(text).join('')
  const field = () => all('textarea')[0]
  const button = label => all('button').find(node => text(node) === label)
  const message = role => all('p').find(node => node.props.role === role)
  async function fire(node, event, props = {}) {
    assert.equal(typeof node.props[event], 'function', `missing ${event} on ${node.type}`)
    const details = { currentTarget: node, target: node, prevented: false, preventDefault() { this.prevented = true }, ...props }
    node.props[event](details)
    await vue.nextTick()
    return details.prevented
  }
  return {
    all, text, field, message, button, props, fire, store, limits: store,
    previews: () => all('li').map(node => text(all('p', node)[0])),
    type: (value, event) => { field().value = value; return fire(field(), 'onInput', event) },
    submit: () => fire(all('form')[0], 'onSubmit'),
    async navigate(slug) { props.slugs[0] = slug; await vue.nextTick() },
    get focused() { return focused },
  }
}

test('mounted comments explain the private preview boundary and render literal plain text', async t => {
  const h = mount(t, ['first', 'second'])
  const sections = h.all('section')
  assert.equal(sections.length, 2)
  for (const section of sections) {
    const content = h.text(section)
    const [field] = h.all('textarea', section)
    assert.equal(section.props['aria-labelledby'], h.all('h2', section)[0].props.id)
    assert.equal(h.all('label', section)[0].props.for, field.props.id)
    assert.match(content, /没有公开评论服务.*不会上传.*不会显示给其他读者/s)
    assert.match(content, /会话内存中，离开本页仍可导航返回查看；刷新或关闭标签页后清空/)
    assert.equal(h.all('input', section).length, 0)
    assert.equal(field.props.autocomplete, 'off')
    assert.equal(field.props.name, undefined)
  }
  assert.notEqual(h.all('textarea')[0].props.id, h.all('textarea')[1].props.id)
  assert.equal(h.button('加入预览').props.type, 'submit')
  const payload = '<img src="/not-an-image" onerror="x">\n**纯文本**'
  await h.type(`  ${payload}  `)
  assert.equal(h.store.getBlogLocalComments('first').draft, `  ${payload}  `)
  assert.equal(await h.submit(), true, 'the form prevents native navigation')
  assert.deepEqual(Array.from(h.store.getBlogLocalComments('first').previews, item => item.text), [payload])
  assert.equal(h.store.getBlogLocalComments('second').previews.length, 0)
  assert.deepEqual(h.previews(), [payload])
  assert.equal(h.all('img').length, 0)
  assert.equal(h.all('p').some(node => 'innerHTML' in node.props), false)
  assert.equal(h.field().value, '')
  assert.match(h.text(h.message('status')), /已加入本页预览/)
})

test('drafts and previews follow each article, and delete or clear only affects that article', async t => {
  const h = mount(t)
  await h.type('第一篇预览'); await h.submit(); await h.type('第一篇未完成的草稿')
  const firstEditor = h.field()
  await h.navigate('second')
  assert.notEqual(h.field(), firstEditor)
  assert.equal(h.field().value, '')
  assert.deepEqual(h.previews(), [])
  await h.type('第二篇预览'); await h.submit(); await h.type('第二篇草稿')
  await h.navigate('first')
  assert.equal(h.field().value, '第一篇未完成的草稿')
  assert.deepEqual(h.previews(), ['第一篇预览'])
  const remove = h.button('删除')
  assert.equal(remove.props['aria-label'], '删除第 1 条预览')
  await h.fire(remove, 'onClick')
  assert.deepEqual(h.previews(), [])
  assert.equal(h.field().value, '第一篇未完成的草稿')
  assert.equal(h.focused?.type, 'textarea')
  assert.match(h.text(h.message('status')), /已删除/)
  await h.navigate('second')
  assert.deepEqual(h.previews(), ['第二篇预览'])
  assert.equal(h.field().value, '第二篇草稿')
  await h.fire(h.button('清空本篇草稿和预览'), 'onClick')
  assert.deepEqual(h.previews(), [])
  assert.equal(h.field().value, '')
  assert.equal(h.focused?.type, 'textarea')
  assert.match(h.text(h.message('status')), /已清空/)
  await h.navigate('first')
  assert.equal(h.field().value, '第一篇未完成的草稿')
  assert.equal(h.text(h.message('status')), '')
})

test('blank, overlong and control-character input are handled accessibly, and previews are bounded', async t => {
  const h = mount(t)
  await h.type(' \n '); assert.equal(h.store.getBlogLocalComments('first').draft, ' \n '); await h.submit()
  const error = h.message('alert')
  assert.match(h.text(error), /请先输入/)
  assert.equal(h.field().props['aria-invalid'], 'true')
  assert.ok(h.field().props['aria-describedby'].split(' ').includes(error.props.id))
  assert.equal(h.focused?.type, 'textarea')
  await h.type('好'.repeat(h.limits.COMMENT_MAX_LENGTH + 1))
  assert.equal(h.field().props.maxlength, h.limits.COMMENT_MAX_LENGTH)
  assert.equal(h.field().value, ' \n ')
  assert.match(h.text(h.message('alert')), /不能超过/)
  await h.type('不可\u0000见'); await h.submit()
  assert.match(h.text(h.message('alert')), /控制字符/)
  assert.deepEqual(h.previews(), [])
  const limit = '好'.repeat(h.limits.COMMENT_MAX_LENGTH)
  for (let i = 0; i < h.limits.MAX_COMMENT_PREVIEWS; i++) {
    await h.type(i ? `预览 ${i}` : limit); await h.submit()
  }
  assert.equal(h.message('alert'), undefined)
  assert.equal(h.field().props['aria-invalid'], undefined)
  await h.type('应保留的草稿'); await h.submit()
  assert.equal(h.previews().length, h.limits.MAX_COMMENT_PREVIEWS)
  assert.equal(h.previews()[0], limit)
  assert.equal(h.field().value, '应保留的草稿')
  assert.match(h.text(h.message('alert')), /请先删除一条/)
  await h.fire(h.button('删除'), 'onClick'); await h.submit()
  assert.equal(h.previews().at(-1), '应保留的草稿')
  assert.equal(h.field().value, '')
})

test('IME enter and unfinished composition never add previews or leak across slugs', async t => {
  const h = mount(t)
  const instance = h.all('textarea')[0]
  const invoke = (field, event, props = {}) => {
    assert.equal(typeof field.props[event], 'function')
    const details = { currentTarget: field, target: field, prevented: false, preventDefault() { this.prevented = true }, ...props }
    field.props[event](details)
    return details.prevented
  }
  const shortcut = { key: 'Enter', ctrlKey: true }
  await h.type('先写')
  assert.equal(invoke(instance, 'onKeydown', { ...shortcut, isComposing: true }), false)
  assert.equal(invoke(instance, 'onKeydown', { ...shortcut, keyCode: 229 }), false)
  assert.equal(invoke(instance, 'onKeydown', { key: 'Enter' }), false)
  invoke(instance, 'onCompositionstart')
  instance.value = '先写zhong'
  assert.equal(invoke(instance, 'onKeydown', shortcut), false)
  await h.submit()
  assert.equal(h.store.getBlogLocalComments('first').previews.length, 0)
  instance.value = '先写中文'
  invoke(instance, 'onCompositionend')
  assert.equal(invoke(instance, 'onKeydown', { key: 'Enter', metaKey: true }), true)
  assert.deepEqual(Array.from(h.store.getBlogLocalComments('first').previews, item => item.text), ['先写中文'])
  instance.value = '原草稿'
  invoke(instance, 'onInput')
  invoke(instance, 'onCompositionstart'); instance.value = '原草稿weijieshu'
  await h.navigate('next')
  invoke(instance, 'onCompositionend'); invoke(instance, 'onInput')
  assert.equal(h.field().value, '')
  assert.deepEqual(h.previews(), [])
  await h.navigate('first')
  assert.equal(h.field().value, '原草稿')
})

test('the bounded memory store survives article navigation but not a fresh page', async t => {
  const h = mount(t, ['article-0'])
  await h.type('最早的草稿')
  for (let i = 1; i < h.limits.MAX_COMMENT_ARTICLES; i++) {
    await h.navigate(`article-${i}`); await h.type(`草稿 ${i}`)
  }
  await h.navigate('article-0'); await h.type('更新后的草稿')
  await h.navigate('overflow'); await h.type('新篇的草稿')
  await h.navigate('article-1')
  assert.equal(h.field().value, '')
  await h.navigate('article-0')
  assert.equal(h.field().value, '更新后的草稿')
  await h.submit(); await h.type('不会写入存储')
  const reload = mount(t, ['article-0'])
  assert.equal(reload.field().value, '')
  assert.deepEqual(reload.previews(), [])
})
