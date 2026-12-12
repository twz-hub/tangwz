const MENU_NAVIGATION_KEYS = new Set(['ArrowDown', 'ArrowUp', 'Home', 'End'])
const NATIVE_KEYBOARD_TARGETS = new Set(['INPUT', 'SELECT', 'TEXTAREA', 'SUMMARY'])

export interface KeyboardTargetLike {
  tagName?: string
  isContentEditable?: boolean
  closest?: (selector: string) => unknown
}

/**
 * Whether the Nest action-menu roving navigation should consume this key.
 * Preserve native caret, select, disclosure and contenteditable keyboard
 * behavior; the caller remains responsible for Escape/menu lifecycle.
 */
export function shouldHandleActionMenuNavigation(
  key: string,
  target: KeyboardTargetLike | null | undefined,
  isComposing = false,
  keyCode = 0,
): boolean {
  if (isComposing || keyCode === 229 || !MENU_NAVIGATION_KEYS.has(key)) return false
  if (!target) return true
  if (NATIVE_KEYBOARD_TARGETS.has(target.tagName?.toUpperCase() ?? '') || target.isContentEditable) return false
  if (target.closest?.('input, select, textarea, summary, [contenteditable="true"]')) return false
  return true
}
