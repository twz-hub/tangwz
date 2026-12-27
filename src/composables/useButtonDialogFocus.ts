import { onMounted, onUnmounted, type Ref } from 'vue'

export function useButtonDialogFocus(shell: Ref<HTMLElement | null>, trigger?: HTMLElement): void {
  let release: (() => void) | undefined
  onMounted(() => {
    const dialog = shell.value
    if (!dialog) return
    const doc = dialog.ownerDocument
    const opener = trigger?.isConnected ? trigger : doc.activeElement

    const trapTab = (event: KeyboardEvent): void => {
      if (event.key !== 'Tab' || event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey) return
      const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
        .filter(button => button.tabIndex >= 0 && button.getClientRects().length > 0)
      const first = buttons[0]
      const last = buttons[buttons.length - 1]
      const active = doc.activeElement
      if (!first || !last || active === dialog || !dialog.contains(active) || (event.shiftKey ? active === first : active === last)) {
        event.preventDefault()
        ;((event.shiftKey ? last : first) ?? dialog).focus({ preventScroll: true })
      }
    }

    const capture = { capture: true }
    doc.addEventListener('keydown', trapTab, capture)
    dialog.focus({ preventScroll: true })
    release = () => {
      doc.removeEventListener('keydown', trapTab, capture)
      const active = doc.activeElement
      if ((!active || active === doc.body || dialog.contains(active)) && opener instanceof HTMLElement && opener.isConnected) {
        opener.focus({ preventScroll: true })
      }
    }
  })
  onUnmounted(() => release?.())
}
