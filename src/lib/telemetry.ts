import type { App } from 'vue'
import { assetLocation, diagnosticRoute, sanitizeTelemetry } from './telemetry-data.ts'
import { setRequestReporter } from './request-diagnostics.ts'

declare const __BUILD_ID__: string
let capturedError: ((error: unknown, fallback?: string) => void) | undefined
export function reportCapturedError(error: unknown): void { capturedError?.(error) }

export function installTelemetry(app: App): void {
  if (!import.meta.env.PROD || navigator.doNotTrack === '1' || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) return
  const api = new URL(import.meta.env.VITE_API_BASE || location.origin)
  const endpoint = new URL('/api/telemetry', api).href
  const initialPath = location.pathname
  const isPrivate = (path: string): boolean => /^\/(admin|todos|trips|memories)(\/|$)/.test(path)
  const seen = new Set<string>()
  let sent = 0
  let minute = 0
  let minuteSent = 0
  const send = (kind: string, code: string, value?: number, source?: string, path = location.pathname): void => {
    if (isPrivate(location.pathname) || isPrivate(path) || document.querySelector('[data-private-surface]')) return
    const currentMinute = Math.floor(Date.now() / 60000)
    if (minute !== currentMinute) { minute = currentMinute; minuteSent = 0 }
    if (sent >= 20 || minuteSent >= 5) return
    const event = sanitizeTelemetry({ kind, code, value, source, route: diagnosticRoute(path), release: __BUILD_ID__ })
    if (!event) return
    const key = `${event.kind}:${event.code}:${event.route}:${event.source ?? ''}`
    if (seen.has(key)) return
    seen.add(key)
    sent++
    minuteSent++
    void fetch(endpoint, { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(event) }).catch(() => {})
  }
  const reportError = (error: unknown, fallback = 'UnhandledRejection'): void => {
    const name = error instanceof Error && /^(Error|TypeError|ReferenceError|SyntaxError|RangeError|URIError|EvalError)$/.test(error.name) ? error.name : fallback
    send('error', name, undefined, assetLocation(error instanceof Error ? error.stack : undefined))
  }
  capturedError = reportError
  app.config.errorHandler = (error) => { reportError(error); console.error(error) }
  window.addEventListener('error', (event) => { reportError(event instanceof ErrorEvent ? event.error : undefined, 'ResourceError') }, true)
  window.addEventListener('unhandledrejection', (event) => reportError(event.reason))
  window.addEventListener('securitypolicyviolation', (event) => send('csp', event.effectiveDirective))
  setRequestReporter((url, code) => {
    try {
      const request = new URL(url, location.origin)
      if (request.pathname.startsWith('/api/nest/journal') || /^\/api\/couple\/(trips|places)(\/|$)/.test(request.pathname)) return
      if (request.origin === api.origin) send('api', code)
    } catch { /* Ignore invalid URLs. */ }
  })
  // Sample navigations without persistent visitor/session identifiers.
  if (!isPrivate(initialPath) && Math.random() < 0.1) {
    void import('web-vitals').then(({ onCLS, onINP, onLCP }) => {
      const report = ({ name, value }: { name: string; value: number }): void => send('vital', name, value, undefined, initialPath)
      onCLS(report)
      onINP(report)
      onLCP(report)
    }).catch(() => {})
  }
}
