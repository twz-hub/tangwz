import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const notFoundSource = readFileSync(resolve(process.cwd(), 'src/views/NotFoundView.vue'), 'utf8')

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
})
