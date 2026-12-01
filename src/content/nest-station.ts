import { isDaytime } from '../nest/garden-time.ts'

export const channels = { day: '日光', night: '夜灯', rain: '雨声', curtain: '帘后' } as const
export type Channel = keyof typeof channels
const broadcasts: Record<Channel, readonly [string, string][]> = {
  day: [
    ['晒过的坐垫', '晒到第三块地板的时候，麦麦终于跟丢了那束光。它回头看了看，把下巴搁在还热着的坐垫上。'],
    ['杯沿', '桌上两只杯子，一只照着天花板，一只盛着半窗的云。你推开门，那片云轻轻晃了晃。'],
    ['借来的书签', '风从窗缝钻进来，掀走了书里的车票。你捡起来才想起，那天其实提前一站下了车，因为谁也不赶时间。'],
  ],
  night: [
    ['门边那盏灯', '钥匙还没转到底，门缝里先落出来一条暖光。留灯的人已经睡了，杯子底下压着两个字：晚安。'],
    ['最后一页', '两个人轮流念一本书。念到最后一页，听的人早睡着了。于是折好书角，明天这段还算新的。'],
    ['慢半拍', '关灯以后才听见墙上的钟慢了半拍。你没去校准它，把这多出来的一点夜色留给了今天。'],
  ],
  rain: [
    ['屋檐下', '雨点排着队从屋檐跳下去。门口并着两双湿鞋，鞋尖都朝外，像是约好明天再一起出门。'],
    ['雨停以前', '水烧开了，雨还没停。你多拿了一只杯子，把原本打算赶的那班车，从两个人的下午里轻轻划掉。'],
    ['玻璃上的河', '你在起雾的玻璃上画了两扇小窗。一颗雨珠沿着窗框滑下去，替画里的人浇了花。'],
  ],
  curtain: [
    ['帘缝', '窗帘合上了，最下面还露着一指宽的光。麦麦把爪尖伸进去，像从门外接过一封没有字的信。'],
    ['幕间', '窗帘把屋子隔成一座小剧场。茶匙敲了一下杯沿，坐在地毯上的唯一一位观众，动了动耳朵。'],
    ['一颗纽扣', '拉帘的时候，有颗纽扣滚到窗台底下。两个人趴下去找，先找到去年冬天不见的那支铅笔。'],
  ],
}
export function houseChannel(now: Date, curtainsOpen: boolean): Channel {
  return !curtainsOpen ? 'curtain' : isDaytime(now) ? 'day' : 'night'
}
export function broadcast(channel: Channel, sequence: number) {
  return broadcasts[channel][sequence % broadcasts[channel].length]!
}

export const CAT_NOTES_KEY = 'tangwz:nest-cat-notes:v1'
export const catActions = { cat: '摸了摸麦麦', feed: '添了一碗猫粮', yarn: '一起玩了毛线球' } as const
export type CatAction = keyof typeof catActions
export type CatNote = { kind: CatAction; at: number }
export function isCatAction(kind: unknown): kind is CatAction {
  return kind === 'cat' || kind === 'feed' || kind === 'yarn'
}
export function parseCatNotes(raw: string | null, now: number): CatNote[] {
  try {
    const value: unknown = JSON.parse(raw ?? 'null')
    if (!Array.isArray(value)) return []
    const seen = new Set<CatAction>()
    return value.slice(0, 3).filter((item): item is CatNote => {
      if (!item || !isCatAction(item.kind) || !Number.isSafeInteger(item.at) || item.at <= 0 || item.at > now || seen.has(item.kind)) return false
      seen.add(item.kind)
      return true
    }).map(({ kind, at }) => ({ kind, at })).sort((a, b) => b.at - a.at)
  } catch { return [] }
}
export function noteCatAction(notes: CatNote[], kind: CatAction, at: number): CatNote[] {
  return [{ kind, at }, ...notes.filter(note => note.kind !== kind)].slice(0, 3)
}
export function catMood(now: Date, curtainsOpen: boolean, latest?: CatNote): [string, string] {
  const age = latest ? now.getTime() - latest.at : -1
  if (latest && age >= 0 && age < 30 * 60_000) {
    if (latest.kind === 'feed') return ['吃饱了', '麦麦舔完胡须，把两只前爪收进肚皮下面。碗边剩下的那一粒，它打算留给一会儿。']
    if (latest.kind === 'yarn') return ['还想玩', '球已经停了，尾巴尖却没停。它伏在原地，等你把线头再拉近一点。']
    return ['想挨着你', '它在你掌心蹭了一下，又坐回原处。只是这一次，两只前爪离你的拖鞋近了一点。']
  }
  const hour = now.getHours()
  if (hour >= 22 || hour < 7) return ['困了', '耳朵还朝门口竖着，眼睛已经合上了。听见熟悉的脚步，它只轻轻动一下尾巴。']
  if (hour >= 17 && hour < 22) return ['等你回家', '走廊里响过几次脚步，麦麦坐在门边，一次也没认错。']
  if (curtainsOpen) return ['守着窗边', '窗外一片叶子晃了三次，麦麦也跟着扭了三次头。今天的窗边一直很忙。']
  return ['想玩', '它把毛线球推到地毯边上，看了看你，又看了看那根垂下来的线头。']
}
