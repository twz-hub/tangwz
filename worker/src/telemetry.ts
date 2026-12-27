import { sanitizeTelemetry } from '../../src/lib/telemetry-data.ts'
import { parseJson } from './json.ts'

type LimitBinding = { limit(options: { key: string }): Promise<{ success: boolean }> }
const buckets = new Map<string, { minute: number; count: number }>()

export async function receiveTelemetry(request: Request, origins: string, limiter?: LimitBinding): Promise<Response> {
  const origin = request.headers.get('Origin') ?? ''
  const allowed = origins.split(',').map((value) => value.trim()).includes(origin) && Boolean(origin)
  const headers = new Headers({ 'Cache-Control': 'no-store', 'Vary': 'Origin', 'X-Content-Type-Options': 'nosniff' })
  if (allowed) headers.set('Access-Control-Allow-Origin', origin)
  const response = (status: number): Response => new Response(null, { status, headers })
  if (!allowed) return response(403)
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') ?? '')) return response(415)
  if (Number(request.headers.get('Content-Length') ?? 0) > 2048) return response(413)
  const key = request.headers.get('CF-Connecting-IP') ?? 'local'
  if (limiter) {
    if (!(await limiter.limit({ key })).success) return response(429)
  } else {
    const minute = Math.floor(Date.now() / 60000)
    if (buckets.size > 1000) {
      for (const [ip, bucket] of buckets) if (bucket.minute !== minute) buckets.delete(ip)
      if (buckets.size > 1000) return response(429)
    }
    const bucket = buckets.get(key)
    if (bucket?.minute === minute && bucket.count >= 10) return response(429)
    buckets.set(key, { minute, count: bucket?.minute === minute ? bucket.count + 1 : 1 })
  }
  const reader = request.body?.getReader()
  if (!reader) return response(400)
  let size = 0
  const parts: Uint8Array[] = []
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 2048) { await reader.cancel(); return response(413) }
      parts.push(value)
    }
    const bytes = new Uint8Array(size)
    let offset = 0
    for (const part of parts) { bytes.set(part, offset); offset += part.byteLength }
    const event = sanitizeTelemetry(parseJson(new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes)))
    if (!event) return response(400)
    console.info(JSON.stringify({ event: 'site-diagnostic', ...event }))
    return response(204)
  } catch { return response(400) }
}
