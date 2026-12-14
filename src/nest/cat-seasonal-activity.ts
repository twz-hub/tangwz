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

/** Closed, C1 gesture with a held pose between independently eased ramps. */
function gesture(time: number, start: number, rise: number, hold: number, fall: number): number {
  const elapsed = time - start
  if (elapsed <= 0 || elapsed >= rise + hold + fall) return 0
  const progress = elapsed < rise ? elapsed / rise
    : elapsed < rise + hold ? 1 : (rise + hold + fall - elapsed) / fall
  return progress * progress * (3 - 2 * progress)
}

// Keep the authored season labels (also used by the status allowlist), but rest
// at only a fifth of their former fixed pose to leave room for active gestures.
const RESTS: readonly CatSeasonalActivity[] = Object.freeze(
  [SPRING, SUMMER, AUTUMN, WINTER].map(activity => Object.freeze({
    ...activity,
    headTilt: activity.headTilt * 0.2,
    tailSway: activity.tailSway * 0.2,
    earTilt: activity.earTilt * 0.2,
  })),
)

/**
 * Absolute-time idle vignettes, selected by the supplied Date's local season.
 * Three twenty-second slots alternate listening, a two-sided survey and a slow
 * tail tuck; the next minute mirrors them. Each gesture eases to a held pose,
 * releases fully, then leaves a quiet gap. No random calls, clock reads, frame
 * deltas or accumulated transforms; seeking/resuming samples only the new time.
 *
 * Only the existing roll/yaw/ear accents are returned, all within the original
 * +/-0.05 rad bound. Navigation, limbs, eyes and interaction eligibility remain
 * the caller's property. Shared frozen rests avoid allocation during quiet gaps;
 * active samples are immutable values, not mutable per-frame shared scratch data.
 */
export function sampleCatSeasonalActivity(date: Date): CatSeasonalActivity {
  const month = date.getMonth()
  const timestamp = date.getTime()
  if (!Number.isFinite(month) || !Number.isFinite(timestamp)) return NEUTRAL
  const season = month >= 2 && month <= 4 ? 0
    : month >= 5 && month <= 7 ? 1 : month >= 8 && month <= 10 ? 2 : 3
  const rest = RESTS[season]!
  // Reduce milliseconds before arithmetic; negative and extreme valid Dates
  // use the same bounded phase without precision loss from multiplying time.
  const phase = ((timestamp % 120_000) + 120_000) % 120_000 / 1000
  const slot = Math.floor(phase / 20) % 3
  const time = phase % 20
  const side = phase < 60 ? 1 : -1
  let head = 0
  let tail = 0
  let ear = 0
  if (slot === 0) {
    // Listen: ears orient first, the head follows, the tail answers last.
    ear = 0.042 * gesture(time, 3, 0.7, 1.8, 1.5)
    head = 0.042 * gesture(time, 3.6, 1.1, 1.7, 1.8)
    tail = -0.024 * gesture(time, 4.5, 1.5, 0.8, 2.2)
  } else if (slot === 1) {
    // Survey: a short peek, a pause, then a longer look to the other side.
    // These are head rolls, not a navigation turn or an imaginary target.
    head = 0.042 * (gesture(time, 3, 0.9, 0.7, 1.2)
      - gesture(time, 6.6, 1.4, 1.6, 2))
    ear = 0.029 * (gesture(time, 3.2, 0.7, 0.8, 1.1)
      - gesture(time, 6.9, 1, 1.8, 1.8))
    tail = 0.035 * gesture(time, 6, 1.8, 1.3, 2.5)
  } else {
    // Relax: tail gathers first; a delayed, opposite head lean settles slowly.
    tail = -0.04 * gesture(time, 3, 2, 2, 3)
    head = -0.032 * gesture(time, 4.4, 2, 1.4, 3)
    ear = -0.03 * gesture(time, 5, 1.6, 1, 2.8)
  }
  if (head === 0 && tail === 0 && ear === 0) return rest
  return Object.freeze({
    ...rest,
    headTilt: rest.headTilt + side * head,
    tailSway: rest.tailSway + side * tail,
    earTilt: rest.earTilt + side * ear,
  })
}
