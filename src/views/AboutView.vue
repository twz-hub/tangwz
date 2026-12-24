<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref } from 'vue'

import PageFooter from '@/components/PageFooter.vue'
import PageNav from '@/components/PageNav.vue'
import { lixqConfig, tangwzConfig } from '@/config'
import { useSiteSettings } from '@/composables/useSiteSettings'
import { useCoupleProfile } from '@/composables/useCoupleProfile'

const AboutTimelineSection = defineAsyncComponent(() => import('@/components/about/AboutTimelineSection.vue'))

const stack = ['Vue 3', 'Vite', 'TypeScript', 'Three.js', 'Cloudflare Workers', 'Cloudflare D1', 'markdown-it']

const siteSettings = useSiteSettings()
const coupleProfile = useCoupleProfile()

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
      </header>

      <div class="about-columns">
        <div class="about-main-column">
          <section class="card glass liquid-glass enter" style="--d: 0.16s" aria-label="我们">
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

          <section class="card glass liquid-glass enter" style="--d: 0.22s" aria-label="技术架构与约定">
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

          <section class="card glass liquid-glass enter" style="--d: 0.28s" aria-label="访客足迹">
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
        </div>

        <AboutTimelineSection class="about-timeline-column" />
      </div>

      <PageFooter class="enter" style="--d: 0.34s" />
    </main>
  </div>
</template>

<style scoped>
.about-page{min-height:100dvh;position:relative;z-index:1;display:flex;flex-direction:column;padding:4vh 16px 0}
.container,.about-columns,.about-main-column,.card,.us-card,.visit-item{display:grid}
.container{width:min(1160px,100%);margin:0 auto;flex:1;gap:20px;align-content:start}
.about-columns{grid-template-columns:minmax(0,.9fr) minmax(0,1.3fr);gap:20px;align-items:start}
.about-main-column{gap:20px;min-width:0}
.about-timeline-column{min-width:0}
.us-grid,.visit-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.visit-grid{gap:10px}
.visit-item{min-width:0;border-radius:12px;padding:12px;gap:4px;align-content:start}
.us-name,.visit-val{font-size:14px;font-weight:600;color:var(--text-strong)}
.us-quote,.about-sub,.card-text{font-size:13px;line-height:1.65;color:var(--text-normal)}
.about-title{font-size:30px;font-weight:700;background:linear-gradient(120deg,#a5b4fc,#e879f9 60%,#f472b6);-webkit-background-clip:text;background-clip:text;color:transparent}
.stack-chips,.visit-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.visit-head{justify-content:space-between}
.status-pill,.stack-chip{border-radius:999px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.05);font-size:12px;padding:4px 10px;color:var(--text-normal);display:inline-flex;align-items:center;gap:6px}
.card{min-width:0;padding:22px 24px;gap:14px;overflow-wrap:anywhere}
.liquid-glass{backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border-radius:20px;border:1px solid rgba(255,255,255,.14);background:transparent}
.card-title{font-size:14px;font-weight:600;color:var(--text-muted);letter-spacing:.06em}
.us-card{min-width:0;min-height:44px;justify-items:center;gap:8px;padding:18px 14px;text-align:center;transition:border-color .2s,transform .2s var(--ease-spring)}
.us-card:hover,.us-card:focus-visible{border-color:rgba(255,255,255,.24);transform:translateY(-2px)}
.us-card:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.us-avatar{position:relative;width:60px;height:60px;display:grid;place-items:center;border-radius:50%;overflow:hidden;font-size:22px;font-weight:700;color:#fff;background:linear-gradient(145deg,#818cf8,#ec4899)}
.us-avatar img,.us-avatar span{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:grid;place-items:center}
.us-go{color:var(--accent-soft);font-size:12.5px}
.visit-label{font-size:12px;color:var(--text-muted)}
@media (max-width:840px){.about-columns,.us-grid,.visit-grid{grid-template-columns:1fr}.card{padding:18px}}
@media (prefers-reduced-motion:reduce){.us-card,.us-card:hover,.us-card:focus-visible{transform:none;transition:none}}
</style>
