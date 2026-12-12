<script setup lang="ts">
import { computed, ref } from 'vue'

export type SkillCategory = '全部' | '前端' | '后端' | '工程化' | '设计/三维'

export interface SkillNode {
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

export interface SkillEdge {
  key: string
  from: SkillNode
  to: SkillNode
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
</script>

<template>
  <section class="card glass enter skill-card" style="--d: 0.3s">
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
</template>

<style scoped>
.card { padding: 24px 28px; display: grid; gap: 14px; }
.card-title { font-size: 14px; font-weight: 600; color: rgba(255, 255, 255, 0.72); letter-spacing: 0.08em; }
.skill-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
.skill-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.skill-filter-chip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px; border-radius: 999px; font-size: 12px; color: rgba(255, 255, 255, 0.72); cursor: pointer; }
.skill-filter-chip:hover, .skill-filter-chip:focus-visible, .skill-filter-chip.is-active { color: var(--text-strong); border-color: rgba(165, 180, 252, 0.5); }
.skill-cat-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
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
.skill-detail { border-radius: 14px; display: grid; align-content: start; padding: 14px; gap: 8px; }
.skill-detail-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.skill-detail-title-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.skill-detail-name { font-size: 16px; font-weight: 700; color: var(--text-strong); }
.skill-badge { border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(255, 255, 255, 0.05); font-size: 11px; color: var(--text-normal); padding: 2px 8px; }
.skill-level-text { font-variant-numeric: tabular-nums; font-size: 12px; color: rgba(255, 255, 255, 0.72); }
.skill-meter { display: flex; align-items: center; gap: 8px; min-width: 120px; height: 5px; border-radius: 999px; background: rgba(255, 255, 255, 0.1); overflow: hidden; }
.skill-meter-fill { height: 100%; border-radius: 999px; transition: width 0.35s var(--ease-spring); }
.skill-detail-desc { font-size: 13px; line-height: 1.65; color: var(--text-normal); }
.skill-detail-meta { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.skill-meta-group { display: grid; gap: 6px; align-content: start; }
.skill-meta-label { font-size: 11.5px; color: rgba(255, 255, 255, 0.56); }
.skill-meta-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.skill-mini-chip { border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(255, 255, 255, 0.04); font-size: 12px; color: var(--text-normal); padding: 4px 10px; }
.skill-mini-chip.is-link { cursor: pointer; color: var(--accent-soft); }
.skill-mini-chip.is-link:hover, .skill-mini-chip.is-link:focus-visible { border-color: rgba(165, 180, 252, 0.45); color: #fff; }
@media (max-width: 560px) {
  .card { padding: 20px 18px; }
  .skill-detail-meta { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  .skill-filter-chip, .skill-edge, .skill-node, .skill-node-core, .skill-meter-fill { transform: none; transition: none; }
}
</style>
