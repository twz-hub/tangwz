<script setup lang="ts">
import { computed, ref } from 'vue'

import PageFooter from '@/components/PageFooter.vue'
import PageNav from '@/components/PageNav.vue'
import { blogConfig, lixqConfig, tangwzConfig } from '@/config'
import { useSiteSettings } from '@/composables/useSiteSettings'
import { useCoupleProfile } from '@/composables/useCoupleProfile'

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

type SkillCategory = '全部' | '前端' | '后端' | '工程化' | '设计/三维'

interface SkillNode {
  id: string
  name: string
  category: Exclude<SkillCategory, '全部'>
  level: number
  levelLabel: string
  owner: string
  x: number
  y: number
  connections: string[]
  description: string
  projects: string[]
}

const skillCategories: SkillCategory[] = ['全部', '前端', '后端', '工程化', '设计/三维']

const categoryColors: Record<Exclude<SkillCategory, '全部'>, string> = {
  前端: '#818cf8',
  后端: '#34d399',
  工程化: '#fbbf24',
  '设计/三维': '#f472b6',
}

const skillNodes: SkillNode[] = [
  {
    id: 'vue',
    name: 'Vue 3',
    category: '前端',
    level: 95,
    levelLabel: '核心主力',
    owner: 'Tangwz',
    x: 195,
    y: 120,
    connections: ['ts', 'vite', 'css', 'three'],
    description: '全站 SPA 骨架与组合式 API 架构，驱动双人主页、博客仪表盘与情侣空间。',
    projects: ['双人主页', 'Blog 仪表盘', '年度回忆册'],
  },
  {
    id: 'ts',
    name: 'TypeScript',
    category: '前端',
    level: 92,
    levelLabel: '核心主力',
    owner: 'Tangwz',
    x: 320,
    y: 85,
    connections: ['vue', 'workers', 'vite', 'playwright'],
    description: '前后端统一强类型约束，保障 API 契约、路由配置与复杂状态流转可靠。',
    projects: ['全站类型系统', 'Worker API 契约'],
  },
  {
    id: 'css',
    name: '液态玻璃 CSS',
    category: '设计/三维',
    level: 90,
    levelLabel: '深度定制',
    owner: '共同',
    x: 115,
    y: 225,
    connections: ['vue', 'three', 'ui'],
    description: '手写透明玻璃拟态、动态光斑与 spring 动效体系，兼顾可读性与零组件库轻量。',
    projects: ['全站玻璃基类', '动态昼夜背景'],
  },
  {
    id: 'three',
    name: 'Three.js',
    category: '设计/三维',
    level: 82,
    levelLabel: '创意交互',
    owner: '共同',
    x: 245,
    y: 245,
    connections: ['vue', 'css', 'ui'],
    description: '构建「我们的小窝」3D 小猫庭院，实现室内外穿梭、互动动作与材质光影。',
    projects: ['我们的小窝 (/nest)'],
  },
  {
    id: 'ui',
    name: '交互与排版',
    category: '设计/三维',
    level: 88,
    levelLabel: '体验打磨',
    owner: 'Lixq',
    x: 135,
    y: 72,
    connections: ['css', 'three', 'vue'],
    description: '打磨情侣空间、旅行手记与离线回忆册的视觉节奏、配色温度与细节反馈。',
    projects: ['情侣空间', '年度回忆册排版'],
  },
  {
    id: 'workers',
    name: 'Cloudflare Workers',
    category: '后端',
    level: 88,
    levelLabel: '边缘服务',
    owner: 'Tangwz',
    x: 455,
    y: 115,
    connections: ['ts', 'd1', 'security'],
    description: '零运行时依赖的纯 fetch 边缘接口，承担设备心跳、文章存取与口令鉴权。',
    projects: ['tangwz-api', '设备在线状态'],
  },
  {
    id: 'd1',
    name: 'Cloudflare D1',
    category: '后端',
    level: 85,
    levelLabel: '数据持久化',
    owner: 'Tangwz',
    x: 535,
    y: 215,
    connections: ['workers', 'security'],
    description: 'SQLite 边缘数据库，存储文章、动态、愿望清单、行程与本地压缩图片。',
    projects: ['D1 迁移体系', '原子频控桶'],
  },
  {
    id: 'security',
    name: '安全与鉴权',
    category: '后端',
    level: 84,
    levelLabel: '隐私防护',
    owner: 'Tangwz',
    x: 395,
    y: 230,
    connections: ['workers', 'd1', 'playwright'],
    description: 'SHA-256 timingSafeEqual 口令校验、字段级权限隔离与 D1 分钟级限频。',
    projects: ['双人口令隔离', 'CSP 与安全头'],
  },
  {
    id: 'vite',
    name: 'Vite & 性能预算',
    category: '工程化',
    level: 86,
    levelLabel: '构建优化',
    owner: 'Tangwz',
    x: 335,
    y: 165,
    connections: ['vue', 'ts', 'playwright'],
    description: '路由懒加载、悬停预取与 12 路由 gzip 闭包预算控制，保持首屏轻快。',
    projects: ['分包与预取', '资源完整性校验'],
  },
  {
    id: 'playwright',
    name: '自动化回归',
    category: '工程化',
    level: 80,
    levelLabel: '质量保障',
    owner: 'Tangwz',
    x: 495,
    y: 35,
    connections: ['ts', 'vite', 'security'],
    description: '覆盖接口契约、类型检查、路由渲染与多视口布局的自动化验证闭环。',
    projects: ['npm run check', 'Pages 冒烟测试'],
  },
]

const activeCategory = ref<SkillCategory>('全部')
const selectedSkillId = ref<string>('vue')
const hoveredSkillId = ref<string | null>(null)

const focusedSkillId = computed(() => hoveredSkillId.value ?? selectedSkillId.value)

const focusedSkill = computed(
  () => skillNodes.find((n) => n.id === focusedSkillId.value) ?? skillNodes[0]!,
)

const connectedIds = computed(() => {
  const id = focusedSkill.value.id
  return new Set([id, ...focusedSkill.value.connections])
})

const skillMap = computed(() => new Map(skillNodes.map((n) => [n.id, n])))

interface SkillEdge {
  key: string
  from: SkillNode
  to: SkillNode
}

const skillEdges = computed<SkillEdge[]>(() => {
  const seen = new Set<string>()
  const edges: SkillEdge[] = []
  for (const node of skillNodes) {
    for (const targetId of node.connections) {
      const key = [node.id, targetId].sort().join('--')
      if (seen.has(key)) continue
      const target = skillMap.value.get(targetId)
      if (!target) continue
      seen.add(key)
      edges.push({ key, from: node, to: target })
    }
  }
  return edges
})

function isNodeInCategory(node: SkillNode) {
  return activeCategory.value === '全部' || node.category === activeCategory.value
}

function isEdgeHighlighted(edge: SkillEdge) {
  const id = focusedSkill.value.id
  return edge.from.id === id || edge.to.id === id
}

function isEdgeDimmed(edge: SkillEdge) {
  if (activeCategory.value !== '全部') {
    const matchesCat = isNodeInCategory(edge.from) || isNodeInCategory(edge.to)
    if (!matchesCat) return true
  }
  return !isEdgeHighlighted(edge)
}

function selectCategory(cat: SkillCategory) {
  activeCategory.value = cat
  if (cat !== '全部' && !isNodeInCategory(focusedSkill.value)) {
    const firstMatch = skillNodes.find((n) => n.category === cat)
    if (firstMatch) selectedSkillId.value = firstMatch.id
  }
}

function selectSkill(id: string) {
  selectedSkillId.value = id
}

type TimelineCategory = '全部' | '里程碑' | '功能' | '工程'

interface TimelineMilestone {
  id: string
  date: string
  title: string
  category: Exclude<TimelineCategory, '全部'>
  summary: string
  highlights: string[]
}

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
const selectedMilestoneId = ref<string>(timelineMilestones[0]!.id)

const filteredMilestones = computed(() =>
  activeTimelineCategory.value === '全部'
    ? timelineMilestones
    : timelineMilestones.filter((m) => m.category === activeTimelineCategory.value),
)

const activeMilestone = computed(
  () =>
    filteredMilestones.value.find((m) => m.id === selectedMilestoneId.value) ??
    filteredMilestones.value[0] ??
    timelineMilestones[0]!,
)

function selectTimelineCategory(cat: TimelineCategory) {
  activeTimelineCategory.value = cat
  if (!filteredMilestones.value.some((m) => m.id === selectedMilestoneId.value)) {
    const first = filteredMilestones.value[0]
    if (first) selectedMilestoneId.value = first.id
  }
}

function selectMilestone(id: string) {
  selectedMilestoneId.value = id
}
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

      <!-- 技能图谱 -->
      <section class="card glass enter" style="--d: 0.3s">
        <div class="skill-head">
          <h2 class="card-title">技能图谱</h2>
          <div class="skill-filters" role="tablist" aria-label="技能分类筛选">
            <button
              v-for="cat in skillCategories"
              :key="cat"
              type="button"
              role="tab"
              :aria-selected="activeCategory === cat"
              class="skill-filter-chip glass-chip"
              :class="{ 'is-active': activeCategory === cat }"
              @click="selectCategory(cat)"
            >
              <span
                v-if="cat !== '全部'"
                class="skill-cat-dot"
                :style="{ background: categoryColors[cat] }"
                aria-hidden="true"
              ></span>
              {{ cat }}
            </button>
          </div>
        </div>

        <div class="skill-graph-wrap glass-chip">
          <svg
            class="skill-svg"
            viewBox="0 0 640 285"
            role="img"
            aria-label="Tangwz 与 Lixq 的技能关联图谱"
          >
            <g class="skill-edges">
              <line
                v-for="edge in skillEdges"
                :key="edge.key"
                :x1="edge.from.x"
                :y1="edge.from.y"
                :x2="edge.to.x"
                :y2="edge.to.y"
                class="skill-edge"
                :class="{
                  'is-highlighted': isEdgeHighlighted(edge),
                  'is-dimmed': isEdgeDimmed(edge),
                }"
              />
            </g>

            <g class="skill-nodes">
              <g
                v-for="node in skillNodes"
                :key="node.id"
                role="button"
                tabindex="0"
                :aria-label="`${node.name}，${node.category}，${node.levelLabel}`"
                :aria-pressed="focusedSkill.id === node.id"
                class="skill-node"
                :class="{
                  'is-selected': focusedSkill.id === node.id,
                  'is-connected': connectedIds.has(node.id) && focusedSkill.id !== node.id,
                  'is-dimmed': !isNodeInCategory(node) && !connectedIds.has(node.id),
                }"
                :transform="`translate(${node.x}, ${node.y})`"
                @mouseenter="hoveredSkillId = node.id"
                @mouseleave="hoveredSkillId = null"
                @click="selectSkill(node.id)"
                @keydown.enter="selectSkill(node.id)"
                @keydown.space.prevent="selectSkill(node.id)"
              >
                <circle
                  v-if="focusedSkill.id === node.id"
                  r="24"
                  class="skill-node-halo"
                  :stroke="categoryColors[node.category]"
                />
                <circle
                  :r="focusedSkill.id === node.id ? 15 : connectedIds.has(node.id) ? 12 : 10"
                  class="skill-node-core"
                  :fill="categoryColors[node.category]"
                />
                <text y="28" text-anchor="middle" class="skill-node-label">
                  {{ node.name }}
                </text>
              </g>
            </g>
          </svg>
        </div>

        <div class="skill-detail glass-chip" aria-live="polite">
          <div class="skill-detail-top">
            <div class="skill-detail-title-row">
              <span
                class="skill-cat-dot"
                :style="{ background: categoryColors[focusedSkill.category] }"
                aria-hidden="true"
              ></span>
              <h3 class="skill-detail-name">{{ focusedSkill.name }}</h3>
              <span class="skill-badge">{{ focusedSkill.category }}</span>
              <span class="skill-badge">{{ focusedSkill.owner }}</span>
            </div>
            <span class="skill-level-text">{{ focusedSkill.levelLabel }} · {{ focusedSkill.level }}%</span>
          </div>

          <div class="skill-meter" aria-hidden="true">
            <div
              class="skill-meter-fill"
              :style="{
                width: `${focusedSkill.level}%`,
                background: categoryColors[focusedSkill.category],
              }"
            ></div>
          </div>

          <p class="skill-detail-desc">{{ focusedSkill.description }}</p>

          <div class="skill-detail-meta">
            <div class="skill-meta-group">
              <span class="skill-meta-label">应用项目</span>
              <div class="skill-meta-chips">
                <span v-for="proj in focusedSkill.projects" :key="proj" class="skill-mini-chip">
                  {{ proj }}
                </span>
              </div>
            </div>
            <div class="skill-meta-group">
              <span class="skill-meta-label">关联技能</span>
              <div class="skill-meta-chips">
                <button
                  v-for="connId in focusedSkill.connections"
                  :key="connId"
                  type="button"
                  class="skill-mini-chip is-link"
                  @click="selectSkill(connId)"
                >
                  {{ skillMap.get(connId)?.name ?? connId }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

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

        <ol class="timeline-list" aria-label="站点演进时间线">
          <li v-for="item in filteredMilestones" :key="item.id" class="timeline-item">
            <button
              type="button"
              class="timeline-btn glass-chip spotlight"
              :class="{ 'is-active': activeMilestone.id === item.id }"
              :aria-pressed="activeMilestone.id === item.id"
              @click="selectMilestone(item.id)"
            >
              <span
                class="timeline-node"
                :style="{ background: timelineCategoryColors[item.category] }"
                aria-hidden="true"
              ></span>
              <span class="timeline-meta">
                <span class="timeline-date">{{ item.date }}</span>
                <span class="timeline-badge">{{ item.category }}</span>
              </span>
              <span class="timeline-title">{{ item.title }}</span>
            </button>
          </li>
        </ol>

        <div class="timeline-detail glass-chip" aria-live="polite">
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
            <span class="timeline-date">{{ activeMilestone.date }}</span>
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
.principle-item, .timeline-detail, .skill-detail { border-radius: 14px; display: grid; align-content: start; padding: 14px; gap: 8px; }
.principle-item { gap: 6px; }
.timeline-detail { padding: 14px 16px; }
.principle-title, .timeline-title, .timeline-detail-title, .us-name, .dir-name, .timeline-highlights, .skill-detail-name { font-weight: 600; color: var(--text-strong); }
.principle-title, .timeline-title, .dir-name { font-size: 14px; }
.timeline-detail-title { font-size: 15px; }
.us-name { font-size: 15.5px; }
.timeline-highlights, .skill-detail-name { font-size: 16px; font-weight: 700; }
.principle-desc, .dir-desc { font-size: 12px; color: rgba(255, 255, 255, 0.68); }
.principle-desc { font-size: 12.5px; line-height: 1.6; }
.about-title { font-size: 30px; font-weight: 700; background: linear-gradient(120deg, #a5b4fc, #e879f9 60%, #f472b6); -webkit-background-clip: text; background-clip: text; color: transparent; }
.about-sub { margin-top: 4px; font-size: 13.5px; color: rgba(255, 255, 255, 0.72); }
.status-strip { margin-top: 12px; display: flex; flex-wrap: wrap; gap: 8px; }
.status-pill, .timeline-badge, .skill-badge, .skill-mini-chip, .stack-chip { border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(255, 255, 255, 0.04); font-size: 12px; color: var(--text-normal); }
.status-pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 11px; background: rgba(255, 255, 255, 0.05); }
.status-pill, .timeline-date, .skill-level-text { font-variant-numeric: tabular-nums; }
.status-dot, .skill-cat-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.status-dot { background: var(--success); box-shadow: 0 0 8px rgba(110, 231, 183, 0.7); }
.card { padding: 24px 28px; display: grid; gap: 14px; }
.card-title { font-size: 14px; font-weight: 600; color: rgba(255, 255, 255, 0.72); letter-spacing: 0.08em; }
.card-text { font-size: 14.5px; color: var(--text-normal); line-height: 1.85; }
.us-grid, .dir-grid, .skill-detail-meta { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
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
.stack-chips, .skill-head, .timeline-head, .skill-filters, .timeline-filters, .timeline-detail-head, .skill-detail-top, .skill-detail-title-row, .timeline-detail-title-row, .skill-meta-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.skill-head, .timeline-head, .timeline-detail-head, .skill-detail-top { justify-content: space-between; }
.skill-head, .timeline-head { gap: 10px; }
.skill-filters, .timeline-filters { gap: 6px; }
.skill-filter-chip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px; border-radius: 999px; font-size: 12px; color: rgba(255, 255, 255, 0.72); cursor: pointer; }
.skill-filter-chip:hover, .skill-filter-chip:focus-visible, .skill-filter-chip.is-active { color: var(--text-strong); border-color: rgba(165, 180, 252, 0.5); }
.skill-graph-wrap { border-radius: 16px; padding: 10px; overflow: hidden; }
.skill-svg { width: 100%; height: auto; display: block; user-select: none; }
.skill-edge { stroke: rgba(255, 255, 255, 0.16); stroke-width: 1.4; }
.skill-edge.is-highlighted { stroke: rgba(165, 180, 252, 0.78); stroke-width: 2.2; }
.skill-edge.is-dimmed, .skill-node.is-dimmed { opacity: 0.25; }
.skill-node { cursor: pointer; outline: none; }
.skill-node-core { stroke: rgba(255, 255, 255, 0.45); stroke-width: 1.5; }
.skill-node.is-selected .skill-node-core, .skill-node:hover .skill-node-core, .skill-node:focus-visible .skill-node-core { stroke: #fff; stroke-width: 2; }
.skill-node-halo { fill: none; stroke-width: 1.5; stroke-opacity: 0.5; }
.skill-node-label { fill: rgba(255, 255, 255, 0.78); font-size: 11px; font-weight: 500; pointer-events: none; }
.skill-node.is-selected .skill-node-label, .skill-node.is-connected .skill-node-label { fill: #fff; font-weight: 600; }
.skill-meter { display: flex; align-items: center; gap: 8px; min-width: 120px; height: 5px; border-radius: 999px; background: rgba(255, 255, 255, 0.1); overflow: hidden; }
.skill-meter-fill { height: 100%; border-radius: 999px; transition: width 0.35s var(--ease-spring); }
.timeline-list { position: relative; list-style: none; margin: 0; padding: 0 0 0 18px; display: grid; gap: 10px; }
.timeline-list::before { content: ""; position: absolute; left: 5px; top: 12px; bottom: 12px; width: 1px; background: linear-gradient(to bottom, rgba(165, 180, 252, 0.45), rgba(244, 114, 182, 0.35), rgba(255, 255, 255, 0.08)); }
.timeline-item { position: relative; }
.timeline-btn { width: 100%; text-align: left; padding: 11px 14px; border-radius: 14px; display: grid; gap: 4px; cursor: pointer; color: var(--text-normal); transition: border-color 0.2s, transform 0.2s var(--ease-spring), box-shadow 0.2s; }
.timeline-btn:hover, .timeline-btn:focus-visible { border-color: rgba(255, 255, 255, 0.24); color: var(--text-strong); outline: none; }
.timeline-btn.is-active { border-color: rgba(165, 180, 252, 0.52); box-shadow: 0 0 16px rgba(99, 102, 241, 0.2); color: var(--text-strong); }
.timeline-node { position: absolute; left: -17px; top: 18px; width: 9px; height: 9px; border-radius: 50%; box-shadow: 0 0 0 3px rgba(15, 23, 42, 0.65); }
.timeline-meta { display: flex; align-items: center; gap: 8px; }
.timeline-date { font-size: 12px; color: rgba(255, 255, 255, 0.62); }
.timeline-badge, .skill-badge { padding: 2px 8px; background: rgba(255, 255, 255, 0.05); font-size: 11px; }
.timeline-detail-desc, .skill-detail-desc { font-size: 13px; line-height: 1.65; color: var(--text-normal); }
.skill-level-text { font-size: 12px; color: rgba(255, 255, 255, 0.72); }
.skill-meta-group { display: grid; gap: 6px; align-content: start; }
.skill-meta-label { font-size: 11.5px; color: rgba(255, 255, 255, 0.56); }
.skill-mini-chip, .stack-chip { padding: 4px 10px; }
.skill-mini-chip.is-link { cursor: pointer; color: var(--accent-soft); }
.skill-mini-chip.is-link:hover, .skill-mini-chip.is-link:focus-visible { border-color: rgba(165, 180, 252, 0.45); color: #fff; }
@media (max-width: 640px) { .principles-grid { grid-template-columns: 1fr; } }
@media (max-width: 560px) { .card { padding: 20px 18px; } .us-grid, .dir-grid, .skill-detail-meta { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .us-card, .dir-item, .dir-arrow, .skill-filter-chip, .skill-edge, .skill-node, .skill-node-core, .skill-meter-fill { transform: none; transition: none; } }
</style>
