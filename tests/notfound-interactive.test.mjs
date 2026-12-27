import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import vm from 'node:vm'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'

const notFoundSource = readFileSync(resolve(process.cwd(), 'src/views/NotFoundView.vue'), 'utf8')

function notFoundMethods(window) {
  const descriptor = parse(notFoundSource, { filename: 'NotFoundView.vue' }).descriptor
  const module = { exports: {} }
  const script = ts.transpileModule(descriptor.script.content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInNewContext(script, {
    module,
    exports: module.exports,
    window,
    require(id) {
      assert.equal(id, '@/config/site-names')
      return { lixqName: 'Lixq', tangwzName: 'Tangwz' }
    },
  })
  return module.exports.default.methods
}

describe('NotFoundView interactive features', () => {
  it('includes star mini-game state, controls, and reset logic', () => {
    assert.match(notFoundSource, /foundStarsCount/)
    assert.match(notFoundSource, /starTargetIndex/)
    assert.match(notFoundSource, /findStar\(/)
    assert.match(notFoundSource, /resetStarGame\(/)
    assert.match(notFoundSource, /寻找丢失的星星/)
  })

  it('includes random entrance navigation', () => {
    assert.match(notFoundSource, /goRandomEntrance\(/)
    assert.match(notFoundSource, /随机推荐入口/)
    assert.match(notFoundSource, /随机逛逛/)
  })

  it('includes site search input and filtered suggestions', () => {
    assert.match(notFoundSource, /searchQuery/)
    assert.match(notFoundSource, /searchSuggestions/)
    assert.match(notFoundSource, /id="nf-search-input"/)
    assert.match(notFoundSource, /v-for="item in searchSuggestions"/)
  })

  it('returns home instead of following an unavailable history entry', () => {
    let backCalls = 0
    const assigned = []
    const methods = notFoundMethods({
      history: { length: 2, state: { back: null }, back: () => backCalls++ },
      location: { assign: (path) => assigned.push(path) },
    })

    methods.goBack.call({})

    assert.equal(backCalls, 0)
    assert.deepEqual(assigned, ['/'])
  })

  it('uses browser back when the router confirms a previous app entry', () => {
    let backCalls = 0
    const assigned = []
    const methods = notFoundMethods({
      history: { length: 2, state: { back: '/blog' }, back: () => backCalls++ },
      location: { assign: (path) => assigned.push(path) },
    })

    methods.goBack.call({})

    assert.equal(backCalls, 1)
    assert.deepEqual(assigned, [])
  })
})
