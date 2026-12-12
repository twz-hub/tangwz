export interface HubDataMetricCard {
  id: 'days' | 'posts' | 'guestbook' | 'couple' | 'devices' | 'habits'
  label: string
  value: string
  subtext: string
  to: string
  tone: 'pink' | 'indigo' | 'emerald' | 'amber'
  badge?: string
}

export interface HubDataSnapshotInput {
  anniversary?: string
  blogSince?: string
  nowMs?: number
  posts?: Array<{ slug: string; title: string; author: string; created_at: number }>
  guestbook?: Array<{ id: number; nickname: string; content: string; created_at: number }>
  wishes?: Array<{ id: number; done: boolean }>
  dates?: Array<{ id: number; title: string; date: string; repeat: boolean }>
  devices?: Array<{ id: string; name: string; online: boolean; author: string }>
  habitCompletedToday?: number
  habitTotal?: number
}

export interface HubDataSummaryReport {
  daysTogether: number
  runningDays: number
  postCount: number
  latestPostTitle: string
  guestbookCount: number
  recentGuestbook7d: number
  wishTotal: number
  wishDone: number
  wishCompletionPct: number
  onlineDeviceCount: number
  totalDeviceCount: number
  cards: HubDataMetricCard[]
}

function calcDaysSince(isoDate: string | undefined, nowMs: number, fallbackIso = '2026-10-24'): number {
  const raw = (isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate.trim()) ? isoDate.trim() : fallbackIso)
  const [y, m, d] = raw.split('-').map(Number)
  const now = new Date(nowMs)
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const sinceUtc = Date.UTC(y || 2026, (m || 1) - 1, d || 1)
  return Math.max(1, Math.floor((todayUtc - sinceUtc) / 86_400_000) + 1)
}

export function buildHubDataSummary(input: HubDataSnapshotInput = {}): HubDataSummaryReport {
  const nowMs = input.nowMs ?? Date.now()
  const daysTogether = calcDaysSince(input.anniversary, nowMs, '2023-05-20')
  const runningDays = calcDaysSince(input.blogSince, nowMs, '2026-10-24')

  const posts = input.posts ?? []
  const postCount = posts.length
  const latestPostTitle = posts[0]?.title?.trim() || '记录生活与技术笔记'

  const guestbook = input.guestbook ?? []
  const guestbookCount = guestbook.length
  const cutoff7d = nowMs - 7 * 86_400_000
  const recentGuestbook7d = guestbook.filter((m) => m.created_at >= cutoff7d).length

  const wishes = input.wishes ?? []
  const wishTotal = wishes.length
  const wishDone = wishes.filter((w) => w.done).length
  const wishCompletionPct = wishTotal > 0 ? Math.round((wishDone / wishTotal) * 100) : 0

  const devices = input.devices ?? []
  const totalDeviceCount = devices.length
  const onlineDeviceCount = devices.filter((d) => d.online).length

  const habitDone = input.habitCompletedToday ?? 0
  const habitTotal = input.habitTotal ?? 0

  const cards: HubDataMetricCard[] = [
    {
      id: 'days',
      label: '相伴时光',
      value: `${daysTogether} 天`,
      subtext: `小站已运行 ${runningDays} 天`,
      to: '/love',
      tone: 'pink',
      badge: '纪念日',
    },
    {
      id: 'posts',
      label: '博客随笔',
      value: `${postCount} 篇`,
      subtext: postCount > 0 ? `最新：《${latestPostTitle.slice(0, 14)}》` : '点击浏览全部文章',
      to: '/blog',
      tone: 'indigo',
      badge: postCount > 0 ? '已同步' : '文章',
    },
    {
      id: 'guestbook',
      label: '留言互动',
      value: `${guestbookCount} 条`,
      subtext: recentGuestbook7d > 0 ? `近 7 天新增 ${recentGuestbook7d} 条` : '路过留下一句话吧',
      to: '/guestbook',
      tone: 'emerald',
      badge: recentGuestbook7d > 0 ? `+${recentGuestbook7d}` : '公开墙',
    },
    {
      id: 'couple',
      label: '心愿达成',
      value: wishTotal > 0 ? `${wishDone}/${wishTotal}` : '心愿单',
      subtext: wishTotal > 0 ? `完成率 ${wishCompletionPct}%` : '两个人的共同心愿',
      to: '/love',
      tone: 'amber',
      badge: wishTotal > 0 ? `${wishCompletionPct}%` : '情侣空间',
    },
    {
      id: 'devices',
      label: '设备在线',
      value: totalDeviceCount > 0 ? `${onlineDeviceCount}/${totalDeviceCount}` : '实时状态',
      subtext: onlineDeviceCount > 0 ? `${onlineDeviceCount} 台设备在线中` : '双人设备心跳面板',
      to: '/tangwz',
      tone: 'emerald',
      badge: onlineDeviceCount > 0 ? '在线' : '待机',
    },
    {
      id: 'habits',
      label: '今日打卡',
      value: habitTotal > 0 ? `${habitDone}/${habitTotal}` : '想做的事',
      subtext: habitTotal > 0 ? '日常习惯与愿望清单' : '前往管理待办与习惯',
      to: '/todos',
      tone: 'indigo',
      badge: '清单',
    },
  ]

  return {
    daysTogether,
    runningDays,
    postCount,
    latestPostTitle,
    guestbookCount,
    recentGuestbook7d,
    wishTotal,
    wishDone,
    wishCompletionPct,
    onlineDeviceCount,
    totalDeviceCount,
    cards,
  }
}
