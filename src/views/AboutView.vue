<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref, type Component } from 'vue'

import PageFooter from '@/components/PageFooter.vue'
import PageNav from '@/components/PageNav.vue'
import CopyActionFeedback from '@/components/CopyActionFeedback.vue'
import { useCopyActionFeedback } from '@/composables/useCopyActionFeedback'
import { blogConfig, lixqConfig, tangwzConfig } from '@/config'
import { useSiteSettings } from '@/composables/useSiteSettings'
import { useCoupleProfile } from '@/composables/useCoupleProfile'
import { useAboutSiteGuidePanel } from '@/composables/useAboutSiteGuidePanel'

const AboutSkillGraph = defineAsyncComponent(() => import('@/components/about/asyncPanels').then((m) => m.AboutSkillGraph))
const AboutGuestbookHighlights = defineAsyncComponent(() => import('@/components/about/asyncPanels').then((m) => m.AboutGuestbookHighlights))
const AboutTimelineSection = defineAsyncComponent(() => import('@/components/about/asyncPanels').then((m) => m.AboutTimelineSection))
const aboutGuidePanel = useAboutSiteGuidePanel(() => import('@/components/about/AboutSiteGuide.vue').then((module) => module.default as Component))
const guideTrigger = aboutGuidePanel.trigger
const guideRegion = aboutGuidePanel.region

function setAboutGuideOpen(event: Event): void {
  aboutGuidePanel.setOpen((event.currentTarget as HTMLDetailsElement).open)
}
function retryAboutGuide(): void {
  void aboutGuidePanel.retry()
}
function closeAboutGuide(): void {
  const restoreFocus = guideRegion.value?.contains(document.activeElement)
  aboutGuidePanel.setOpen(false)
  if (restoreFocus && guideTrigger.value?.isConnected) guideTrigger.value.focus({ preventScroll: true })
}

const quickEntries = [
  { label: 'Hub 主页', to: '/', desc: '回到双人主站入口' },
  { label: 'Couple 空间', to: '/love', desc: '纪念日、心愿与动态' },
  { label: 'Guestbook 留言板', to: '/guestbook', desc: '留下路过的足迹' },
  { label: 'Blog 博客', to: '/blog', desc: '阅读随笔与技术记录' },
]

const recentUpdates = [
  { title: '情侣空间百日周期与纪念日联动', tag: 'Couple', to: '/love', date: '近期更新' },
  { title: '博客文章与慢图排版优化', tag: 'Blog', to: '/blog', date: '近期更新' },
  { title: '我们的小窝 3D 庭院互动', tag: 'Nest', to: '/nest', date: '持续打磨' },
]

const stack = ['Vue 3', 'Vite', 'TypeScript', 'Three.js', 'Cloudflare Workers', 'Cloudflare D1', 'markdown-it']

const skillHighlights = [
  { name: 'Vue 3 & TypeScript', level: 92, group: '前端工程' },
  { name: 'Cloudflare Workers & D1', level: 88, group: '边缘全栈' },
  { name: 'Three.js & 交互动效', level: 82, group: '创意图形' },
  { name: '自动化测试 & 性能预算', level: 85, group: '工程质量' },
]

const contactCards = [
  { key: 'email', label: '联系邮箱', value: 'hello@tangwz.com', actionLabel: '复制邮箱' },
  { key: 'github', label: 'GitHub 主页', value: 'https://github.com/twz-hub', actionLabel: '复制链接' },
  { key: 'blog', label: '博客 RSS / 归档', value: 'https://tangwz.com/blog', actionLabel: '复制地址' },
]

const copiedContactKey = ref<string | null>(null)
const {
  state: contactCopyState,
  message: contactCopyMessage,
  manualText: contactCopyText,
  copyText: copyContactText,
  reset: resetContactCopy,
} = useCopyActionFeedback()

async function copyContact(key: string, value: string): Promise<void> {
  copiedContactKey.value = null
  const result = await copyContactText(value, {
    success: `已复制：${value}`,
    manual: `浏览器未允许自动复制，请手动复制${contactCards.find((item) => item.key === key)?.label ?? '联系信息'}。`,
  })
  if (result !== 'stale') copiedContactKey.value = result === 'copied' ? key : null
}

function exportPrintableResume(): void {
  if (typeof window !== 'undefined' && typeof window.print === 'function') {
    window.print()
  }
}

const principles = [
  { title: '隐私与克制', desc: '零第三方追踪与广告，照片与头像经本地压缩后直接存入自有数据库。' },
  { title: '各自归属', desc: '双人各自口令与字段级权限隔离，共同空间里也保留彼此的独立表达。' },
  { title: '离线可留存', desc: '年度回忆册支持导出独立单文件 HTML，不依赖线上服务也能随时翻阅。' },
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

      <!-- 快捷入口 -->
      <section class="card glass liquid-glass enter" style="--d: 0.14s" aria-label="快捷入口">
        <h2 class="card-title">快捷入口</h2>
        <nav class="quick-entry-grid" aria-label="快捷导航">
          <RouterLink
            v-for="entry in quickEntries"
            :key="entry.to"
            class="quick-entry-link liquid-glass spotlight"
            :to="entry.to"
          >
            <span class="quick-entry-label">{{ entry.label }}</span>
            <span class="quick-entry-desc">{{ entry.desc }}</span>
          </RouterLink>
        </nav>
      </section>

      <!-- 我们 -->
      <section class="card glass liquid-glass enter" style="--d: 0.16s">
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

      <!-- 搜索与筛选指南仅在访客明确展开后按需加载。 -->
      <section class="card glass enter site-guide-shell" style="--d: 0.22s">
        <details class="site-guide-disclosure" :open="aboutGuidePanel.open.value" @toggle="setAboutGuideOpen" @keydown="aboutGuidePanel.onKeydown">
          <summary ref="guideTrigger" class="site-guide-summary">
            <span>
              <strong>站内漫游</strong>
              <small>按目的搜索页面，并查看公开浏览或口令说明</small>
            </span>
            <svg class="site-guide-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </summary>
          <div v-if="aboutGuidePanel.open.value" ref="guideRegion" class="site-guide-panel" tabindex="-1" role="region" aria-label="站内漫游" :aria-busy="aboutGuidePanel.stage.value === 'loading'">
            <p v-if="aboutGuidePanel.stage.value === 'loading'" class="site-guide-state" role="status" aria-live="polite">正在准备站点指南…</p>
            <div v-else-if="aboutGuidePanel.stage.value === 'error'" class="site-guide-error" role="alert">
              <span>指南暂时无法加载；当前页面内容没有改变。</span>
              <button class="site-guide-retry" type="button" @click="retryAboutGuide">重试加载</button>
            </div>
            <component
              :is="aboutGuidePanel.component.value"
              v-else-if="aboutGuidePanel.stage.value === 'ready' && aboutGuidePanel.component.value"
              @navigate="closeAboutGuide"
            />
          </div>
        </details>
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

      <!-- 技能可视化与联系卡片 -->
      <section class="card glass enter profile-resume-card" style="--d: 0.31s" aria-label="个人档案与联系">
        <div class="resume-head">
          <h2 class="card-title">能力档案与联系</h2>
          <button type="button" class="print-resume-btn" @click="exportPrintableResume">
            导出打印版简历
          </button>
        </div>

        <div class="skill-bars" aria-label="技能熟练度">
          <div v-for="skill in skillHighlights" :key="skill.name" class="skill-bar-item">
            <div class="skill-bar-meta">
              <span class="skill-bar-name">{{ skill.name }}</span>
              <span class="skill-bar-group">{{ skill.group }} · {{ skill.level }}%</span>
            </div>
            <div class="skill-bar-track" role="progressbar" :aria-label="`${skill.name}熟练度`" :aria-valuenow="skill.level" aria-valuemin="0" aria-valuemax="100">
              <div class="skill-bar-fill" :style="{ width: `${skill.level}%` }" />
            </div>
          </div>
        </div>

        <div class="contact-cards" aria-label="联系卡片">
          <div v-for="item in contactCards" :key="item.key" class="contact-card glass-chip">
            <div class="contact-card-info">
              <span class="contact-card-label">{{ item.label }}</span>
              <span class="contact-card-value">{{ item.value }}</span>
            </div>
            <button
              type="button"
              class="contact-copy-btn"
              @click="copyContact(item.key, item.value)"
            >
              {{ contactCopyState === 'copied' && copiedContactKey === item.key ? '已复制' : item.actionLabel }}
            </button>
          </div>
        </div>
        <CopyActionFeedback
          :state="contactCopyState"
          :message="contactCopyMessage"
          :text="contactCopyText"
          @dismiss="resetContactCopy"
        />
      </section>

      <!-- 留言精选墙 -->
      <AboutGuestbookHighlights />

      <!-- 站点时间线 -->
      <AboutTimelineSection />

      <!-- 近期更新联动 -->
      <section class="card glass liquid-glass enter" style="--d: 0.305s" aria-label="近期更新联动">
        <h2 class="card-title">近期更新联动</h2>
        <ul class="recent-updates-list">
          <li v-for="upd in recentUpdates" :key="upd.title" class="recent-update-item glass-chip">
            <RouterLink :to="upd.to" class="recent-update-link">
              <span class="recent-update-tag">{{ upd.tag }}</span>
              <span class="recent-update-title">{{ upd.title }}</span>
              <span class="recent-update-date">{{ upd.date }} →</span>
            </RouterLink>
          </li>
        </ul>
      </section>

      <!-- 设计原则 -->
      <section class="card glass liquid-glass enter" style="--d: 0.31s">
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
.about-page{min-height:100dvh;position:relative;z-index:1;display:flex;flex-direction:column;padding:4vh 16px 0}
.container,.card,.principle-item,.us-card,.visit-item{display:grid}
.container{width:min(720px,100%);margin:0 auto;flex:1;gap:20px;align-content:start}
.principles-grid,.us-grid,.visit-grid{display:grid;gap:12px}
.principles-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
.us-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
.visit-grid{grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}
.principle-item,.visit-item{border-radius:12px;padding:12px;gap:4px;align-content:start}
.principle-title,.us-name,.visit-val{font-size:14px;font-weight:600;color:var(--text-strong)}
.principle-desc,.us-quote,.about-sub,.card-text{font-size:13px;line-height:1.65;color:var(--text-normal)}
.about-title{font-size:30px;font-weight:700;background:linear-gradient(120deg,#a5b4fc,#e879f9 60%,#f472b6);-webkit-background-clip:text;background-clip:text;color:transparent}
.status-strip,.stack-chips,.visit-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.status-strip{margin-top:10px}
.visit-head{justify-content:space-between}
.status-pill,.stack-chip{border-radius:999px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.05);font-size:12px;padding:4px 10px;color:var(--text-normal);display:inline-flex;align-items:center;gap:6px}
.status-dot{width:7px;height:7px;border-radius:50%;background:var(--success)}
.card{padding:22px 24px;gap:14px}
.liquid-glass{backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border-radius:20px;border:1px solid rgba(255,255,255,.14);background:rgba(18,22,36,.52)}
.quick-entry-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.quick-entry-link{display:grid;gap:3px;padding:12px 14px;border-radius:14px;text-decoration:none;transition:border-color .2s,transform .2s var(--ease-spring)}
.quick-entry-link:hover,.quick-entry-link:focus-visible{border-color:rgba(255,255,255,.26);transform:translateY(-2px)}
.quick-entry-label{font-size:13.5px;font-weight:600;color:var(--text-strong)}
.quick-entry-desc{font-size:12px;color:var(--text-dim)}
.recent-updates-list{display:grid;gap:8px;list-style:none;padding:0;margin:0}
.recent-update-item{border-radius:12px}
.recent-update-link{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;text-decoration:none;color:var(--text-normal)}
.recent-update-tag{font-size:11px;padding:2px 8px;border-radius:999px;background:rgba(129,140,248,.18);color:var(--accent-soft);font-weight:600}
.recent-update-title{flex:1;font-size:13px;color:var(--text-strong)}
.recent-update-date{font-size:12px;color:var(--text-muted)}
.card-title{font-size:14px;font-weight:600;color:var(--text-muted);letter-spacing:.06em}
.us-card{transition:border-color .2s,transform .2s var(--ease-spring);justify-items:center;gap:8px;padding:18px 14px;text-align:center}
.us-card:hover,.us-card:focus-visible{border-color:rgba(255,255,255,.24);transform:translateY(-2px)}
.us-card:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.us-avatar{position:relative;width:60px;height:60px;display:grid;place-items:center;border-radius:50%;overflow:hidden;font-size:22px;font-weight:700;color:#fff;background:linear-gradient(145deg,#818cf8,#ec4899)}
.us-avatar img,.us-avatar span{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:grid;place-items:center}
.us-go{color:var(--accent-soft);font-size:12.5px}
.visit-label{font-size:12px;color:var(--text-muted)}
.site-guide-shell{min-width:0}
.site-guide-disclosure{min-width:0}
.site-guide-summary{min-height:44px;display:flex;align-items:center;justify-content:space-between;gap:16px;list-style:none;cursor:pointer;border-radius:8px}
.site-guide-summary::-webkit-details-marker{display:none}
.site-guide-summary::marker{content:''}
.site-guide-summary>span{display:grid;gap:5px;min-width:0}
.site-guide-summary strong{font-size:14px;font-weight:600;color:var(--text-strong)}
.site-guide-summary small{font-size:12px;line-height:1.6;color:var(--text-muted);overflow-wrap:anywhere}
.site-guide-chevron{flex:none;width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;transition:rotate .2s}
.site-guide-disclosure[open]>.site-guide-summary .site-guide-chevron{rotate:180deg}
.site-guide-summary:hover strong{text-decoration:underline;text-underline-offset:4px}
.site-guide-panel{min-width:0;margin-top:16px}
.site-guide-state{font-size:13px;line-height:1.65;color:var(--text-normal)}
.site-guide-error{display:flex;flex-wrap:wrap;align-items:center;gap:12px;font-size:13px;line-height:1.65}
.site-guide-retry{min-height:44px;padding:8px 12px;border:1px solid rgba(255,255,255,.2);border-radius:10px;background:transparent;font:inherit;color:var(--text-strong);cursor:pointer}
:is(.site-guide-summary,.site-guide-panel,.site-guide-retry):focus-visible{outline:2px solid #a5b4fc;outline-offset:4px}
@media (forced-colors:active){:is(.site-guide-summary,.site-guide-panel,.site-guide-retry):focus-visible{outline-color:Highlight}.site-guide-retry{border-color:CanvasText}}
@media (max-width:640px){.principles-grid,.us-grid{grid-template-columns:1fr}.card{padding:18px}}
@media (prefers-reduced-motion:reduce){.us-card{transform:none;transition:none}.site-guide-chevron{transition:none}}
.resume-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.print-resume-btn,
.contact-copy-btn {
  min-height: 36px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid rgba(165, 180, 252, 0.36);
  background: rgba(129, 140, 248, 0.16);
  color: var(--text-strong);
  font-size: 13px;
  cursor: pointer;
}

.skill-bars {
  margin-top: 14px;
  display: grid;
  gap: 12px;
}

.skill-bar-meta {
  display: flex;
  justify-content: space-between;
  font-size: 13px;
  margin-bottom: 5px;
}

.skill-bar-group {
  opacity: 0.72;
  font-size: 12px;
}

.skill-bar-track {
  height: 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  overflow: hidden;
}

.skill-bar-fill {
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #818cf8, #e879f9);
}

.contact-cards {
  margin-top: 16px;
  display: grid;
  gap: 10px;
}

.contact-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-radius: 12px;
}

.contact-card-info {
  display: grid;
  gap: 2px;
}

.contact-card-label {
  font-size: 12px;
  opacity: 0.7;
}

.contact-card-value {
  font-size: 13.5px;
  word-break: break-all;
}

.contact-feedback {
  margin: 10px 0 0;
  font-size: 12.5px;
  color: #a5b4fc;
}

@media print {
  .about-page {
    background: #fff !important;
    color: #111827 !important;
  }
  .print-resume-btn,
  .contact-copy-btn {
    display: none !important;
  }
  .card {
    box-shadow: none !important;
    border: 1px solid #d1d5db !important;
    background: #fff !important;
  }
}
</style>
