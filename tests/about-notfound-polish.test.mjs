import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const aboutSource = readFileSync(resolve(process.cwd(), 'src/views/AboutView.vue'), 'utf8')
const notFoundSource = readFileSync(resolve(process.cwd(), 'src/views/NotFoundView.vue'), 'utf8')

describe('AboutView and NotFoundView polish', () => {
  it('AboutView includes liquid-glass styling, quick-entry links, and recent-updates linkage', () => {
    assert.match(aboutSource, /\.liquid-glass\s*\{/)
    assert.match(aboutSource, /backdrop-filter:\s*blur\(18px\)/)
    assert.match(aboutSource, /quickEntries/)
    assert.match(aboutSource, /to:\s*'\/'/)
    assert.match(aboutSource, /to:\s*'\/love'/)
    assert.match(aboutSource, /to:\s*'\/guestbook'/)
    assert.match(aboutSource, /to:\s*'\/blog'/)
    assert.match(aboutSource, /recentUpdates/)
    assert.match(aboutSource, /近期更新联动/)
  })

  it('NotFoundView includes liquid-glass styling, quick-entry links, and recovery actions', () => {
    assert.match(notFoundSource, /\.liquid-glass\s*\{/)
    assert.match(notFoundSource, /backdrop-filter:\s*blur\(18px\)/)
    assert.match(notFoundSource, /url:\s*'\/'/)
    assert.match(notFoundSource, /url:\s*'\/blog'/)
    assert.match(notFoundSource, /url:\s*'\/about'/)
    assert.match(notFoundSource, /url:\s*'\/guestbook'/)
    assert.match(notFoundSource, /recovery-actions/)
    assert.match(notFoundSource, /goBack/)
    assert.match(notFoundSource, /goHome/)
  })
})
