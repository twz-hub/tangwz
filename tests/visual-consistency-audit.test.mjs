import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

function readPageStyles(rel) {
  const pageUrl = new URL(`../${rel}`, import.meta.url)
  const source = readFileSync(pageUrl, 'utf8')
  return [...source.matchAll(/<style\b([^>]*)>([\s\S]*?)<\/style>/g)]
    .filter(([, attributes]) => !/\bsrc\s*=/.test(attributes))
    .map(([, , inline]) => inline)
    .join('\n')
}

const TARGET_FILES = [
  'src/views/TravelView.vue',
  'src/views/YearbookView.vue',
  'src/views/GuestbookView.vue',
  'src/views/TodosView.vue',
  'src/components/HubDataCards.vue',
]

test('all 5 pages/components use unified card radius (12px) without legacy 10px/14px/15px/0.75rem/1rem drift', () => {
  for (const rel of TARGET_FILES) {
    const style = readPageStyles(rel)
    assert.ok(style.length > 0, `${rel} should have a <style> block`)
    assert.doesNotMatch(style, /border-radius:\s*(10px|14px|15px|0\.75rem|1rem)\b/, `${rel} has un-unified border-radius`)
    assert.match(style, /border-radius:\s*12px\b/, `${rel} should use 12px card radius`)
  }
})

test('all 5 pages/components avoid sub-11px micro font-size', () => {
  for (const rel of TARGET_FILES) {
    const style = readPageStyles(rel)
    assert.doesNotMatch(style, /font-size:\s*(10px|10\.5px)\b/, `${rel} has sub-11px font-size`)
  }
})
