import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = readFileSync(new URL('../src/views/HubView.vue', import.meta.url), 'utf8')

test('the couple-space heart uses the site pink accent instead of inheriting white', () => {
  const rule = source.match(/\.heart\s*\{([^}]*)\}/)?.[1]

  assert.ok(rule, 'HubView should define the couple-space heart style')
  assert.match(rule, /color:\s*var\(--accent-pink\)/)
  assert.doesNotMatch(rule, /color:\s*#fff\b/i)
})
