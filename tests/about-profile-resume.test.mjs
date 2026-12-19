import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const aboutSource = readFileSync(resolve(process.cwd(), 'src/views/AboutView.vue'), 'utf8')

describe('AboutView profile and printable resume', () => {
  it('renders skill visualization progress bars and groups', () => {
    assert.match(aboutSource, /skillHighlights/)
    assert.match(aboutSource, /role="progressbar"[^>]*:aria-label="`\$\{skill\.name\}熟练度`"/)
    assert.match(aboutSource, /skill-bar-fill/)
  })

  it('exposes interactive skill nodes as a group while retaining the static radar image', () => {
    const graph = readFileSync(new URL('../src/components/about/AboutSkillGraph.vue', import.meta.url), 'utf8')
    assert.match(graph, /<svg\b[^>]*class="skill-svg"[^>]*role="group"[^>]*>/)
    assert.match(graph, /<g\b[^>]*role="button"[^>]*tabindex="0"/)
    assert.match(graph, /@keydown\.enter="selectSkill\(node\.id\)"/)
    assert.match(graph, /@keydown\.space\.prevent="selectSkill\(node\.id\)"/)
    assert.match(graph, /<svg\b[^>]*role="img"[^>]*>/)
  })

  it('keeps the filtered skill matrix copy as a visitor self-service feature', () => {
    const graph = readFileSync(new URL('../src/components/about/AboutSkillGraph.vue', import.meta.url), 'utf8')
    assert.match(graph, /const nodes = filteredNodes\.value/)
    assert.match(graph, /formatSkillMatrixMarkdown\(nodes\)/)
    assert.match(graph, /empty: '当前筛选没有可复制的技能矩阵。'/)
    assert.doesNotMatch(graph, /filteredNodes\.value\.length > 0 \? filteredNodes\.value : skillNodes/)
    assert.match(graph, /aria-label="复制 Markdown 技能矩阵"/)
    assert.match(graph, /@click="copySkillMatrix"/)
  })

  it('renders contact cards with one-click copy feedback', () => {
    assert.match(aboutSource, /contactCards/)
    assert.match(aboutSource, /async function copyContact\(/)
    assert.match(aboutSource, /copiedContactKey/)
    assert.match(aboutSource, /result === 'copied' \? key : null/)
    assert.match(aboutSource, /<CopyActionFeedback/)
    assert.match(aboutSource, /resetContactCopy/)
  })

  it('provides printable resume export button and @media print styles', () => {
    assert.match(aboutSource, /function exportPrintableResume\(/)
    assert.match(aboutSource, /导出打印版简历/)
    assert.match(aboutSource, /window\.print\(\)/)
    assert.match(aboutSource, /@media print\s*\{/)
  })
})
