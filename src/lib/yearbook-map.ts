export type YearbookMapSource = 'diary' | 'daily' | 'album' | 'moment'

export interface YearbookMapInputItem {
  key: string
  id: number
  source: YearbookMapSource
  date: string
  title: string
  excerpt: string
  content?: string
  author: string
  photoCount: number
}

export interface YearbookMapSpot {
  city: string
  region: string
  x: number
  y: number
  radius: number
  count: number
  photoCount: number
  months: string[]
  sources: Record<YearbookMapSource, number>
  firstDate: string
  lastDate: string
  items: YearbookMapInputItem[]
}

export interface YearbookMapRegionSummary {
  region: string
  count: number
  photoCount: number
  cities: string[]
}

export interface YearbookMapRouteLine {
  key: string
  fromCity: string
  toCity: string
  x1: number
  y1: number
  x2: number
  y2: number
  date: string
}

export interface YearbookMapReport {
  totalMatchedEntries: number
  totalUnmatchedEntries: number
  totalCities: number
  totalRegions: number
  totalPhotos: number
  spots: YearbookMapSpot[]
  regions: YearbookMapRegionSummary[]
  routeLines: YearbookMapRouteLine[]
}

export interface YearbookMapOptions {
  regionFilter?: string
  sourceFilter?: string
  includeHomeFallback?: boolean
}

export const YEARBOOK_MAP_SOURCE_LABELS: Record<YearbookMapSource, string> = {
  diary: '我们的日记',
  daily: '日常碎片',
  album: '照片夹',
  moment: '我们的动态',
}

interface CityMeta {
  city: string
  region: string
  x: number
  y: number
  aliases?: readonly string[]
}

export const HOME_BASE_CITY = '小窝日常'

export const HOME_BASE_META: CityMeta = {
  city: HOME_BASE_CITY,
  region: '日常',
  x: 560,
  y: 310,
}

const CITY_DICTIONARY: readonly CityMeta[] = [
  // 华北 & 山东
  { city: '北京', region: '华北', x: 640, y: 185, aliases: ['故宫', '颐和园', '三里屯', '天安门'] },
  { city: '天津', region: '华北', x: 662, y: 198 },
  { city: '济南', region: '华东', x: 658, y: 235, aliases: ['趵突泉', '大明湖'] },
  { city: '青岛', region: '华东', x: 702, y: 240, aliases: ['栈桥', '八大关', '崂山'] },
  { city: '威海', region: '华东', x: 726, y: 226 },
  { city: '烟台', region: '华东', x: 712, y: 224 },
  // 东北
  { city: '哈尔滨', region: '东北', x: 748, y: 102, aliases: ['冰雪大世界', '中央大街'] },
  { city: '长春', region: '东北', x: 734, y: 132 },
  { city: '沈阳', region: '东北', x: 716, y: 158 },
  { city: '大连', region: '东北', x: 704, y: 188, aliases: ['星海广场'] },
  // 西北
  { city: '西安', region: '西北', x: 548, y: 272, aliases: ['兵马俑', '大唐不夜城', '钟楼'] },
  { city: '兰州', region: '西北', x: 476, y: 248 },
  { city: '敦煌', region: '西北', x: 372, y: 204, aliases: ['莫高窟', '鸣沙山', '月牙泉'] },
  { city: '乌鲁木齐', region: '西北', x: 256, y: 146, aliases: ['天山', '新疆'] },
  // 西南
  { city: '成都', region: '西南', x: 482, y: 332, aliases: ['春熙路', '宽窄巷子', '都江堰'] },
  { city: '重庆', region: '西南', x: 516, y: 344, aliases: ['洪崖洞', '解放碑', '磁器口'] },
  { city: '昆明', region: '西南', x: 454, y: 416, aliases: ['滇池', '翠湖'] },
  { city: '大理', region: '西南', x: 422, y: 404, aliases: ['洱海', '苍山', '双廊'] },
  { city: '丽江', region: '西南', x: 426, y: 384, aliases: ['玉龙雪山', '束河'] },
  { city: '拉萨', region: '西南', x: 296, y: 356, aliases: ['布达拉宫', '大昭寺', '纳木错'] },
  // 华东
  { city: '上海', region: '华东', x: 726, y: 316, aliases: ['外滩', '迪士尼', '陆家嘴', '武康路'] },
  { city: '苏州', region: '华东', x: 708, y: 314, aliases: ['拙政园', '平江路', '周庄'] },
  { city: '南京', region: '华东', x: 684, y: 302, aliases: ['夫子庙', '玄武湖', '秦淮河'] },
  { city: '杭州', region: '华东', x: 704, y: 334, aliases: ['西湖', '灵隐寺', '千岛湖'] },
  { city: '宁波', region: '华东', x: 724, y: 344 },
  { city: '黄山', region: '华东', x: 672, y: 342, aliases: ['宏村', '西递'] },
  { city: '厦门', region: '华东', x: 684, y: 422, aliases: ['鼓浪屿', '曾厝垵', '环岛路'] },
  { city: '福州', region: '华东', x: 696, y: 398, aliases: ['三坊七巷', '平潭'] },
  // 华中
  { city: '武汉', region: '华中', x: 616, y: 332, aliases: ['黄鹤楼', '东湖', '江汉路'] },
  { city: '长沙', region: '华中', x: 598, y: 372, aliases: ['橘子洲', '岳麓山', '五一广场'] },
  // 华南 & 港澳
  { city: '广州', region: '华南', x: 616, y: 438, aliases: ['小蛮腰', '珠江夜游', '沙面'] },
  { city: '深圳', region: '华南', x: 634, y: 448, aliases: ['大梅沙', '深圳湾', '世界之窗'] },
  { city: '珠海', region: '华南', x: 614, y: 454, aliases: ['情侣路', '长隆'] },
  { city: '香港', region: '港澳', x: 638, y: 460, aliases: ['维多利亚港', '尖沙咀', '旺角', '中环'] },
  { city: '澳门', region: '港澳', x: 618, y: 462, aliases: ['大三巴', '威尼斯人'] },
  { city: '桂林', region: '华南', x: 558, y: 416, aliases: ['阳朔', '漓江'] },
  { city: '海口', region: '华南', x: 568, y: 478 },
  { city: '三亚', region: '华南', x: 560, y: 502, aliases: ['亚龙湾', '海棠湾', '蜈支洲岛', '天涯海角'] },
  // 国际与海外
  { city: '东京', region: '海外', x: 874, y: 246, aliases: ['浅草寺', '涩谷', '新宿', '秋叶原'] },
  { city: '大阪', region: '海外', x: 842, y: 262, aliases: ['道顿崛', '心斋桥', '环球影城'] },
  { city: '京都', region: '海外', x: 848, y: 252, aliases: ['清水寺', '伏见稻荷', '岚山'] },
  { city: '首尔', region: '海外', x: 786, y: 224, aliases: ['明洞', '弘大', '景福宫'] },
  { city: '济州岛', region: '海外', x: 782, y: 268, aliases: ['济州'] },
  { city: '曼谷', region: '海外', x: 464, y: 498, aliases: ['大皇宫', '湄南河'] },
  { city: '新加坡', region: '海外', x: 492, y: 518, aliases: ['圣淘沙', '滨海湾'] },
  { city: '巴黎', region: '海外', x: 118, y: 168, aliases: ['埃菲尔铁塔', '卢浮宫', '塞纳河'] },
  { city: '伦敦', region: '海外', x: 96, y: 142, aliases: ['大本钟', '泰晤士河', '伦敦眼'] },
]

const CITY_LOOKUP = new Map<string, CityMeta>()
for (const entry of CITY_DICTIONARY) {
  CITY_LOOKUP.set(entry.city, entry)
}
CITY_LOOKUP.set(HOME_BASE_CITY, HOME_BASE_META)

const STOP_PREFIX_WORDS = new Set([
  '我们',
  '一起',
  '今日',
  '今天',
  '明天',
  '昨天',
  '周末',
  '假期',
  '今年',
  '去年',
  '第一次',
  '第二次',
  '去往',
  '来到',
  '到达',
  '抵达',
  '出发',
  '回到',
  '离开',
  '记录',
  '回忆',
  '毕业',
  '生日',
  '周年',
  '双人',
  '情侣',
  '夏日',
  '冬日',
  '春日',
  '秋日',
  '三天',
  '两天',
  '四天',
  '五天',
  '开心',
  '快乐',
  '浪漫',
  '难忘',
  '下班',
  '放假',
])

const CUSTOM_TRAVEL_PATTERN = /([一-龥]{2,5}?)(?:市|站|之旅|之行|旅行|古镇|海边|山)/g

function hashCustomCityCoords(city: string): CityMeta {
  let hash = 2166136261
  for (let i = 0; i < city.length; i++) {
    hash ^= city.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const unsigned = hash >>> 0
  const x = 340 + (unsigned % 390)
  const y = 170 + ((unsigned >>> 9) % 290)
  return {
    city,
    region: '探索地',
    x,
    y,
  }
}

function getCityMeta(city: string): CityMeta {
  return CITY_LOOKUP.get(city) ?? hashCustomCityCoords(city)
}

export function extractCitiesFromText(text: string): string[] {
  if (!text || !text.trim()) return []
  const normalized = text.trim()
  const detected: string[] = []
  const seen = new Set<string>()

  const addCity = (city: string) => {
    if (!seen.has(city)) {
      seen.add(city)
      detected.push(city)
    }
  }

  for (const entry of CITY_DICTIONARY) {
    if (normalized.includes(entry.city)) {
      addCity(entry.city)
      continue
    }
    if (entry.aliases) {
      for (const alias of entry.aliases) {
        if (normalized.includes(alias)) {
          addCity(entry.city)
          break
        }
      }
    }
  }

  if (detected.length === 0) {
    CUSTOM_TRAVEL_PATTERN.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = CUSTOM_TRAVEL_PATTERN.exec(normalized)) !== null) {
      const candidate = (match[1] ?? '').trim()
      if (
        candidate.length >= 2 &&
        candidate.length <= 4 &&
        !STOP_PREFIX_WORDS.has(candidate) &&
        !/[的了和与在去到从把被让给向往是就都也很还又或及]/.test(candidate)
      ) {
        const known = CITY_LOOKUP.get(candidate)
        addCity(known ? known.city : candidate)
      }
    }
  }

  return detected
}

function extractMonthLabel(date: string): string | null {
  const m = /^(\d{4})-(\d{2})/.exec(date)
  if (!m) return null
  return `${Number(m[2])}月`
}

function computeSpotRadius(count: number, photoCount: number): number {
  const raw = 9 + Math.min(14, count * 2.4 + Math.min(6, photoCount * 0.45))
  return Math.round(raw * 10) / 10
}

export function buildYearbookMapReport(
  items: readonly YearbookMapInputItem[],
  options?: YearbookMapOptions,
): YearbookMapReport {
  const regionFilter = options?.regionFilter?.trim() || 'all'
  const sourceFilter = options?.sourceFilter?.trim() || 'all'
  const includeHomeFallback = options?.includeHomeFallback ?? false

  const filteredItems = items.filter((item) => {
    if (sourceFilter !== 'all' && item.source !== sourceFilter) return false
    return true
  })

  let totalMatchedEntries = 0
  let totalUnmatchedEntries = 0
  let totalPhotos = 0

  const spotMap = new Map<
    string,
    {
      meta: CityMeta
      items: YearbookMapInputItem[]
      photoCount: number
      monthsSet: Set<string>
      sources: Record<YearbookMapSource, number>
      firstDate: string
      lastDate: string
    }
  >()

  const chronologicalVisits: Array<{ city: string; meta: CityMeta; date: string; key: string }> = []

  const sortedItems = [...filteredItems].sort(
    (a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key),
  )

  for (const item of sortedItems) {
    const combinedText = `${item.title} ${item.excerpt} ${item.content || ''}`
    let cities = extractCitiesFromText(combinedText)

    if (cities.length === 0) {
      totalUnmatchedEntries += 1
      if (includeHomeFallback) {
        cities = [HOME_BASE_CITY]
      } else {
        continue
      }
    } else {
      totalMatchedEntries += 1
    }

    const candidateMetas = cities
      .map((c) => getCityMeta(c))
      .filter((meta) => regionFilter === 'all' || meta.region === regionFilter)

    if (candidateMetas.length === 0) {
      continue
    }

    const safePhotos = Number.isFinite(item.photoCount) && item.photoCount > 0 ? Math.floor(item.photoCount) : 0
    totalPhotos += safePhotos

    const monthLabel = extractMonthLabel(item.date)

    for (const meta of candidateMetas) {
      let group = spotMap.get(meta.city)
      if (!group) {
        group = {
          meta,
          items: [],
          photoCount: 0,
          monthsSet: new Set<string>(),
          sources: { diary: 0, daily: 0, album: 0, moment: 0 },
          firstDate: item.date,
          lastDate: item.date,
        }
        spotMap.set(meta.city, group)
      }

      group.items.push(item)
      group.photoCount += safePhotos
      if (monthLabel) group.monthsSet.add(monthLabel)
      if (item.source in group.sources) {
        group.sources[item.source] += 1
      }
      if (item.date < group.firstDate) group.firstDate = item.date
      if (item.date > group.lastDate) group.lastDate = item.date

      chronologicalVisits.push({
        city: meta.city,
        meta,
        date: item.date,
        key: item.key,
      })
    }
  }

  const spots: YearbookMapSpot[] = [...spotMap.values()]
    .map((group) => ({
      city: group.meta.city,
      region: group.meta.region,
      x: group.meta.x,
      y: group.meta.y,
      radius: computeSpotRadius(group.items.length, group.photoCount),
      count: group.items.length,
      photoCount: group.photoCount,
      months: [...group.monthsSet],
      sources: group.sources,
      firstDate: group.firstDate,
      lastDate: group.lastDate,
      items: group.items,
    }))
    .sort((a, b) => b.count - a.count || b.photoCount - a.photoCount || a.firstDate.localeCompare(b.firstDate))

  const regionBuckets = new Map<string, { count: number; photoCount: number; cities: Set<string> }>()
  for (const spot of spots) {
    let bucket = regionBuckets.get(spot.region)
    if (!bucket) {
      bucket = { count: 0, photoCount: 0, cities: new Set<string>() }
      regionBuckets.set(spot.region, bucket)
    }
    bucket.count += spot.count
    bucket.photoCount += spot.photoCount
    bucket.cities.add(spot.city)
  }

  const regions: YearbookMapRegionSummary[] = [...regionBuckets.entries()]
    .map(([region, data]) => ({
      region,
      count: data.count,
      photoCount: data.photoCount,
      cities: [...data.cities],
    }))
    .sort((a, b) => b.count - a.count || a.region.localeCompare(b.region))

  const routeLines: YearbookMapRouteLine[] = []
  let prevVisit: { city: string; meta: CityMeta; date: string; key: string } | null = null
  for (const visit of chronologicalVisits) {
    if (prevVisit && prevVisit.city !== visit.city) {
      routeLines.push({
        key: `${prevVisit.city}->${visit.city}@${visit.date}#${routeLines.length}`,
        fromCity: prevVisit.city,
        toCity: visit.city,
        x1: prevVisit.meta.x,
        y1: prevVisit.meta.y,
        x2: visit.meta.x,
        y2: visit.meta.y,
        date: visit.date,
      })
    }
    prevVisit = visit
  }

  return {
    totalMatchedEntries,
    totalUnmatchedEntries,
    totalCities: spots.length,
    totalRegions: regions.length,
    totalPhotos,
    spots,
    regions,
    routeLines,
  }
}
