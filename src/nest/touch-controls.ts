export type TouchPace = 'precise' | 'normal'
export interface TouchVector { x: number; y: number; forward: number; sideways: number }
/** Radial dead zone suppresses finger jitter; rescale the remaining travel continuously. */
export function sampleTouchVector(x: number, y: number, radius: number, pace: TouchPace): TouchVector {
  if (![x, y, radius].every(Number.isFinite) || radius <= 0) return { x: 0, y: 0, forward: 0, sideways: 0 }
  const distance = Math.hypot(x, y)
  if (distance <= radius * .14) return { x: 0, y: 0, forward: 0, sideways: 0 }
  const travel = Math.min(1, distance / radius)
  const scale = (travel - .14) / .86
  const speed = pace === 'precise' ? .45 : 1
  const nx = distance ? x / distance : 0, ny = distance ? y / distance : 0
  return { x: nx * travel * radius, y: ny * travel * radius, forward: ny === 0 ? 0 : -ny * scale * speed, sideways: nx * scale * speed }
}
export interface TouchFrameSample { fps: number; avgFps: number; minFps: number; limited: boolean; preset: string }
/** A user-requested snapshot of actual scene monitor values, not a device benchmark. */
export function validTouchFrameSample(value: unknown): TouchFrameSample | null {
  if (!value || typeof value !== 'object') return null
  const v = value as TouchFrameSample
  if (![v.fps, v.avgFps, v.minFps].every(n => Number.isFinite(n) && n > 0) || !['low', 'medium', 'high'].includes(v.preset)) return null
  return { fps: v.fps, avgFps: v.avgFps, minFps: v.minFps, preset: v.preset, limited: v.limited === true }
}
