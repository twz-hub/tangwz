export const homeAtmospheres = {
  original: '原样',
  spring: '春樱',
  summer: '夏海',
  autumn: '秋枫',
  winter: '冬雪',
  festive: '节日灯火',
} as const
export type HomeAtmosphere = keyof typeof homeAtmospheres
export interface HomeAppearance { theme: HomeAtmosphere; order: string[] }

export function isHomeAtmosphere(value: unknown): value is HomeAtmosphere {
  return typeof value === 'string' && Object.hasOwn(homeAtmospheres, value)
}

/** Reconcile persisted shortcuts against this profile's current configured sites. */
export function readHomeAppearance(raw: string | null, configured: readonly string[]): HomeAppearance {
  const defaults = [...new Set(configured)]
  if (!raw || raw.length > 2048) return { theme: 'original', order: defaults }
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { theme: 'original', order: defaults }
    const saved = value as Record<string, unknown>
    const allowed = new Set(defaults)
    const requested = Array.isArray(saved.order)
      ? saved.order.filter((name): name is string => typeof name === 'string' && allowed.has(name))
      : []
    return {
      theme: isHomeAtmosphere(saved.theme) ? saved.theme : 'original',
      order: [...new Set([...requested, ...defaults])],
    }
  } catch { return { theme: 'original', order: defaults } }
}

/** Emit only configured site names and an explicit theme enum; no URLs or markup. */
export function encodeHomeAppearance(value: HomeAppearance, configured: readonly string[]): string {
  const allowed = new Set(configured)
  const order = [...new Set(value.order.filter(name => allowed.has(name)))]
  for (const name of configured) if (!order.includes(name)) order.push(name)
  return JSON.stringify({ theme: isHomeAtmosphere(value.theme) ? value.theme : 'original', order })
}

export function moveHomeShortcut(order: readonly string[], index: number, offset: -1 | 1): string[] {
  const next = [...order]
  if (!Number.isInteger(index) || index < 0 || index >= next.length || !next[index] || !next[index + offset]) return next
  next.splice(index + offset, 0, ...next.splice(index, 1))
  return next
}
