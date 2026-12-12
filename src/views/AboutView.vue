<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref } from 'vue'

import PageFooter from '@/components/PageFooter.vue'
import PageNav from '@/components/PageNav.vue'
import { blogConfig, lixqConfig, tangwzConfig } from '@/config'
import { useSiteSettings } from '@/composables/useSiteSettings'
import { useCoupleProfile } from '@/composables/useCoupleProfile'

const AboutSkillGraph = defineAsyncComponent(() => import('@/components/about/asyncPanels').then((m) => m.AboutSkillGraph))
const AboutGuestbookHighlights = defineAsyncComponent(() => import('@/components/about/asyncPanels').then((m) => m.AboutGuestbookHighlights))
const AboutTimelineSection = defineAsyncComponent(() => import('@/components/about/asyncPanels').then((m) => m.AboutTimelineSection))

const stack = ['Vue 3', 'Vite', 'TypeScript', 'Three.js', 'Cloudflare Workers', 'Cloudflare D1', 'markdown-it']

const principles = [
  { title: '隐私与克制', desc: '零第三方追踪与广告，照片与头像经本地压缩后直接存入自有数据库。' },
  { title: '各自归属', desc: '双人各自口令与字段级权限隔离，共同空间里也保留彼此的独立表达。' },
  { title: '离线可留存', desc: '年度回忆册支持导出独立单文件 HTML，不依赖线上服务也能随时翻阅。' },
]

const directory = [
  { name: 'Blog', desc: '文章、随笔与技术笔记', to: '/blog', icon: 'M4 5h16M4 12h16M4 19h10' },
  { name: '情侣空间', desc: '纪念日、心愿单与日常动态', to: '/love', icon: 'M12 20.25C9.75 18 3 14.25 3 9c0-3.38 2.63-5.63 5.44-5.63 1.69 0 3 .94 3.56 2.25 0.56-1.31 1.88-2.25 3.56-2.25C18.37 3.37 21 5.62 21 9c0 5.25-6.75 9-9 11.25Z' },
  { name: '我们的小窝', desc: '3D 小猫庭院与互动场景', to: '/nest', icon: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1v-9.5Z' },
  { name: '一起出发', desc: '旅行计划、行前清单与手记', to: '/trips', icon: 'm3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15' },
  { name: '年度回忆册', desc: '挑选珍藏瞬间并离线留存', to: '/memories', icon: 'M12 5C8 2 3 3 2 4v15c4-2 7-1 10 1 3-2 6-3 10-1V4c-4-2-7-1-10 1Zm0 0v15' },
  { name: '想做的事', desc: '两个人的私密愿望清单', to: '/todos', icon: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11' },
  { name: '留言板', desc: '路过就留下一句话吧', to: '/guestbook', icon: 'M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H8l-4 4V6a1 1 0 0 1 1-1Z' },
]

const siteSettings = useSiteSettings()
const coupleProfile = useCoupleProfile()

const runningDays = computed(() => {
  const [y, m, d] = blogConfig.since.split('-').map(Number)
  const now = new Date()
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const sinceUtc = Date.UTC(y ?? 2026, (m ?? 10) - 1, d ?? 24)
  return Math.max(1, Math.floor((todayUtc - sinceUtc) / 86_400_000) + 1)
})

const profiles = computed(() => [
  {
    name: tangwzConfig.name,
    quote: tangwzConfig.quote,
    avatar: siteSettings.value?.tangwz_avatar || coupleProfile.value?.avatar1 || tangwzConfig.avatar,
    url: '/tangwz',
  },
  {
    name: lixqConfig.name,
    quote: lixqConfig.quote,
    avatar: siteSettings.value?.lixq_avatar || coupleProfile.value?.avatar2 || lixqConfig.avatar,
    url: '/lixq',
  },
])

interface VisitRecord {
  totalVisits: number
  firstVisit: string
  lastVisit: string
}

const visitStats = ref<VisitRecord>({ totalVisits: 1, firstVisit: '', lastVisit: '' })
const sessionVisits = ref(1)
const remoteTotalVisits = ref<number | null>(null)

function formatVisitTime(iso: string): string {
  const d = iso ? new Date(iso) : null
  return !d || Number.isNaN(d.getTime())
    ? '刚刚'
    : d.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

onMounted(() => {
  const nowIso = new Date().toISOString()
  try {
    const parsed = JSON.parse(localStorage.getItem('tangwz:about-visits') || '{}') as Partial<VisitRecord>
    const next: VisitRecord = {
      totalVisits: (parsed.totalVisits && parsed.totalVisits > 0 ? parsed.totalVisits : 0) + 1,
      firstVisit: parsed.firstVisit || nowIso,
      lastVisit: nowIso,
    }
    localStorage.setItem('tangwz:about-visits', JSON.stringify(next))
    visitStats.value = next
    const sCount = (Number.parseInt(sessionStorage.getItem('tangwz:about-session-visits') || '0', 10) || 0) + 1
    sessionStorage.setItem('tangwz:about-session-visits', String(sCount))
    sessionVisits.value = sCount
  } catch {
    visitStats.value = { totalVisits: 1, firstVisit: nowIso, lastVisit: nowIso }
  }
  fetch(`${(import.meta.env.VITE_API_BASE as string | undefined) || ''}/api/site/stats`, {
    signal: AbortSignal.timeout(2500),
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { totalVisits?: number; visits?: number } | null) => {
      const c = d?.totalVisits ?? d?.visits
      if (typeof c === 'number' && c >= 0) remoteTotalVisits.value = c
    })
    .catch(() => {})
})
</script>

<template>
  <div class="about-page">
    <main class="container">
      <PageNav back-to="/" back-label="返回主页" />

      <header class="about-header enter-blur" style="--d: 0.1s">
        <h1 class="about-title">关于本站</h1>
        <p class="about-sub">一个小小的、属于我们两个人的角落</p>
        <div class="status-strip">
          <span class="status-pill"><span class="status-dot" aria-hidden="true"></span>已运行 {{ runningDays }} 天</span>
          <span class="status-pill">零追踪 · 无广告</span>
          <span class="status-pill">自建边缘小站</span>
        </div>
      </header>

      <!-- 我们 -->
      <section class="card glass enter" style="--d: 0.16s">
        <h2 class="card-title">我们</h2>
        <div class="us-grid">
          <RouterLink
            v-for="profile in profiles"
            :key="profile.name"
            class="us-card glass-chip spotlight"
            :to="profile.url"
          >
            <div class="us-avatar">
              <img v-if="profile.avatar" :src="profile.avatar" alt="" />
              <span v-else>{{ profile.name[0] }}</span>
            </div>
            <span class="us-name">{{ profile.name }}</span>
            <p class="us-quote">{{ profile.quote }}</p>
            <span class="us-go">进入主页 →</span>
          </RouterLink>
        </div>
      </section>

      <!-- 站内漫游 -->
      <section class="card glass enter" style="--d: 0.22s">
        <h2 class="card-title">站内漫游</h2>
        <nav class="dir-grid" aria-label="站内漫游">
          <RouterLink
            v-for="item in directory"
            :key="item.to"
            class="dir-item glass-chip spotlight"
            :to="item.to"
          >
            <span class="dir-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
                <path :d="item.icon" />
              </svg>
            </span>
            <span class="dir-copy">
              <span class="dir-name">{{ item.name }}</span>
              <span class="dir-desc">{{ item.desc }}</span>
            </span>
            <span class="dir-arrow" aria-hidden="true">→</span>
          </RouterLink>
        </nav>
      </section>

      <!-- 技术架构与约定 -->
      <section class="card glass enter" style="--d: 0.28s">
        <h2 class="card-title">技术架构与约定</h2>
        <div class="stack-chips">
          <span v-for="item in stack" :key="item" class="stack-chip">{{ item }}</span>
        </div>
        <p class="card-text">
          前端由 Vue 3 + Vite 构建并托管在 Cloudflare Pages；后端是一个零运行时依赖的 Cloudflare Worker 配 D1 数据库，负责设备心跳、博客文章、情侣动态、行程手记与留言存取。
        </p>
        <p class="card-text">
          全站不接入第三方统计脚本或广告，年度回忆册支持生成独立离线页面长期留存，属于我们的生活只留在自己的手里。
        </p>
      </section>

      <!-- 访客足迹 -->
      <section class="card glass enter" style="--d: 0.295s" aria-label="访客足迹">
        <div class="visit-head">
          <h2 class="card-title">访客足迹</h2>
          <span class="status-pill">{{ remoteTotalVisits !== null ? '云端同步' : '本地记录' }}</span>
        </div>
        <div class="visit-grid">
          <div class="visit-item glass-chip">
            <span class="visit-label">累计访问</span>
            <strong class="visit-val">{{ remoteTotalVisits ?? visitStats.totalVisits }} 次</strong>
          </div>
          <div class="visit-item glass-chip">
            <span class="visit-label">本次会话</span>
            <strong class="visit-val">{{ sessionVisits }} 次</strong>
          </div>
          <div class="visit-item glass-chip">
            <span class="visit-label">首次到访</span>
            <strong class="visit-val">{{ formatVisitTime(visitStats.firstVisit) }}</strong>
          </div>
          <div class="visit-item glass-chip">
            <span class="visit-label">最近访问</span>
            <strong class="visit-val">{{ formatVisitTime(visitStats.lastVisit) }}</strong>
          </div>
        </div>
      </section>

      <!-- 技能图谱 -->
      <AboutSkillGraph />

      <!-- 留言精选墙 -->
      <AboutGuestbookHighlights />

      <!-- 站点时间线 -->
      <AboutTimelineSection />

      <!-- 设计原则 -->
      <section class="card glass enter" style="--d: 0.31s">
        <h2 class="card-title">设计原则</h2>
        <div class="principles-grid">
          <div v-for="p in principles" :key="p.title" class="principle-item glass-chip">
            <h3 class="principle-title">{{ p.title }}</h3>
            <p class="principle-desc">{{ p.desc }}</p>
          </div>
        </div>
      </section>

      <PageFooter class="enter" style="--d: 0.34s" />
    </main>
  </div>
</template>

<style scoped>
.about-page { min-height: 100dvh; position: relative; z-index: 1; display: flex; flex-direction: column; padding: 4vh 16px 0; }
.container { width: min(720px, 100%); margin: 0 auto; flex: 1; display: grid; gap: 20px; align-content: start; }
.principles-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.principle-item, .timeline-detail { border-radius: 14px; display: grid; align-content: start; padding: 14px; gap: 8px; }
.principle-item { gap: 6px; }
.timeline-detail { padding: 14px 16px; }
.principle-title, .timeline-title, .timeline-detail-title, .us-name, .dir-name, .timeline-highlights { font-weight: 600; color: var(--text-strong); }
.principle-title, .timeline-title, .dir-name { font-size: 14px; }
.timeline-detail-title { font-size: 15px; }
.us-name { font-size: 15.5px; }
.timeline-highlights { font-size: 16px; font-weight: 700; }
.principle-desc, .dir-desc { font-size: 12px; color: rgba(255, 255, 255, 0.68); }
.principle-desc { font-size: 12.5px; line-height: 1.6; }
.about-title { font-size: 30px; font-weight: 700; background: linear-gradient(120deg, #a5b4fc, #e879f9 60%, #f472b6); -webkit-background-clip: text; background-clip: text; color: transparent; }
.about-sub { margin-top: 4px; font-size: 13.5px; color: rgba(255, 255, 255, 0.72); }
.status-strip { margin-top: 12px; display: flex; flex-wrap: wrap; gap: 8px; }
.status-pill, .timeline-badge, .skill-mini-chip, .stack-chip { border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(255, 255, 255, 0.04); font-size: 12px; color: var(--text-normal); }
.status-pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 11px; background: rgba(255, 255, 255, 0.05); }
.status-pill, .timeline-date { font-variant-numeric: tabular-nums; }
.status-dot, .skill-cat-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.status-dot { background: var(--success); box-shadow: 0 0 8px rgba(110, 231, 183, 0.7); }
.card { padding: 24px 28px; display: grid; gap: 14px; }
.card-title { font-size: 14px; font-weight: 600; color: rgba(255, 255, 255, 0.72); letter-spacing: 0.08em; }
.card-text { font-size: 14.5px; color: var(--text-normal); line-height: 1.85; }
.us-grid, .dir-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.us-grid { gap: 14px; }
.us-card, .dir-item { transition: border-color 0.25s, transform 0.25s var(--ease-spring); }
.us-card { display: grid; justify-items: center; gap: 8px; padding: 20px 16px; text-align: center; }
.us-card:hover, .us-card:focus-visible, .dir-item:hover, .dir-item:focus-visible { border-color: rgba(255, 255, 255, 0.24); transform: translateY(-2px); }
.us-card:focus-visible, .dir-item:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.us-avatar { position: relative; width: 64px; height: 64px; display: grid; place-items: center; border-radius: 50%; overflow: hidden; font-size: 24px; font-weight: 700; color: #fff; background: linear-gradient(145deg, #818cf8, #6366f1 45%, #ec4899); box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.12); }
.us-avatar img, .us-avatar span { position: absolute; inset: 0; }
.us-avatar img { width: 100%; height: 100%; object-fit: cover; }
.us-avatar span { display: grid; place-items: center; }
.us-quote { font-size: 12.5px; line-height: 1.65; color: var(--text-normal); text-wrap: balance; }
.us-go { font-size: 12.5px; color: var(--accent-soft); transition: color 0.2s; }
.dir-item { min-height: 44px; min-width: 0; padding: 12px 14px; display: flex; align-items: center; gap: 12px; }
.dir-item:last-child:nth-child(odd) { grid-column: 1 / -1; }
.dir-icon { width: 36px; height: 36px; flex-shrink: 0; display: grid; place-items: center; border-radius: 10px; background: rgba(129, 140, 248, 0.14); color: var(--accent-soft); }
.dir-copy { flex: 1; min-width: 0; display: grid; gap: 2px; }
.dir-desc { overflow-wrap: anywhere; }
.dir-arrow { color: rgba(255, 255, 255, 0.6); transition: transform 0.25s var(--ease-spring), color 0.2s; }
.dir-item:hover .dir-arrow, .dir-item:focus-visible .dir-arrow { transform: translateX(3px); color: var(--text-strong); }
.stack-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.stack-chip { padding: 4px 10px; }
@media (max-width: 640px) { .principles-grid { grid-template-columns: 1fr; } }
@media (max-width: 560px) { .card { padding: 20px 18px; } .us-grid, .dir-grid { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .us-card, .dir-item, .dir-arrow { transform: none; transition: none; } }
.visit-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.visit-head .card-title { margin-bottom: 0; }
.visit-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; }
.visit-item { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: 12px; }
.visit-label { font-size: 12px; color: var(--text-muted); }
.visit-val { font-size: 14px; font-weight: 600; color: var(--text-strong); font-variant-numeric: tabular-nums; }
</style>
