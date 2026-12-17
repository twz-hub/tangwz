import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const readView = (name) => readFileSync(resolve(root, 'src/views', name), 'utf8')

const AUDITED_VIEWS = [
  'TravelView.vue',
  'YearbookView.vue',
  'GuestbookView.vue',
  'TodosView.vue',
  'HubView.vue',
]

for (const view of AUDITED_VIEWS) {
  test(`${view} satisfies mobile touch-target, focus-visible, aria-label, and contrast audit`, () => {
    const src = readView(view)
    if (view === 'HubView.vue') {
      assert.match(src, /:focus-visible/, `${view} should define :focus-visible outline`)
      assert.match(src, /aria-label/, `${view} should label profile navigation`)
    } else {
      assert.match(src, /min-height:\s*44px/, `${view} should enforce 44px min-height touch target`)
      assert.match(src, /min-width:\s*44px/, `${view} should enforce 44px min-width touch target`)
      assert.match(src, /:focus-visible/, `${view} should define :focus-visible outline`)
      assert.match(src, /aria-label/, `${view} should include aria-label on interactive controls`)
    }
    if (view === 'TravelView.vue') {
      assert.match(src, /\.travel-linkage-banner\s*\{[^}]*background:\s*#fffbeb;/s, 'linkage banner should provide an opaque contrast surface')
      assert.match(src, /\.travel-linkage-close\s*\{[^}]*background:\s*transparent;[^}]*color:\s*#431407;/s, 'linkage close button should use a dark label on its light parent')
    }
  })
}

test('GuestbookView and TodosView upgraded low-contrast small text', () => {
  const gb = readView('GuestbookView.vue')
  assert.doesNotMatch(gb, /\.hint,\.wall-tooltip span,\.sticker-label\{[^}]*rgba\(255,255,255,\.6\)/)
  assert.match(gb, /\.hint,\.wall-tooltip span,\.sticker-label\{[^}]*rgba\(255,255,255,\.82\)/)

  const todos = readView('TodosView.vue')
  assert.doesNotMatch(todos, /\.login-sub,\.page-sub,\.stat-label,[^}]*rgba\(255,255,255,\.68\)/)
  assert.match(todos, /\.login-sub,\.page-sub,\.stat-label,[^}]*rgba\(255,255,255,\.82\)/)
})
