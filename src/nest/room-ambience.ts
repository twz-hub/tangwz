/** Local presentation of existing indoor lights; never changes clocks or furniture. */
export type RoomAmbienceId = 'home' | 'reading' | 'cinema'

export const ROOM_AMBIENCES = Object.freeze([
  Object.freeze({ id: 'home', label: '日常小屋', description: '恢复原有室内照明，窗光仍跟随原设置' }),
  Object.freeze({ id: 'reading', label: '暖灯阅读', description: '柔化顶光、提亮暖灯，保留窗光和独立落地灯开关' }),
  Object.freeze({ id: 'cinema', label: '静夜观影', description: '压低室内顶光与补光，不切换电视、昼夜或窗帘' }),
] as const)

const STYLES = Object.freeze({
  home: Object.freeze({ domesticScale: 1, topScale: 1, warmScale: 1, topColor: 0xfff2df, warmColor: 0xffead0 }),
  reading: Object.freeze({ domesticScale: 0.9, topScale: 0.82, warmScale: 1.15, topColor: 0xffe6c6, warmColor: 0xffdbad }),
  cinema: Object.freeze({ domesticScale: 0.72, topScale: 0.24, warmScale: 0.5, topColor: 0xcddcf2, warmColor: 0xffd5a5 }),
})

export function isRoomAmbienceId(value: unknown): value is RoomAmbienceId {
  return value === 'home' || value === 'reading' || value === 'cinema'
}

/** Frozen targets, no per-frame allocations. Invalid/outdoor samples are neutral. */
export function sampleRoomAmbience(value: unknown, inside = true): typeof STYLES[RoomAmbienceId] {
  return STYLES[inside && isRoomAmbienceId(value) ? value : 'home']
}
