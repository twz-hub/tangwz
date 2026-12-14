import assert from 'node:assert/strict'
import { test } from 'node:test'
import { shouldHandleActionMenuNavigation } from '../src/nest/accessibility-policy.ts'

test('Nest action-menu navigation leaves native controls and disclosures to the browser', () => {
  for (const tagName of ['input', 'SELECT', 'textarea', 'summary']) {
    assert.equal(shouldHandleActionMenuNavigation('ArrowDown', { tagName }), false, tagName)
  }
  assert.equal(shouldHandleActionMenuNavigation('Home', { tagName: 'DIV', isContentEditable: true }), false)
  assert.equal(shouldHandleActionMenuNavigation('End', {
    tagName: 'SPAN', closest: selector => selector.includes('summary') ? {} : null,
  }), false)
})

test('Nest action-menu navigation handles only its navigation keys outside native editors', () => {
  for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End']) {
    assert.equal(shouldHandleActionMenuNavigation(key, { tagName: 'BUTTON' }), true, key)
  }
  for (const key of ['Escape', 'Enter', ' ']) {
    assert.equal(shouldHandleActionMenuNavigation(key, { tagName: 'BUTTON' }), false, key)
  }
  assert.equal(shouldHandleActionMenuNavigation('ArrowDown', { tagName: 'BUTTON' }, true), false)
  assert.equal(shouldHandleActionMenuNavigation('Home', { tagName: 'BUTTON' }, false, 229), false)
})
