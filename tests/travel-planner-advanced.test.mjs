import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const src = readFileSync('src/components/travel/TripPlannerPanel.vue', 'utf8')

test('TripPlannerPanel wires drag-and-drop and accessible up/down controls', () => {
  assert.match(src, /draggable="true"/)
  assert.match(src, /@dragstart="onScheduleDragStart\(index\)"/)
  assert.match(src, /@drop\.prevent="onScheduleDrop\(index\)"/)
  assert.match(src, /@click="moveScheduleItem\(index, index - 1\)"/)
  assert.match(src, /@click="moveScheduleItem\(index, index \+ 1\)"/)
  assert.match(src, /:aria-label="`上移 \$\{item\.title\}`"/)
  assert.match(src, /:aria-label="`下移 \$\{item\.title\}`"/)
})

test('TripPlannerPanel renders horizontal budget breakdown bar chart by category', () => {
  assert.match(src, /SCHEDULE_CATEGORY_LABELS/)
  assert.match(src, /transport:\s*'交通'/)
  assert.match(src, /lodging:\s*'住宿'/)
  assert.match(src, /food:\s*'餐饮'/)
  assert.match(src, /ticket:\s*'门票'/)
  assert.match(src, /const budgetBreakdown = computed/)
  assert.match(src, /class="planner-budget-chart"/)
  assert.match(src, /class="planner-budget-bar-fill"/)
})

test('TripPlannerPanel supports copying and downloading .txt and .md share cards', () => {
  assert.match(src, /async function exportShareCard\(\): Promise<void>/)
  assert.match(src, /function downloadShareCard\(format: 'txt' \| 'md'\): void/)
  assert.match(src, /@click="downloadShareCard\('txt'\)"/)
  assert.match(src, /@click="downloadShareCard\('md'\)"/)
})
