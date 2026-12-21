import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const aboutSource = readFileSync(resolve(process.cwd(), 'src/views/AboutView.vue'), 'utf8')
const notFoundSource = readFileSync(resolve(process.cwd(), 'src/views/NotFoundView.vue'), 'utf8')

describe('AboutView and NotFoundView polish', () => {
  it('AboutView retains liquid glass and only the visitor-facing profile, architecture, visits, and timeline content', () => {
    assert.match(aboutSource, /\.liquid-glass\s*\{/)
    assert.match(aboutSource, /backdrop-filter:\s*blur\(/)
    assert.match(aboutSource, /class="about-columns"/)
    assert.match(aboutSource, /class="about-main-column"/)
    assert.match(aboutSource, /class="card-title">我们<\/h2>/)
    assert.match(aboutSource, /class="card-title">技术架构与约定<\/h2>/)
    assert.match(aboutSource, /class="card-title">访客足迹<\/h2>/)
    assert.match(aboutSource, /<AboutTimelineSection\s+class="about-timeline-column"\s*\/>/)
    assert.doesNotMatch(aboutSource, /quickEntries|recentUpdates|快捷入口|近期更新联动/)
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
