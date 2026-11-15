type Reporter = (url: string, code: string) => void
let reporter: Reporter | undefined

export function setRequestReporter(next: Reporter): void { reporter = next }
export function reportRequestFailure(url: string, code: string): void {
  try { reporter?.(url, code) } catch { /* Diagnostics must not change request behavior. */ }
}
