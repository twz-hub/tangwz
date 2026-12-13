/** Local public media only. Invalid values never become a browser resource URL. */
export function safeMediaUrl(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return ''
  // Check decoded forms as well: encoded separators/dot segments can be normalized by a server.
  // Nested escapes are rejected rather than relying on any particular proxy's decode count.
  if (/[\\\u0000-\u001f\u007f-\u009f]/u.test(value)) return ''
  let decoded: string
  try { decoded = decodeURIComponent(value) } catch { return '' }
  if (decoded.startsWith('//') || /[\\\u0000-\u001f\u007f-\u009f%]/u.test(decoded)) return ''
  const path = decoded.split(/[?#]/u, 1)[0]!
  if (path.split('/').some(segment => segment === '.' || segment === '..')) return ''
  return value
}
