export type AboutSiteGuideIntent = 'browse' | 'participate' | 'together'
export type AboutSiteGuideAccess = 'open' | 'mixed' | 'passphrase'
export type AboutSiteGuideIntentFilter = 'all' | AboutSiteGuideIntent
export type AboutSiteGuideAccessFilter = 'all' | AboutSiteGuideAccess

export interface AboutSiteGuideEntry {
  id: string
  title: string
  route: string
  summary: string
  intent: AboutSiteGuideIntent
  access: AboutSiteGuideAccess
  tags: readonly string[]
  accessNote: string
}

/** Search describes destinations, never their articles, messages or private records. */
export const ABOUT_SITE_GUIDE_MAX_QUERY_CHARS = 80

export const ABOUT_SITE_GUIDE_ENTRIES: readonly AboutSiteGuideEntry[] = [
  {
    id: 'portal', title: '双人主页', route: '/',
    summary: '从两张个人主页卡进入各自页面，或前往情侣空间。',
    intent: 'browse', access: 'open', tags: ['主页', '入口', 'Tangwz', 'Lixq', '门户'],
    accessNote: '主页入口可直接浏览。',
  },
  {
    id: 'tangwz', title: 'Tangwz 个人主页', route: '/tangwz',
    summary: '浏览 Tangwz 的个人介绍与站内入口。',
    intent: 'browse', access: 'open', tags: ['个人', '主页', '简介'],
    accessNote: '个人资料与已发布文章摘要可公开浏览。',
  },
  {
    id: 'lixq', title: 'Lixq 个人主页', route: '/lixq',
    summary: '浏览 Lixq 的个人介绍与站内入口。',
    intent: 'browse', access: 'open', tags: ['个人', '主页', '简介'],
    accessNote: '个人资料与已发布文章摘要可公开浏览。',
  },
  {
    id: 'blog', title: 'Blog 博客', route: '/blog',
    summary: '阅读已公开发布的文章、随笔与技术记录。',
    intent: 'browse', access: 'open', tags: ['文章', '阅读', '技术', '随笔'],
    accessNote: '访客可浏览已发布文章；草稿不属于公开内容。',
  },
  {
    id: 'guestbook', title: 'Guestbook 留言板', route: '/guestbook',
    summary: '阅读近期留言，也可以留下会公开展示的文字。',
    intent: 'participate', access: 'open', tags: ['留言', '回应', '公开', '参与'],
    accessNote: '留言对访客公开；发布前请勿填写不想公开的信息。',
  },
  {
    id: 'about', title: '关于本站', route: '/about',
    summary: '了解站点介绍、双人能力图谱与时间线。',
    intent: 'browse', access: 'open', tags: ['关于', '能力', '联系', '设计'],
    accessNote: '站点介绍与公开留言精选可直接浏览。',
  },
  {
    id: 'nest', title: '我们的小窝', route: '/nest',
    summary: '体验猫咪庭院、场景互动与内置故事阅读。',
    intent: 'participate', access: 'mixed', tags: ['小窝', '猫咪', '庭院', '3D', '互动', '阅读'],
    accessNote: '场景与内置故事公开；私密手账内容仍需情侣口令。',
  },
  {
    id: 'love', title: '情侣空间', route: '/love',
    summary: '浏览公开动态、照片、纪念日与心愿。',
    intent: 'together', access: 'mixed', tags: ['情侣', '动态', '照片', '纪念日', '心愿'],
    accessNote: '这些内容可公开阅读；两人编辑内容仍需情侣口令。',
  },
  {
    id: 'trips', title: '一起出发', route: '/trips',
    summary: '查看旅行计划、行程准备与已走过的足迹。',
    intent: 'together', access: 'passphrase', tags: ['旅行', '行程', '足迹', '计划'],
    accessNote: '页面入口公开；旅行计划与足迹需情侣口令解锁。',
  },
  {
    id: 'memories', title: '年度回忆册', route: '/memories',
    summary: '选择已解锁的记录，整理并离线留存共同回忆。',
    intent: 'together', access: 'passphrase', tags: ['回忆', '年鉴', '照片', '导出', '手账'],
    accessNote: '回忆册工作台需情侣口令解锁；其中的公开动态也可在情侣空间阅读。',
  },
  {
    id: 'todos', title: '想做的事', route: '/todos',
    summary: '两人共读、按各自身份管理的愿望清单。',
    intent: 'together', access: 'passphrase', tags: ['待办', '心愿', '愿望', '清单'],
    accessNote: '页面入口公开；清单内容与操作都需要情侣口令。',
  },
]

export const ABOUT_SITE_GUIDE_INTENTS: ReadonlyArray<{ id: AboutSiteGuideIntentFilter; label: string }> = [
  { id: 'all', label: '全部目的' },
  { id: 'browse', label: '阅读与了解' },
  { id: 'participate', label: '参与互动' },
  { id: 'together', label: '两人空间' },
]

export const ABOUT_SITE_GUIDE_ACCESS: ReadonlyArray<{ id: AboutSiteGuideAccessFilter; label: string }> = [
  { id: 'all', label: '全部访问方式' },
  { id: 'open', label: '公开浏览' },
  { id: 'mixed', label: '部分功能需口令' },
  { id: 'passphrase', label: '需口令（查看内容）' }
]

const intents = new Set<string>(ABOUT_SITE_GUIDE_INTENTS.map((item) => item.id))
const accessModes = new Set<string>(ABOUT_SITE_GUIDE_ACCESS.map((item) => item.id))
const controlChars = /[\u0000-\u001f\u007f-\u009f؜‎‏‪-‮⁦-⁩]/g

function normalizeSearchText(value: string): string {
  return value.normalize('NFKC').replace(controlChars, ' ').trim().replace(/\s+/gu, ' ').toLowerCase()
}

export function normalizeAboutSiteGuideQuery(value: unknown): string {
  if (typeof value !== 'string') return ''
  return Array.from(normalizeSearchText(value)).slice(0, ABOUT_SITE_GUIDE_MAX_QUERY_CHARS).join('')
}

// Only the query is shortened: tags and access notes at the end remain searchable.
const searchIndex = ABOUT_SITE_GUIDE_ENTRIES.map((entry) => ({
  entry,
  text: normalizeSearchText([entry.title, entry.summary, entry.accessNote, entry.route, ...entry.tags].join(' ')),
}))

export function filterAboutSiteGuide(options: {
  query?: unknown
  intent?: unknown
  access?: unknown
} = {}): AboutSiteGuideEntry[] {
  const intent = options.intent ?? 'all'
  const access = options.access ?? 'all'
  if (typeof intent !== 'string' || !intents.has(intent)) return []
  if (typeof access !== 'string' || !accessModes.has(access)) return []

  const terms = normalizeAboutSiteGuideQuery(options.query).split(' ').filter(Boolean)
  return searchIndex.filter(({ entry, text }) => {
    if (intent !== 'all' && entry.intent !== intent) return false
    if (access !== 'all' && entry.access !== access) return false
    return terms.every((term) => text.includes(term))
  }).map(({ entry }) => entry)
}

export function describeAboutSiteGuideAccess(access: AboutSiteGuideAccess): string {
  if (access === 'passphrase') return '需情侣口令解锁'
  if (access === 'mixed') return '公开页 · 部分需口令'
  return '公开浏览'
}
