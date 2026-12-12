<script setup lang="ts">
import { computed, ref } from 'vue'

export type SkillCategory = '全部' | '前端' | '后端' | '工程化' | '设计/三维'
export type SkillViewMode = 'graph' | 'tree'
export type SkillOwnerFilter = '全部成员' | 'Tangwz' | 'Lixq' | '共同'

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
  prerequisites?: string[]
  extensions?: string[]
  description: string
  projects: string[]
}

export interface SkillEdge {
  key: string
  from: SkillNode
  to: SkillNode
}

const skillCategories: SkillCategory[] = ['全部', '前端', '后端', '工程化', '设计/三维']
const treeCategoryList: Exclude<SkillCategory, '全部'>[] = ['前端', '后端', '工程化', '设计/三维']
const ownerFilters: SkillOwnerFilter[] = ['全部成员', 'Tangwz', 'Lixq', '共同']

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
    prerequisites: ['ts', 'css'],
    extensions: ['three', 'vite'],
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
    prerequisites: [],
    extensions: ['vue', 'workers', 'vite', 'playwright'],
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
    prerequisites: ['ui'],
    extensions: ['vue', 'three'],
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
    prerequisites: ['vue', 'css', 'ui'],
    extensions: [],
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
    prerequisites: [],
    extensions: ['css', 'three', 'vue'],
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
    prerequisites: ['ts'],
    extensions: ['d1', 'security'],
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
    prerequisites: ['workers'],
    extensions: ['security'],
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
    prerequisites: ['workers', 'd1'],
    extensions: ['playwright'],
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
    prerequisites: ['vue', 'ts'],
    extensions: ['playwright'],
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
    prerequisites: ['ts', 'vite', 'security'],
    extensions: [],
    description: '覆盖接口契约、类型检查、路由渲染与多视口布局的自动化验证闭环。',
    projects: ['npm run check', 'Pages 冒烟测试'],
  },
]

const viewMode = ref<SkillViewMode>('graph')
const activeCategory = ref<SkillCategory>('全部')
const activeOwner = ref<SkillOwnerFilter>('全部成员')
const searchQuery = ref<string>('')
const selectedSkillId = ref<string>('vue')
const hoveredSkillId = ref<string | null>(null)

const skillMap = computed(() => new Map(skillNodes.map((n) => [n.id, n])))

function isNodeInCategory(node: SkillNode) {
  return activeCategory.value === '全部' || node.category === activeCategory.value
}

function isNodeMatchingOwner(node: SkillNode) {
  return activeOwner.value === '全部成员' || node.owner === activeOwner.value
}

function isNodeMatchingSearch(node: SkillNode) {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return true
  if (node.name.toLowerCase().includes(q)) return true
  if (node.description.toLowerCase().includes(q)) return true
  if (node.levelLabel.toLowerCase().includes(q)) return true
  return node.projects.some((p) => p.toLowerCase().includes(q))
}

function isNodeMatchingFilter(node: SkillNode) {
  return isNodeInCategory(node) && isNodeMatchingOwner(node) && isNodeMatchingSearch(node)
}

const filteredNodes = computed(() => skillNodes.filter(isNodeMatchingFilter))

const hasActiveFilter = computed(
  () =>
    activeCategory.value !== '全部' ||
    activeOwner.value !== '全部成员' ||
    searchQuery.value.trim().length > 0,
)

const focusedSkillId = computed(() => hoveredSkillId.value ?? selectedSkillId.value)

const focusedSkill = computed(
  () => skillNodes.find((n) => n.id === focusedSkillId.value) ?? skillNodes[0]!,
)

const connectedIds = computed(() => {
  const id = focusedSkill.value.id
  return new Set([id, ...focusedSkill.value.connections])
})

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

const filteredStats = computed(() => {
  const list = filteredNodes.value
  const total = list.length
  const avgLevel =
    total > 0 ? Math.round(list.reduce((sum, item) => sum + item.level, 0) / total) : 0
  const coreCount = list.filter((n) => n.level >= 90).length
  const visibleIds = new Set(list.map((n) => n.id))
  const edgeCount = skillEdges.value.filter(
    (e) => visibleIds.has(e.from.id) && visibleIds.has(e.to.id),
  ).length
  return { total, avgLevel, coreCount, edgeCount }
})

const treeGroups = computed(() => {
  const cats =
    activeCategory.value === '全部'
      ? treeCategoryList
      : treeCategoryList.filter((c) => c === activeCategory.value)
  return cats
    .map((category) => {
      const nodes = filteredNodes.value
        .filter((n) => n.category === category)
        .sort((a, b) => b.level - a.level)
      return {
        category,
        color: categoryColors[category],
        nodes,
      }
    })
    .filter((group) => group.nodes.length > 0)
})

function getPrerequisites(node: SkillNode): SkillNode[] {
  const ids =
    node.prerequisites ??
    node.connections.filter((id) => (skillMap.value.get(id)?.level ?? 0) >= node.level)
  return ids.map((id) => skillMap.value.get(id)).filter((n): n is SkillNode => Boolean(n))
}

function getExtensions(node: SkillNode): SkillNode[] {
  const prereqSet = new Set(getPrerequisites(node).map((n) => n.id))
  const ids = node.extensions ?? node.connections.filter((id) => !prereqSet.has(id))
  return ids.map((id) => skillMap.value.get(id)).filter((n): n is SkillNode => Boolean(n))
}

const focusedPathway = computed(() => ({
  prerequisites: getPrerequisites(focusedSkill.value),
  extensions: getExtensions(focusedSkill.value),
}))

function isEdgeHighlighted(edge: SkillEdge) {
  const id = focusedSkill.value.id
  return edge.from.id === id || edge.to.id === id
}

function isEdgeDimmed(edge: SkillEdge) {
  if (hasActiveFilter.value) {
    const matchesFilter = isNodeMatchingFilter(edge.from) && isNodeMatchingFilter(edge.to)
    if (!matchesFilter) return true
  }
  return !isEdgeHighlighted(edge)
}

function syncSelectionToFiltered() {
  if (!isNodeMatchingFilter(focusedSkill.value)) {
    const firstMatch = filteredNodes.value[0]
    if (firstMatch) selectedSkillId.value = firstMatch.id
  }
}

function selectCategory(cat: SkillCategory) {
  activeCategory.value = cat
  syncSelectionToFiltered()
}

function selectOwner(owner: SkillOwnerFilter) {
  activeOwner.value = owner
  syncSelectionToFiltered()
}

function onSearchInput() {
  syncSelectionToFiltered()
}

function resetSkillFilters() {
  activeCategory.value = '全部'
  activeOwner.value = '全部成员'
  searchQuery.value = ''
}

function selectSkill(id: string) {
  selectedSkillId.value = id
  const target = skillMap.value.get(id)
  if (target && !isNodeMatchingFilter(target)) {
    if (!isNodeInCategory(target)) activeCategory.value = '全部'
    if (!isNodeMatchingOwner(target)) activeOwner.value = '全部成员'
    if (!isNodeMatchingSearch(target)) searchQuery.value = ''
  }
}
</script>

<template>
  <section class="card glass enter skill-card" style="--d: 0.3s">
    <div class="skill-head">
      <div class="skill-title-wrap">
        <h2 class="card-title">技能图谱</h2>
        <div class="skill-view-switch" role="tablist" aria-label="技能展示视图切换">
          <button
            type="button"
            role="tab"
            :aria-selected="viewMode === 'graph'"
            class="skill-filter-chip glass-chip"
            :class="{ 'is-active': viewMode === 'graph' }"
            @click="viewMode = 'graph'"
          >
            星图网络
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="viewMode === 'tree'"
            class="skill-filter-chip glass-chip"
            :class="{ 'is-active': viewMode === 'tree' }"
            @click="viewMode = 'tree'"
          >
            进阶树视图
          </button>
        </div>
      </div>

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

    <!-- 二期工具栏：成员筛选 + 搜索框 -->
    <div class="skill-toolbar">
      <div class="skill-filters" role="tablist" aria-label="技能归属成员筛选">
        <button
          v-for="owner in ownerFilters"
          :key="owner"
          type="button"
          role="tab"
          :aria-selected="activeOwner === owner"
          class="skill-filter-chip glass-chip"
          :class="{ 'is-active': activeOwner === owner }"
          @click="selectOwner(owner)"
        >
          {{ owner }}
        </button>
      </div>

      <div class="skill-search-wrap">
        <input
          v-model="searchQuery"
          type="search"
          class="skill-search-input glass-chip"
          placeholder="搜索技能、描述或应用项目…"
          aria-label="搜索技能、描述或应用项目"
          @input="onSearchInput"
        />
        <button
          v-if="hasActiveFilter"
          type="button"
          class="skill-filter-chip glass-chip"
          @click="resetSkillFilters"
        >
          重置
        </button>
      </div>
    </div>

    <!-- 二期统计概览栏 -->
    <div class="skill-stats-bar" aria-label="技能统计概览">
      <div class="skill-stat-item glass-chip">
        <span class="skill-stat-label">技能总数</span>
        <strong class="skill-stat-val">{{ filteredStats.total }} 项</strong>
      </div>
      <div class="skill-stat-item glass-chip">
        <span class="skill-stat-label">平均熟练度</span>
        <strong class="skill-stat-val">{{ filteredStats.avgLevel }}%</strong>
      </div>
      <div class="skill-stat-item glass-chip">
        <span class="skill-stat-label">核心主力 (≥90%)</span>
        <strong class="skill-stat-val">{{ filteredStats.coreCount }} 项</strong>
      </div>
      <div class="skill-stat-item glass-chip">
        <span class="skill-stat-label">关联连线</span>
        <strong class="skill-stat-val">{{ filteredStats.edgeCount }} 条</strong>
      </div>
    </div>

    <!-- 视图 1：星图网络 -->
    <div v-if="viewMode === 'graph'" class="skill-graph-wrap glass-chip">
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
              'is-dimmed':
                hasActiveFilter
                  ? !isNodeMatchingFilter(node) && focusedSkill.id !== node.id
                  : !connectedIds.has(node.id),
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

    <!-- 视图 2：进阶树 / 矩阵视图 -->
    <div v-else class="skill-tree-wrap" aria-label="技能进阶树矩阵">
      <template v-if="treeGroups.length > 0">
        <div
          v-for="group in treeGroups"
          :key="group.category"
          class="skill-tree-group glass-chip"
        >
          <div class="skill-tree-group-head">
            <span class="skill-tree-group-title">
              <span
                class="skill-cat-dot"
                :style="{ background: group.color }"
                aria-hidden="true"
              ></span>
              {{ group.category }}
            </span>
            <span class="skill-badge">{{ group.nodes.length }} 项技能</span>
          </div>

          <div class="skill-tree-grid">
            <article
              v-for="node in group.nodes"
              :key="node.id"
              class="skill-tree-item glass-chip"
              :class="{
                'is-selected': focusedSkill.id === node.id,
                'is-connected': connectedIds.has(node.id) && focusedSkill.id !== node.id,
              }"
              @click="selectSkill(node.id)"
            >
              <div class="skill-tree-item-top">
                <div class="skill-detail-title-row">
                  <button
                    type="button"
                    class="skill-tree-name-btn"
                    :aria-pressed="focusedSkill.id === node.id"
                    @click.stop="selectSkill(node.id)"
                  >
                    {{ node.name }}
                  </button>
                  <span class="skill-badge" :class="{ 'is-core': node.level >= 90 }">
                    {{ node.levelLabel }}
                  </span>
                </div>
                <div class="skill-detail-title-row">
                  <span class="skill-badge">{{ node.owner }}</span>
                  <span class="skill-level-text">{{ node.level }}%</span>
                </div>
              </div>

              <div class="skill-meter" aria-hidden="true">
                <div
                  class="skill-meter-fill"
                  :style="{
                    width: `${node.level}%`,
                    background: group.color,
                  }"
                ></div>
              </div>

              <p class="skill-tree-desc">{{ node.description }}</p>

              <div class="skill-tree-relations">
                <div v-if="getPrerequisites(node).length > 0" class="skill-tree-rel-row">
                  <span class="skill-meta-label">前置基石</span>
                  <div class="skill-meta-chips">
                    <button
                      v-for="pre in getPrerequisites(node)"
                      :key="pre.id"
                      type="button"
                      class="skill-mini-chip is-link"
                      @click.stop="selectSkill(pre.id)"
                    >
                      ↑ {{ pre.name }}
                    </button>
                  </div>
                </div>
                <div v-if="getExtensions(node).length > 0" class="skill-tree-rel-row">
                  <span class="skill-meta-label">进阶延伸</span>
                  <div class="skill-meta-chips">
                    <button
                      v-for="ext in getExtensions(node)"
                      :key="ext.id"
                      type="button"
                      class="skill-mini-chip is-link"
                      @click.stop="selectSkill(ext.id)"
                    >
                      → {{ ext.name }}
                    </button>
                  </div>
                </div>
              </div>
            </article>
          </div>
        </div>
      </template>

      <div v-else class="skill-empty glass-chip">
        <p class="skill-detail-desc">当前筛选条件下暂无匹配的技能节点</p>
        <button type="button" class="skill-filter-chip glass-chip" @click="resetSkillFilters">
          重置筛选条件
        </button>
      </div>
    </div>

    <!-- 底部技能详情与演进路径卡 -->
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

      <!-- 学习 / 演进路径 -->
      <div class="skill-pathway">
        <span class="skill-meta-label">学习 / 演进路径</span>
        <div class="skill-pathway-track">
          <template v-if="focusedPathway.prerequisites.length > 0">
            <button
              v-for="pre in focusedPathway.prerequisites"
              :key="`pre-${pre.id}`"
              type="button"
              class="skill-mini-chip is-link"
              @click="selectSkill(pre.id)"
            >
              前置：{{ pre.name }}
            </button>
            <span class="skill-path-arrow" aria-hidden="true">→</span>
          </template>
          <span class="skill-mini-chip is-current">当前：{{ focusedSkill.name }}</span>
          <template v-if="focusedPathway.extensions.length > 0">
            <span class="skill-path-arrow" aria-hidden="true">→</span>
            <button
              v-for="ext in focusedPathway.extensions"
              :key="`ext-${ext.id}`"
              type="button"
              class="skill-mini-chip is-link"
              @click="selectSkill(ext.id)"
            >
              延伸：{{ ext.name }}
            </button>
          </template>
        </div>
      </div>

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
.skill-head, .skill-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
.skill-title-wrap, .skill-view-switch, .skill-filters, .skill-search-wrap { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.skill-title-wrap { gap: 10px; }
.skill-search-wrap { flex: 1; min-width: 200px; justify-content: flex-end; }
.skill-search-input { flex: 1; max-width: 260px; min-width: 150px; padding: 5px 12px; border-radius: 999px; font-size: 12px; color: var(--text-strong); outline: none; }
.skill-search-input::placeholder { color: rgba(255, 255, 255, 0.45); }
.skill-search-input:focus-visible { border-color: rgba(165, 180, 252, 0.55); }
.skill-filter-chip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px; border-radius: 999px; font-size: 12px; color: rgba(255, 255, 255, 0.72); cursor: pointer; }
.skill-filter-chip:hover, .skill-filter-chip:focus-visible, .skill-filter-chip.is-active { color: var(--text-strong); border-color: rgba(165, 180, 252, 0.5); }
.skill-cat-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.skill-stats-bar { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.skill-stat-item { display: flex; flex-direction: column; gap: 2px; padding: 8px 12px; border-radius: 12px; }
.skill-stat-label { font-size: 11px; color: rgba(255, 255, 255, 0.58); }
.skill-stat-val { font-size: 14px; font-weight: 600; color: var(--text-strong); font-variant-numeric: tabular-nums; }
.skill-graph-wrap { border-radius: 16px; padding: 10px; overflow: hidden; }
.skill-svg { width: 100%; height: auto; display: block; user-select: none; }
.skill-edge { stroke: rgba(255, 255, 255, 0.16); stroke-width: 1.4; }
.skill-edge.is-highlighted { stroke: rgba(165, 180, 252, 0.78); stroke-width: 2.2; }
.skill-edge.is-dimmed, .skill-node.is-dimmed { opacity: 0.22; }
.skill-node { cursor: pointer; outline: none; }
.skill-node-core { stroke: rgba(255, 255, 255, 0.45); stroke-width: 1.5; }
.skill-node.is-selected .skill-node-core, .skill-node:hover .skill-node-core, .skill-node:focus-visible .skill-node-core { stroke: #fff; stroke-width: 2; }
.skill-node-halo { fill: none; stroke-width: 1.5; stroke-opacity: 0.5; }
.skill-node-label { fill: rgba(255, 255, 255, 0.78); font-size: 11px; font-weight: 500; pointer-events: none; }
.skill-node.is-selected .skill-node-label, .skill-node.is-connected .skill-node-label { fill: #fff; font-weight: 600; }
.skill-tree-wrap { display: grid; gap: 12px; }
.skill-tree-group { border-radius: 14px; padding: 12px 14px; display: grid; gap: 10px; }
.skill-tree-group-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.skill-tree-group-title { display: inline-flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 600; color: var(--text-strong); }
.skill-tree-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.skill-tree-item { border-radius: 12px; padding: 12px; display: grid; gap: 8px; align-content: start; cursor: pointer; transition: border-color 0.2s, box-shadow 0.2s; }
.skill-tree-item.is-selected { border-color: rgba(165, 180, 252, 0.6); box-shadow: 0 0 14px rgba(99, 102, 241, 0.22); }
.skill-tree-item.is-connected { border-color: rgba(255, 255, 255, 0.22); }
.skill-tree-item-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; }
.skill-tree-name-btn { background: none; border: none; padding: 0; font-size: 14px; font-weight: 600; color: var(--text-strong); cursor: pointer; }
.skill-tree-desc { font-size: 12px; line-height: 1.55; color: var(--text-normal); }
.skill-tree-relations { display: grid; gap: 6px; padding-top: 4px; border-top: 1px solid rgba(255, 255, 255, 0.07); }
.skill-tree-rel-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.skill-empty { border-radius: 14px; padding: 16px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
.skill-detail { border-radius: 14px; display: grid; align-content: start; padding: 14px; gap: 8px; }
.skill-detail-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.skill-detail-title-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.skill-detail-name { font-size: 16px; font-weight: 700; color: var(--text-strong); }
.skill-badge { border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(255, 255, 255, 0.05); font-size: 11px; color: var(--text-normal); padding: 2px 8px; }
.skill-badge.is-core { border-color: rgba(165, 180, 252, 0.42); color: var(--accent-soft); }
.skill-level-text { font-variant-numeric: tabular-nums; font-size: 12px; color: rgba(255, 255, 255, 0.72); }
.skill-meter { display: flex; align-items: center; gap: 8px; min-width: 120px; height: 5px; border-radius: 999px; background: rgba(255, 255, 255, 0.1); overflow: hidden; }
.skill-meter-fill { height: 100%; border-radius: 999px; transition: width 0.35s var(--ease-spring); }
.skill-detail-desc { font-size: 13px; line-height: 1.65; color: var(--text-normal); }
.skill-pathway { display: grid; gap: 6px; padding: 8px 10px; border-radius: 10px; background: rgba(255, 255, 255, 0.03); border: 1px solid rgba(255, 255, 255, 0.07); }
.skill-pathway-track { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.skill-path-arrow { font-size: 12px; color: rgba(255, 255, 255, 0.45); }
.skill-detail-meta { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.skill-meta-group { display: grid; gap: 6px; align-content: start; }
.skill-meta-label { font-size: 11.5px; color: rgba(255, 255, 255, 0.56); }
.skill-meta-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.skill-mini-chip { border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(255, 255, 255, 0.04); font-size: 12px; color: var(--text-normal); padding: 4px 10px; }
.skill-mini-chip.is-current { border-color: rgba(165, 180, 252, 0.5); color: #fff; font-weight: 600; }
.skill-mini-chip.is-link { cursor: pointer; color: var(--accent-soft); }
.skill-mini-chip.is-link:hover, .skill-mini-chip.is-link:focus-visible { border-color: rgba(165, 180, 252, 0.45); color: #fff; }
@media (max-width: 640px) {
  .skill-stats-bar { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .skill-tree-grid { grid-template-columns: 1fr; }
}
@media (max-width: 560px) {
  .card { padding: 20px 18px; }
  .skill-detail-meta { grid-template-columns: 1fr; }
  .skill-search-wrap, .skill-search-input { max-width: none; width: 100%; }
}
@media (prefers-reduced-motion: reduce) {
  .skill-filter-chip, .skill-edge, .skill-node, .skill-node-core, .skill-meter-fill, .skill-tree-item { transform: none; transition: none; }
}
</style>
