import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const aboutSource = readFileSync(resolve(process.cwd(), 'src/views/AboutView.vue'), 'utf8')

describe('AboutView profile and printable resume', () => {
  it('renders skill visualization progress bars and groups', () => {
    assert.match(aboutSource, /skillHighlights/)
    assert.match(aboutSource, /role="progressbar"/)
    assert.match(aboutSource, /skill-bar-fill/)
  })

  it('renders contact cards with one-click copy feedback', () => {
    assert.match(aboutSource, /contactCards/)
    assert.match(aboutSource, /async function copyContact\(/)
    assert.match(aboutSource, /copiedContactKey/)
    assert.match(aboutSource, /contactFeedback/)
  })

  it('provides printable resume export button and @media print styles', () => {
    assert.match(aboutSource, /function exportPrintableResume\(/)
    assert.match(aboutSource, /导出打印版简历/)
    assert.match(aboutSource, /window\.print\(\)/)
    assert.match(aboutSource, /@media print\s*\{/)
  })
})
