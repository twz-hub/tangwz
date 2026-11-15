export type TelemetryEvent = {
  kind: 'error' | 'api' | 'vital' | 'csp'
  route: string
  release: string
  code: string
  value?: number
  source?: string
}

const routes = new Set(['/', '/tangwz', '/lixq', '/blog', '/love', '/nest', '/guestbook', '/about'])
export function diagnosticRoute(path: string): string {
  path = path.split(/[?#]/, 1)[0]!.replace(/\/+$/, '') || '/'
  if (routes.has(path)) return path
  if (/^\/blog\/[^/]+$/.test(path)) return '/blog/:slug'
  return '/other'
}

export function assetLocation(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  // Only deployed asset basenames and line numbers survive. No messages, URLs, or code.
  return value.match(/\/assets\/[a-zA-Z0-9_.-]+\.js(?::\d+(?::\d+)?)?/)?.[0].slice(0, 180)
}

export function sanitizeTelemetry(input: unknown): TelemetryEvent | null {
  if (!input || typeof input !== 'object') return null
  const event = input as Record<string, unknown>
  if (!['error', 'api', 'vital', 'csp'].includes(String(event.kind))) return null
  if (typeof event.route !== 'string' || typeof event.release !== 'string' || !/^[a-zA-Z0-9_.-]{1,64}$/.test(event.release)) return null
  const code = String(event.code)
  const allowed = event.kind === 'error' ? /^(Error|TypeError|ReferenceError|SyntaxError|RangeError|URIError|EvalError|UnhandledRejection|ResourceError)$/
    : event.kind === 'api' ? /^(network|timeout|invalid-json|http-5\d\d)$/
    : event.kind === 'vital' ? /^(LCP|INP|CLS)$/
    : /^(script-src|script-src-elem|style-src|style-src-elem|style-src-attr|img-src|connect-src|font-src|media-src|default-src|base-uri|object-src|frame-ancestors)$/
  if (!allowed.test(code)) return null
  const result: TelemetryEvent = { kind: event.kind as TelemetryEvent['kind'], route: diagnosticRoute(event.route), release: event.release, code }
  if (event.kind === 'vital') {
    if (typeof event.value !== 'number' || !Number.isFinite(event.value) || event.value < 0 || event.value > (code === 'CLS' ? 100 : 300000)) return null
    result.value = Math.round(event.value * 1000) / 1000
  }
  const source = assetLocation(event.source)
  if (source && event.kind === 'error') result.source = source
  return result
}
