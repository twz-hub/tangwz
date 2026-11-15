import { createInterface } from 'node:readline'
import { createReadStream } from 'node:fs'
import { sanitizeTelemetry } from '../src/lib/telemetry-data.ts'

const source = process.argv[2]
const lines = createInterface({ input: source ? createReadStream(source) : process.stdin, crlfDelay: Infinity })
const groups = new Map()
for await (const line of lines) {
  let record
  try { record = JSON.parse(line) } catch { continue }
  const records = record.logs ? record.logs.flatMap((log) => log.message ?? []) : [record]
  for (const entry of records) {
    let raw = entry
    if (typeof raw === 'string') { try { raw = JSON.parse(raw) } catch { continue } }
    if (raw?.event !== 'site-diagnostic') continue
    const event = sanitizeTelemetry(raw)
    if (!event) continue
    const key = `${event.release} ${event.route} ${event.kind} ${event.code}`
    const group = groups.get(key) ?? { count: 0, values: [] }
    group.count++
    if (event.value !== undefined) group.values.push(event.value)
    groups.set(key, group)
  }
}
console.log(JSON.stringify([...groups].map(([key, { count, values }]) => {
  values.sort((a, b) => a - b)
  return { key, count, ...(values.length ? { p75: values[Math.ceil(values.length * 0.75) - 1], samples: values.length } : {}) }
}), null, 2))
