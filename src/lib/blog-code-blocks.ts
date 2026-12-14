const COPY_PATH = 'M16 1H4a2 2 0 00-2 2v14h2V3h12V1zm3 4H8a2 2 0 00-2 2v14a2 2 0 002 2h11a2 2 0 002-2V7a2 2 0 00-2-2zm0 16H8V7h11v14z'
const CHECK_PATH = 'M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z'

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // 非安全上下文兜底
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const ta = document.createElement('textarea')
    ta.value = text
    ta.readOnly = true
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    try {
      ta.select()
      return document.execCommand('copy')
    } catch {
      return false
    } finally {
      const restoreFocus = document.activeElement === ta
      ta.remove()
      if (restoreFocus && previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
    }
  }
}

export function decorateCodeBlocks(
  blocks: NodeListOf<HTMLPreElement>,
  copyTimers: Map<HTMLButtonElement, number>,
  report: (message: string) => void,
  signal: AbortSignal,
): void {
  blocks.forEach((pre) => {
    if (pre.querySelector('.code-copy')) return
    const code = pre.querySelector('code')
    if (!code) return
    // Keep the original code node/text intact; numbers are a separate, hidden gutter.
    const text = code.textContent ?? ''
    const lineCount = Math.max(1, text.split('\n').length - Number(text.endsWith('\n')))
    const lines = document.createElement('span')
    lines.className = 'code-lines'
    const numbers = document.createElement('span')
    numbers.className = 'code-line-numbers'
    numbers.setAttribute('aria-hidden', 'true')
    numbers.textContent = Array.from({ length: lineCount }, (_, index) => index + 1).join('\n')
    pre.appendChild(lines)
    lines.appendChild(numbers)
    lines.appendChild(code)
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'code-copy'
    btn.setAttribute('aria-label', '复制代码')
    btn.title = '复制代码'
    btn.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="${COPY_PATH}" /></svg>`
    btn.addEventListener('click', async () => {
      if (btn.disabled) return
      const previousTimer = copyTimers.get(btn)
      if (previousTimer !== undefined) window.clearTimeout(previousTimer)
      copyTimers.delete(btn)
      btn.disabled = true
      report('')
      const ok = await copyText(text)
      if (signal.aborted) return
      btn.disabled = false
      const label = ok ? '代码已复制' : '复制失败，请重试'
      report(label)
      btn.setAttribute('aria-label', label)
      btn.title = label
      btn.querySelector('path')?.setAttribute('d', ok ? CHECK_PATH : COPY_PATH)
      btn.classList.toggle('is-done', ok)
      const timer = window.setTimeout(() => {
        btn.querySelector('path')?.setAttribute('d', COPY_PATH)
        btn.setAttribute('aria-label', '复制代码')
        btn.title = '复制代码'
        btn.classList.remove('is-done')
        copyTimers.delete(btn)
      }, 1600)
      copyTimers.set(btn, timer)
    })
    pre.prepend(btn)
  })
}
