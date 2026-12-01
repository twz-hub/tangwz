import { getNestObject, type NestObjectId } from '../content/nest-objects.ts'

export const OBJECT_DISCOVERIES_KEY = 'tangwz:nest-object-discoveries'

export function parseObjectDiscoveries(raw: string | null): NestObjectId[] {
  try {
    const value: unknown = JSON.parse(raw ?? 'null')
    if (!Array.isArray(value)) return []
    const discoveries = new Set<NestObjectId>()
    for (const candidate of value) {
      const item = getNestObject(candidate)
      if (item) discoveries.add(item.id)
    }
    return [...discoveries]
  } catch { return [] }
}
