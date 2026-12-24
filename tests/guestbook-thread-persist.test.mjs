import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { parseGuestbookStickers } from '../src/lib/guestbook-stickers.ts'

const source = readFileSync(new URL('../src/components/guestbook/GuestbookThreadNode.vue', import.meta.url), 'utf8')
const descriptor = parse(source).descriptor
const compiled = ts.transpileModule(compileScript(descriptor, { id: 'guestbook-thread', inlineTemplate: true }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const componentModule = { exports: {} }
vm.runInNewContext(compiled, {
  module: componentModule,
  exports: componentModule.exports,
  require(id) {
    if (id === 'vue') return vue
    if (id === '@/lib/guestbook-stickers') return { parseGuestbookStickers }
    assert.fail(`Unexpected dependency ${id}`)
  },
})

function element(type, text = '') {
  return { type, text, props: {}, children: [], parent: null, focus() {} }
}

function remove(node) {
  if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
  node.parent = null
}

const renderer = vue.createRenderer({
  createElement: type => element(type),
  createText: text => element('#text', text),
  createComment: text => element('#comment', text),
  setText(node, text) { node.text = text },
  setElementText(node, text) { node.text = text; node.children = [] },
  patchProp(node, key, _previous, value) { node.props[key] = value },
  parentNode: node => node.parent,
  nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
  remove,
  insertStaticContent(content, parent, anchor = null) {
    const node = element('#static', content)
    parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, node)
    node.parent = parent
    return [node, node]
  },
  insert(node, parent, anchor = null) {
    remove(node)
    parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, node)
    node.parent = parent
  },
})

const text = node => node.text + node.children.map(text).join('')
const all = (root, type) => [...(root.type === type ? [root] : []), ...root.children.flatMap(child => all(child, type))]

test('reply list displays author, absolute date, sticker content, nesting context, and reply action', t => {
  const rootMessage = { id: 1, nickname: '主楼作者', content: '主楼', created_at: Date.UTC(2026, 11, 20), parent_id: null }
  const firstReply = { id: 2, nickname: '访客甲', content: '先回一句', created_at: Date.UTC(2026, 11, 21), parent_id: 1 }
  const nestedReply = { id: 3, nickname: '访客乙', content: '再回一句 [比心]', created_at: Date.UTC(2026, 11, 22), parent_id: 2 }
  const events = []
  const root = element('root')
  const app = renderer.createApp({
    render: () => vue.h(componentModule.exports.default, {
      rootMessage,
      replies: [nestedReply, firstReply],
      formatDate: timestamp => `绝对日期 ${new Date(timestamp).getUTCDate()}`,
      onReply: (message, isNested) => events.push({ id: message.id, isNested }),
    }),
  })
  app.mount(root)
  t.after(() => app.unmount())

  const rendered = text(root)
  assert.ok(all(root, 'section').some(node => node.props['aria-label'] === '留言回复'))
  assert.match(rendered, /访客甲/)
  assert.match(rendered, /访客乙/)
  assert.match(rendered, /绝对日期 21/)
  assert.match(rendered, /绝对日期 22/)
  assert.match(rendered, /回复 @访客甲/)
  assert.match(rendered, /比心/)

  const rows = all(root, 'li')
  assert.equal(rows.length, 2)
  assert.deepEqual(all(root, 'strong').map(node => text(node)), ['访客甲', '访客乙'])
  const date = all(root, 'time').find(node => node.props.datetime === new Date(nestedReply.created_at).toISOString())
  assert.ok(date)

  const replyButton = all(root, 'button').find(node => node.props['aria-label'] === '回复 访客乙')
  assert.ok(replyButton)
  replyButton.props.onClick()
  assert.deepEqual(events, [{ id: 3, isNested: true }])
})
