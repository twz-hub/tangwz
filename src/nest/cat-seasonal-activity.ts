export type CatSeasonalActivity = Readonly<{
  season: 'spring' | 'summer' | 'autumn' | 'winter'
  title: string
  description: string
  headTilt: number
  tailSway: number
  earTilt: number
}>

const SPRING: CatSeasonalActivity = Object.freeze({
  season: 'spring',
  title: '听一听花开',
  description: '麦麦歪了歪头，仿佛花苞打开也会发出一点声音。',
  headTilt: 0.036,
  tailSway: 0.018,
  earTilt: 0.024,
})

const SUMMER: CatSeasonalActivity = Object.freeze({
  season: 'summer',
  title: '给树影让个位',
  description: '麦麦把下巴放低，尾尖往旁边挪了挪，像是给树影留个座。',
  headTilt: -0.022,
  tailSway: -0.042,
  earTilt: -0.012,
})

const AUTUMN: CatSeasonalActivity = Object.freeze({
  season: 'autumn',
  title: '数到一片叶子',
  description: '麦麦偏头看向落叶的方向，尾尖轻轻一摆，算是数到了一。',
  headTilt: -0.032,
  tailSway: 0.045,
  earTilt: 0.017,
})

const WINTER: CatSeasonalActivity = Object.freeze({
  season: 'winter',
  title: '给尾巴暖一暖',
  description: '麦麦把尾尖往身边拢了拢，安静地守着自己的暖处。',
  headTilt: 0.014,
  tailSway: -0.024,
  earTilt: -0.021,
})

const NEUTRAL: CatSeasonalActivity = Object.freeze({
  season: 'winter', // Stable fallback label; the copy and pose are season-neutral.
  title: '安静待一会儿',
  description: '麦麦在小窝里歇一会儿。',
  headTilt: 0,
  tailSway: 0,
  earTilt: 0,
})

/**
 * Original idle vignettes keyed to the supplied Date's local month (March starts
 * spring). Returns a shared frozen sample without allocating or reading the clock.
 * Offsets are radians relative to a fresh idle pose, never per-frame increments.
 */
export function sampleCatSeasonalActivity(date: Date): CatSeasonalActivity {
  const month = date.getMonth()
  if (!Number.isFinite(month)) return NEUTRAL
  if (month >= 2 && month <= 4) return SPRING
  if (month >= 5 && month <= 7) return SUMMER
  if (month >= 8 && month <= 10) return AUTUMN
  return WINTER
}
