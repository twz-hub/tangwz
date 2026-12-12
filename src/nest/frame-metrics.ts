/** Offline/debug CPU and scheduler-interval metrics, not GPU timing or display FPS.
 * Recording uses bounded typed rings; sorting/objects are allocated only on snapshot.
 * Feed the raw scene interval, never the animation delta capped at 50ms. A zero
 * interval (first/resumed/static frame) is excluded without losing its CPU sample.
 */
export interface MillisecondSummary {
  samples: number
  minMs: number | null
  medianMs: number | null
  p95Ms: number | null
  p99Ms: number | null
  maxMs: number | null
}

/** Median interpolates the two middle samples; tails use nearest rank (ceil(p*n)). */
export function summarizeMilliseconds(values: ArrayLike<number>): MillisecondSummary {
  const sorted = Array.from(values).filter(value => Number.isFinite(value) && value >= 0).sort((a, b) => a - b)
  const n = sorted.length
  if (!n) return { samples: 0, minMs: null, medianMs: null, p95Ms: null, p99Ms: null, maxMs: null }
  const round = (value: number): number => Number(value.toFixed(6))
  const middle = Math.floor(n / 2)
  return {
    samples: n,
    minMs: round(sorted[0]!),
    medianMs: round(n % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2),
    p95Ms: round(sorted[Math.ceil(n * 0.95) - 1]!),
    p99Ms: round(sorted[Math.ceil(n * 0.99) - 1]!),
    maxMs: round(sorted[n - 1]!),
  }
}

export class FrameMetrics {
  private readonly intervals: Float64Array
  private readonly cpu: Float64Array
  private intervalCount = 0
  private cpuCount = 0
  private intervalCursor = 0
  private cpuCursor = 0

  constructor(capacity = 600) {
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 60_000) {
      throw new RangeError('FrameMetrics capacity must be an integer in [1, 60000]')
    }
    this.intervals = new Float64Array(capacity)
    this.cpu = new Float64Array(capacity)
  }

  record(rawIntervalSeconds: number, cpuDurationMs: number): void {
    const intervalMs = rawIntervalSeconds * 1000
    if (Number.isFinite(intervalMs) && intervalMs > 0) {
      this.intervals[this.intervalCursor] = intervalMs
      this.intervalCursor = (this.intervalCursor + 1) % this.intervals.length
      this.intervalCount = Math.min(this.intervalCount + 1, this.intervals.length)
    }
    if (Number.isFinite(cpuDurationMs) && cpuDurationMs >= 0) {
      this.cpu[this.cpuCursor] = cpuDurationMs
      this.cpuCursor = (this.cpuCursor + 1) % this.cpu.length
      this.cpuCount = Math.min(this.cpuCount + 1, this.cpu.length)
    }
  }

  reset(): void {
    this.intervalCount = this.cpuCount = this.intervalCursor = this.cpuCursor = 0
  }

  snapshot(): { rawIntervalMs: MillisecondSummary; cpuMs: MillisecondSummary } {
    return {
      rawIntervalMs: summarizeMilliseconds(this.intervals.subarray(0, this.intervalCount)),
      cpuMs: summarizeMilliseconds(this.cpu.subarray(0, this.cpuCount)),
    }
  }
}
