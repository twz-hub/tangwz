<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref } from 'vue'

import PageFooter from '@/components/PageFooter.vue'
import PageNav from '@/components/PageNav.vue'
import { blogConfig, lixqConfig, tangwzConfig } from '@/config'
import {
  filterMilestones,
  getAdjacentMilestoneId,
  getTimelinePeriods,
  getTimelineStats,
  type TimelineCategory,
  type TimelineMilestone,
} from '@/lib/aboutTimeline'
import { useSiteSettings } from '@/composables/useSiteSettings'
import { useCoupleProfile } from '@/composables/useCoupleProfile'

const AboutSkillGraph = defineAsyncComponent(() => import('@/components/about/AboutSkillGraph.vue'))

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

const timelineCategories: TimelineCategory[] = ['全部', '里程碑', '功能', '工程']

const timelineCategoryColors: Record<Exclude<TimelineCategory, '全部'>, string> = {
  里程碑: '#f472b6',
  功能: '#818cf8',
  工程: '#34d399',
}

const timelineMilestones: TimelineMilestone[] = [
  {
    id: 'origin',
    date: '2026-10',
    title: '小站启程',
    category: '里程碑',
    summary: '确立 Tangwz 与 Lixq 的双人共同主页与独立个人主页架构，上线深色液态玻璃视觉体系。',
    highlights: ['双人门户 / 与 /tangwz、/lixq', '昼夜动态视频背景'],
  },
  {
    id: 'edge-api',
    date: '2026-10',
    title: '边缘接口与 D1 落库',
    category: '工程',
    summary: '零依赖 Cloudflare Worker + D1 投入使用，承担设备在线心跳、博客文章与口令鉴权。',
    highlights: ['PC / 手机在线状态', 'SHA-256 口令校验'],
  },
  {
    id: 'couple-space',
    date: '2026-11',
    title: '情侣空间与私密清单',
    category: '功能',
    summary: '上线情侣空间、纪念日倒计时、心愿单与「想做的事」，双人口令各自归属、互不越权。',
    highlights: ['本地压缩照片直存', '双人字段级权限隔离'],
  },
  {
    id: 'nest-3d',
    date: '2026-11',
    title: '我们的小窝 3D 庭院',
    category: '功能',
    summary: '引入 Three.js 打造可交互小猫庭院，支持室内外穿梭、动作触发与桌面/移动端适配。',
    highlights: ['室内外平滑切换', '减少动态效果适配'],
  },
  {
    id: 'memories-trips',
    date: '2026-12',
    title: '一起出发与年度回忆册',
    category: '功能',
    summary: '补齐旅行计划、行前清单与年度回忆册，支持导出独立单文件 HTML 离线长期留存。',
    highlights: ['独立 HTML 离线导出', '多尺寸排版自适应'],
  },
  {
    id: 'hardening',
    date: '2026-12',
    title: '性能预算与自动化回归',
    category: '工程',
    summary: '建立 12 路由 gzip 闭包预算、D1 原子限频与端到端回归套件，持续打磨细节体验。',
    highlights: ['400+ 工程检查项', '零第三方追踪'],
  },
]

const activeTimelineCategory = ref<TimelineCategory>('全部')
const activeTimelinePeriod = ref<string>('全部')
const selectedMilestoneId = ref<string>(timelineMilestones[0]!.id)
const expandedMilestoneIds = ref<Set<string>>(new Set([timelineMilestones[0]!.id]))

const timelinePeriods = computed(() => getTimelinePeriods(timelineMilestones))

const filteredMilestones = computed(() =>
  filterMilestones(timelineMilestones, {
    category: activeTimelineCategory.value,
    period: activeTimelinePeriod.value,
  }),
)

const timelineStats = computed(() => getTimelineStats(filteredMilestones.value))

const activeMilestone = computed(
  () =>
    filteredMilestones.value.find((m) => m.id === selectedMilestoneId.value) ??
    filteredMilestones.value[0] ??
    null,
)

const activeMilestoneIndex = computed(() =>
  activeMilestone.value
    ? filteredMilestones.value.findIndex((m) => m.id === activeMilestone.value!.id)
    : -1,
)

const prevMilestoneId = computed(() =>
  activeMilestone.value
    ? getAdjacentMilestoneId(filteredMilestones.value, activeMilestone.value.id, 'prev')
    : null,
)

const nextMilestoneId = computed(() =>
  activeMilestone.value
    ? getAdjacentMilestoneId(filteredMilestones.value, activeMilestone.value.id, 'next')
    : null,
)

const allExpanded = computed(
  () =>
    filteredMilestones.value.length > 0 &&
    filteredMilestones.value.every((m) => expandedMilestoneIds.value.has(m.id)),
)

function ensureValidMilestoneSelection() {
  if (!filteredMilestones.value.some((m) => m.id === selectedMilestoneId.value)) {
    const first = filteredMilestones.value[0]
    if (first) {
      selectedMilestoneId.value = first.id
      const next = new Set(expandedMilestoneIds.value)
      next.add(first.id)
      expandedMilestoneIds.value = next
    }
  }
}

function selectTimelineCategory(cat: TimelineCategory) {
  activeTimelineCategory.value = cat
  ensureValidMilestoneSelection()
}

function selectTimelinePeriod(period: string) {
  activeTimelinePeriod.value = period
  ensureValidMilestoneSelection()
}

function selectMilestone(id: string) {
  selectedMilestoneId.value = id
  const next = new Set(expandedMilestoneIds.value)
  next.add(id)
  expandedMilestoneIds.value = next
}

function toggleMilestoneExpand(id: string) {
  const next = new Set(expandedMilestoneIds.value)
  if (next.has(id)) {
    next.delete(id)
  } else {
    next.add(id)
  }
  expandedMilestoneIds.value = next
}

function toggleExpandAll() {
  if (allExpanded.value) {
    expandedMilestoneIds.value = new Set()
  } else {
    expandedMilestoneIds.value = new Set(filteredMilestones.value.map((m) => m.id))
  }
}

function stepMilestone(direction: 'prev' | 'next') {
  const targetId = direction === 'prev' ? prevMilestoneId.value : nextMilestoneId.value
  if (targetId) selectMilestone(targetId)
}

function resetTimelineFilters() {
  activeTimelineCategory.value = '全部'
  activeTimelinePeriod.value = '全部'
  ensureValidMilestoneSelection()
}

interface VisitRecord {
  totalVisits: number
  firstVisit: string
  lastVisit: string
}

const VISIT_STORAGE_KEY = 'tangwz:about-visits'
const SESSION_COUNT_KEY = 'tangwz:about-session-visits'
const visitStats = ref<VisitRecord>({ totalVisits: 1, firstVisit: '', lastVisit: '' })
const sessionVisits = ref(1)
const remoteTotalVisits = ref<number | null>(null)

function formatVisitTime(iso: string): string {
  if (!iso) return '刚刚'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '刚刚'
  return d.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

onMounted(() => {
  const nowIso = new Date().toISOString()
  try {
    const raw = localStorage.getItem(VISIT_STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as Partial<VisitRecord>) : null
    const next: VisitRecord = {
      totalVisits: (typeof parsed?.totalVisits === 'number' && parsed.totalVisits > 0 ? parsed.totalVisits : 0) + 1,
      firstVisit: typeof parsed?.firstVisit === 'string' && parsed.firstVisit ? parsed.firstVisit : nowIso,
      lastVisit: nowIso,
    }
    localStorage.setItem(VISIT_STORAGE_KEY, JSON.stringify(next))
    visitStats.value = next

    const sRaw = sessionStorage.getItem(SESSION_COUNT_KEY)
    const sCount = (sRaw ? Number.parseInt(sRaw, 10) || 0 : 0) + 1
    sessionStorage.setItem(SESSION_COUNT_KEY, String(sCount))
    sessionVisits.value = sCount
  } catch {
    visitStats.value = { totalVisits: 1, firstVisit: nowIso, lastVisit: nowIso }
  }

  const apiBase = (import.meta.env.VITE_API_BASE as string | undefined) || ''
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 2500)
  fetch(`${apiBase}/api/site/stats`, { signal: controller.signal })
    .then((res) => (res.ok ? res.json() : null))
    .then((data: { totalVisits?: number; visits?: number } | null) => {
      const count = data?.totalVisits ?? data?.visits
      if (typeof count === 'number' && Number.isFinite(count) && count >= 0) {
        remoteTotalVisits.value = count
      }
    })
    .catch(() => {
      // 端点不可用时静默降级为本地访客计数
    })
    .finally(() => window.clearTimeout(timer))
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

      <!-- 站点时间线 -->
      <section class="card glass enter" style="--d: 0.305s">
        <div class="timeline-head">
          <h2 class="card-title">站点时间线</h2>
          <div class="timeline-filters" role="tablist" aria-label="时间线分类筛选">
            <button
              v-for="cat in timelineCategories"
              :key="cat"
              type="button"
              role="tab"
              :aria-selected="activeTimelineCategory === cat"
              class="skill-filter-chip glass-chip"
              :class="{ 'is-active': activeTimelineCategory === cat }"
              @click="selectTimelineCategory(cat)"
            >
              <span
                v-if="cat !== '全部'"
                class="skill-cat-dot"
                :style="{ background: timelineCategoryColors[cat] }"
                aria-hidden="true"
              ></span>
              {{ cat }}
            </button>
          </div>
        </div>

        <div class="timeline-controls">
          <div class="timeline-periods" role="tablist" aria-label="时间线月份筛选">
            <button
              v-for="period in timelinePeriods"
              :key="period"
              type="button"
              role="tab"
              :aria-selected="activeTimelinePeriod === period"
              class="skill-filter-chip glass-chip"
              :class="{ 'is-active': activeTimelinePeriod === period }"
              @click="selectTimelinePeriod(period)"
            >
              {{ period === '全部' ? '全部时段' : period }}
            </button>
          </div>
          <div class="timeline-summary-bar">
            <span class="timeline-stat-pill">共 {{ timelineStats.total }} 项</span>
            <span class="timeline-stat-pill">{{ timelineStats.span }}</span>
            <span class="timeline-stat-pill">
              里程碑 {{ timelineStats.byCategory.里程碑 }} · 功能 {{ timelineStats.byCategory.功能 }} · 工程 {{ timelineStats.byCategory.工程 }}
            </span>
            <button
              v-if="filteredMilestones.length > 0"
              type="button"
              class="timeline-action-btn glass-chip"
              @click="toggleExpandAll"
            >
              {{ allExpanded ? '收起全部' : '展开全部' }}
            </button>
          </div>
        </div>

        <ol v-if="filteredMilestones.length > 0" class="timeline-list" aria-label="站点演进时间线">
          <li
            v-for="(item, idx) in filteredMilestones"
            :key="item.id"
            v-reveal
            class="timeline-item"
            :style="{ '--rd': `${idx * 0.04}s` }"
          >
            <div
              class="timeline-card glass-chip spotlight"
              :class="{ 'is-active': activeMilestone?.id === item.id }"
            >
              <span
                class="timeline-node"
                :style="{ background: timelineCategoryColors[item.category] }"
                aria-hidden="true"
              ></span>
              <div class="timeline-card-row">
                <button
                  type="button"
                  class="timeline-btn"
                  :aria-pressed="activeMilestone?.id === item.id"
                  @click="selectMilestone(item.id)"
                >
                  <span class="timeline-meta">
                    <span class="timeline-date">{{ item.date }}</span>
                    <span class="timeline-badge">{{ item.category }}</span>
                  </span>
                  <span class="timeline-title">{{ item.title }}</span>
                </button>
                <button
                  type="button"
                  class="timeline-expand-btn"
                  :aria-expanded="expandedMilestoneIds.has(item.id)"
                  :aria-label="`${expandedMilestoneIds.has(item.id) ? '收起' : '展开'} ${item.title} 详情`"
                  @click="toggleMilestoneExpand(item.id)"
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="16"
                    height="16"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    class="timeline-chevron"
                    :class="{ 'is-open': expandedMilestoneIds.has(item.id) }"
                    aria-hidden="true"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
              </div>
              <div v-if="expandedMilestoneIds.has(item.id)" class="timeline-inline-body">
                <p class="timeline-inline-desc">{{ item.summary }}</p>
                <div class="timeline-highlights">
                  <span v-for="tag in item.highlights" :key="tag" class="skill-mini-chip">
                    {{ tag }}
                  </span>
                </div>
              </div>
            </div>
          </li>
        </ol>

        <div v-else class="timeline-empty glass-chip">
          <p class="timeline-detail-desc">当前筛选条件下暂无里程碑记录</p>
          <button type="button" class="timeline-action-btn glass-chip" @click="resetTimelineFilters">
            重置筛选
          </button>
        </div>

        <div v-if="activeMilestone" class="timeline-detail glass-chip" aria-live="polite">
          <div class="timeline-detail-head">
            <div class="timeline-detail-title-row">
              <span
                class="skill-cat-dot"
                :style="{ background: timelineCategoryColors[activeMilestone.category] }"
                aria-hidden="true"
              ></span>
              <h3 class="timeline-detail-title">{{ activeMilestone.title }}</h3>
              <span class="timeline-badge">{{ activeMilestone.category }}</span>
            </div>
            <div class="timeline-nav-group">
              <span class="timeline-date">{{ activeMilestone.date }}</span>
              <div class="timeline-nav-controls" role="group" aria-label="里程碑前后导航">
                <button
                  type="button"
                  class="timeline-nav-btn glass-chip"
                  :disabled="!prevMilestoneId"
                  aria-label="上一项里程碑"
                  @click="stepMilestone('prev')"
                >
                  ←
                </button>
                <span class="timeline-nav-pos">{{ activeMilestoneIndex + 1 }} / {{ filteredMilestones.length }}</span>
                <button
                  type="button"
                  class="timeline-nav-btn glass-chip"
                  :disabled="!nextMilestoneId"
                  aria-label="下一项里程碑"
                  @click="stepMilestone('next')"
                >
                  →
                </button>
              </div>
            </div>
          </div>
          <p class="timeline-detail-desc">{{ activeMilestone.summary }}</p>
          <div class="timeline-highlights">
            <span v-for="tag in activeMilestone.highlights" :key="tag" class="skill-mini-chip">
              {{ tag }}
            </span>
          </div>
        </div>
      </section>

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
.stack-chips, .timeline-head, .timeline-filters, .timeline-detail-head, .timeline-detail-title-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.timeline-head, .timeline-detail-head { justify-content: space-between; }
.timeline-head { gap: 10px; }
.timeline-filters { gap: 6px; }
.skill-filter-chip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px; border-radius: 999px; font-size: 12px; color: rgba(255, 255, 255, 0.72); cursor: pointer; }
.skill-filter-chip:hover, .skill-filter-chip:focus-visible, .skill-filter-chip.is-active { color: var(--text-strong); border-color: rgba(165, 180, 252, 0.5); }
.timeline-controls { display: grid; gap: 10px; }
.timeline-periods, .timeline-summary-bar, .timeline-nav-group, .timeline-nav-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.timeline-summary-bar { justify-content: space-between; }
.timeline-stat-pill { font-size: 11.5px; color: rgba(255, 255, 255, 0.68); padding: 3px 9px; border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.03); font-variant-numeric: tabular-nums; }
.timeline-action-btn, .timeline-nav-btn { padding: 4px 10px; border-radius: 999px; font-size: 11.5px; color: var(--text-normal); cursor: pointer; transition: border-color 0.2s, color 0.2s, transform 0.2s var(--ease-spring); }
.timeline-action-btn:hover, .timeline-action-btn:focus-visible, .timeline-nav-btn:hover:not(:disabled), .timeline-nav-btn:focus-visible:not(:disabled) { border-color: rgba(165, 180, 252, 0.5); color: var(--text-strong); outline: none; }
.timeline-nav-btn:disabled { opacity: 0.35; cursor: not-allowed; }
.timeline-nav-pos { font-size: 11.5px; color: rgba(255, 255, 255, 0.68); font-variant-numeric: tabular-nums; min-width: 34px; text-align: center; }
.timeline-list { position: relative; list-style: none; margin: 0; padding: 0 0 0 18px; display: grid; gap: 10px; }
.timeline-list::before { content: ""; position: absolute; left: 5px; top: 12px; bottom: 12px; width: 1px; background: linear-gradient(to bottom, rgba(165, 180, 252, 0.45), rgba(244, 114, 182, 0.35), rgba(255, 255, 255, 0.08)); }
.timeline-item { position: relative; }
.timeline-card { border-radius: 14px; padding: 11px 14px; display: grid; gap: 8px; transition: border-color 0.2s, box-shadow 0.2s; }
.timeline-card.is-active { border-color: rgba(165, 180, 252, 0.52); box-shadow: 0 0 16px rgba(99, 102, 241, 0.2); }
.timeline-card-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.timeline-btn { flex: 1; min-width: 0; background: none; border: none; padding: 0; text-align: left; display: grid; gap: 4px; cursor: pointer; color: var(--text-normal); }
.timeline-btn:hover, .timeline-btn:focus-visible { color: var(--text-strong); outline: none; }
.timeline-expand-btn { flex-shrink: 0; width: 28px; height: 28px; display: grid; place-items: center; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.04); color: rgba(255, 255, 255, 0.72); cursor: pointer; transition: border-color 0.2s, color 0.2s; }
.timeline-expand-btn:hover, .timeline-expand-btn:focus-visible { border-color: rgba(165, 180, 252, 0.45); color: var(--text-strong); outline: none; }
.timeline-chevron { transition: transform 0.25s var(--ease-spring); }
.timeline-chevron.is-open { transform: rotate(180deg); }
.timeline-inline-body { display: grid; gap: 8px; padding-top: 6px; border-top: 1px solid rgba(255, 255, 255, 0.08); }
.timeline-inline-desc { font-size: 12.5px; line-height: 1.6; color: rgba(255, 255, 255, 0.78); }
.timeline-empty { border-radius: 14px; padding: 18px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
.timeline-node { position: absolute; left: -17px; top: 18px; width: 9px; height: 9px; border-radius: 50%; box-shadow: 0 0 0 3px rgba(15, 23, 42, 0.65); }
.timeline-meta { display: flex; align-items: center; gap: 8px; }
.timeline-date { font-size: 12px; color: rgba(255, 255, 255, 0.62); }
.timeline-badge { padding: 2px 8px; background: rgba(255, 255, 255, 0.05); font-size: 11px; }
.timeline-detail-desc { font-size: 13px; line-height: 1.65; color: var(--text-normal); }
.skill-mini-chip, .stack-chip { padding: 4px 10px; }
@media (max-width: 640px) { .principles-grid { grid-template-columns: 1fr; } }
@media (max-width: 560px) { .card { padding: 20px 18px; } .us-grid, .dir-grid { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .us-card, .dir-item, .dir-arrow, .skill-filter-chip { transform: none; transition: none; } }
.visit-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.visit-head .card-title { margin-bottom: 0; }
.visit-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; }
.visit-item { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: 12px; }
.visit-label { font-size: 12px; color: var(--text-muted); }
.visit-val { font-size: 14px; font-weight: 600; color: var(--text-strong); font-variant-numeric: tabular-nums; }
</style>
