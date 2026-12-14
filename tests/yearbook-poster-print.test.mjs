import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const viewSrc = readFileSync('src/views/YearbookView.vue', 'utf8')
const printPanelSrc = readFileSync('src/components/yearbook/YearbookPrintPanel.vue', 'utf8')

test('YearbookView renders annual poster preview card with keywords, featured photos, milestone summary and theme switching', () => {
  assert.match(viewSrc, /const posterPreviewCard = computed/)
  assert.match(viewSrc, /class="yb-poster-preview-card"/)
  assert.match(viewSrc, /精选照片 \{\{ posterPreviewCard\.featuredPhotos \}\} 张/)
  assert.match(viewSrc, /posterPreviewCard\.milestoneSummary/)
  assert.match(viewSrc, /v-for="kw in posterPreviewCard\.keywords"/)
  assert.match(viewSrc, /@click="posterTheme = t\.key"/)
})

test('YearbookView and YearbookPrintPanel optimize @media print layout and hide non-print controls', () => {
  assert.match(viewSrc, /@media print/)
  assert.match(viewSrc, /\.yb-chips/)
  assert.match(viewSrc, /\.yb-poster-preview-card/)
  assert.match(viewSrc, /page-break-inside: avoid/)
  assert.match(printPanelSrc, /@media print/)
  assert.match(printPanelSrc, /\.ybp-actions/)
  assert.match(printPanelSrc, /\.ybp-controls/)
  assert.match(printPanelSrc, /page-break-inside: avoid/)
})
