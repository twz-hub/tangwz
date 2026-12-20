<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import CopyActionFeedback from '@/components/CopyActionFeedback.vue'
import { useCopyActionFeedback } from '@/composables/useCopyActionFeedback'

import {
  buildSkillRadarMetrics,
  computeOwnerSkillSynergy,
  computeRadarPolygonPoints,
  DEFAULT_SKILL_NODES,
  DOMAIN_META,
  DOMAIN_ORDER,
  extractProjectStacks,
  filterSkillNodes,
  formatOwnerLabel,
  formatSkillMatrixMarkdown,
  type SkillDomain,
  type SkillNode,
  type SkillOwner,
} from '@/lib/aboutSkillGraph'

export type SkillViewMode = 'graph' | 'tree' | 'radar'

export interface SkillEdge {
  key: string
  from: SkillNode
  to: SkillNode
}

const skillNodes: SkillNode[] = DEFAULT_SKILL_NODES

const domainTabs: { key: SkillDomain | 'all'; label: string; color?: string }[] = [
  { key: 'all', label: '全部领域' },
  ...DOMAIN_ORDER.map((d) => ({
    key: d,
    label: DOMAIN_META[d].label,
    color: DOMAIN_META[d].color,
  })),
]

const ownerTabs: { key: SkillOwner | 'all'; label: string }[] = [
  { key: 'all', label: '全部成员' },
  { key: 'tangwz', label: 'Tangwz' },
  { key: 'lixq', label: 'Lixq' },
  { key: 'both', label: '共同主理' },
]

const viewMode = ref<SkillViewMode>('graph')
const activeDomain = ref<SkillDomain | 'all'>('all')
const activeOwner = ref<SkillOwner | 'all'>('all')
const activeProject = ref<string | null>(null)
const searchQuery = ref<string>('')
const selectedSkillId = ref<string>('vue')
const hoveredSkillId = ref<string | null>(null)
const skillSelectionAnnouncement = ref('')
const radarSeriesFilter = ref<'all' | 'tangwz' | 'lixq'>('all')
const {
  state: copyState,
  message: copyMessage,
  manualText: copyText,
  copyText: copySkillText,
  reset: resetSkillCopy,
} = useCopyActionFeedback()
watch([activeDomain, activeOwner, activeProject, searchQuery], () => resetSkillCopy(), { flush: 'sync' })

const skillMap = computed(() => new Map(skillNodes.map((n) => [n.id, n])))

const projectStacks = computed(() => extractProjectStacks(skillNodes))

const activeProjectSummary = computed(
  () => projectStacks.value.find((p) => p.projectName === activeProject.value) ?? null,
)

const filteredNodes = computed(() =>
  filterSkillNodes(skillNodes, {
    domain: activeDomain.value,
    owner: activeOwner.value,
    project: activeProject.value,
    query: searchQuery.value,
  }),
)

const filteredIdSet = computed(() => new Set(filteredNodes.value.map((n) => n.id)))

function isNodeMatchingFilter(node: SkillNode): boolean {
  return filteredIdSet.value.has(node.id)
}

const hasActiveFilter = computed(
  () =>
    activeDomain.value !== 'all'
    || activeOwner.value !== 'all'
    || activeProject.value !== null
    || searchQuery.value.trim().length > 0,
)

const focusedSkillId = computed(() => hoveredSkillId.value ?? selectedSkillId.value)

const focusedSkill = computed(
  () => skillNodes.find((n) => n.id === focusedSkillId.value) ?? skillNodes[0]!,
)

const connectedIds = computed(() => {
  const id = focusedSkill.value.id
  return new Set([id, ...focusedSkill.value.relatedIds])
})

const skillEdges = computed<SkillEdge[]>(() => {
  const seen = new Set<string>()
  const edges: SkillEdge[] = []
  for (const node of skillNodes) {
    for (const targetId of node.relatedIds) {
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
  const visibleIds = filteredIdSet.value
  const edgeCount = skillEdges.value.filter(
    (e) => visibleIds.has(e.from.id) && visibleIds.has(e.to.id),
  ).length
  return { total, avgLevel, coreCount, edgeCount }
})

const treeGroups = computed(() => {
  const domains =
    activeDomain.value === 'all'
      ? DOMAIN_ORDER
      : DOMAIN_ORDER.filter((d) => d === activeDomain.value)
  return domains
    .map((domain) => {
      const meta = DOMAIN_META[domain]
      const nodes = filteredNodes.value
        .filter((n) => n.domain === domain)
        .sort((a, b) => b.level - a.level)
      return {
        domain,
        label: meta.label,
        desc: meta.desc,
        color: meta.color,
        nodes,
      }
    })
    .filter((group) => group.nodes.length > 0)
})

const radarAxes = computed(() => buildSkillRadarMetrics(skillNodes))
const synergyReport = computed(() => computeOwnerSkillSynergy(skillNodes))

const radarCenter = { cx: 140, cy: 120, radius: 82 }

const radarOverallPolygon = computed(() =>
  computeRadarPolygonPoints(
    radarAxes.value.map((a) => a.avgLevel),
    radarCenter.radius,
    radarCenter.cx,
    radarCenter.cy,
  ),
)

const radarTangwzPolygon = computed(() =>
  computeRadarPolygonPoints(
    radarAxes.value.map((a) => a.tangwzAvg),
    radarCenter.radius,
    radarCenter.cx,
    radarCenter.cy,
  ),
)

const radarLixqPolygon = computed(() =>
  computeRadarPolygonPoints(
    radarAxes.value.map((a) => a.lixqAvg),
    radarCenter.radius,
    radarCenter.cx,
    radarCenter.cy,
  ),
)

function getRadarAxisEndpoint(idx: number, scale = 1): { x: number; y: number } {
  const total = radarAxes.value.length || 4
  const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / total
  return {
    x: Number((radarCenter.cx + radarCenter.radius * scale * Math.cos(angle)).toFixed(1)),
    y: Number((radarCenter.cy + radarCenter.radius * scale * Math.sin(angle)).toFixed(1)),
  }
}

function getPrerequisites(node: SkillNode): SkillNode[] {
  const ids =
    node.prerequisites
    ?? node.relatedIds.filter((id) => (skillMap.value.get(id)?.level ?? 0) >= node.level)
  return ids.map((id) => skillMap.value.get(id)).filter((n): n is SkillNode => Boolean(n))
}

function getExtensions(node: SkillNode): SkillNode[] {
  const prereqSet = new Set(getPrerequisites(node).map((n) => n.id))
  const ids = node.extensions ?? node.relatedIds.filter((id) => !prereqSet.has(id))
  return ids.map((id) => skillMap.value.get(id)).filter((n): n is SkillNode => Boolean(n))
}

const focusedPathway = computed(() => ({
  prerequisites: getPrerequisites(focusedSkill.value),
  extensions: getExtensions(focusedSkill.value),
}))

function isEdgeHighlighted(edge: SkillEdge): boolean {
  const id = focusedSkill.value.id
  return edge.from.id === id || edge.to.id === id
}

function isEdgeDimmed(edge: SkillEdge): boolean {
  if (hasActiveFilter.value) {
    const matchesFilter = isNodeMatchingFilter(edge.from) && isNodeMatchingFilter(edge.to)
    if (!matchesFilter) return true
  }
  return !isEdgeHighlighted(edge)
}

function syncSelectionToFiltered(): void {
  if (!isNodeMatchingFilter(focusedSkill.value)) {
    const firstMatch = filteredNodes.value[0]
    if (firstMatch) selectedSkillId.value = firstMatch.id
  }
}

function selectDomain(domain: SkillDomain | 'all'): void {
  activeDomain.value = domain
  syncSelectionToFiltered()
}

function selectOwner(owner: SkillOwner | 'all'): void {
  activeOwner.value = owner
  syncSelectionToFiltered()
}

function selectProject(projectName: string | null): void {
  activeProject.value = activeProject.value === projectName ? null : projectName
  syncSelectionToFiltered()
}

function onSearchInput(): void {
  syncSelectionToFiltered()
}

function resetSkillFilters(): void {
  activeDomain.value = 'all'
  activeOwner.value = 'all'
  activeProject.value = null
  searchQuery.value = ''
}

function selectSkill(id: string): void {
  selectedSkillId.value = id
  const target = skillMap.value.get(id)
  if (target) skillSelectionAnnouncement.value = `已选择技能：${target.name}。`
  if (target && !isNodeMatchingFilter(target)) {
    resetSkillFilters()
  }
}

async function copySkillMatrix(): Promise<void> {
  const nodes = filteredNodes.value
  await copySkillText(nodes.length ? formatSkillMatrixMarkdown(nodes) : '', {
    success: '技能矩阵已复制。',
    manual: '浏览器未允许自动复制；下方保留了当前筛选的技能矩阵，请手动复制。',
    empty: '当前筛选没有可复制的技能矩阵。',
  })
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
            拓扑连线
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="viewMode === 'tree'"
            class="skill-filter-chip glass-chip"
            :class="{ 'is-active': viewMode === 'tree' }"
            @click="viewMode = 'tree'"
          >
            领域矩阵
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="viewMode === 'radar'"
            class="skill-filter-chip glass-chip"
            :class="{ 'is-active': viewMode === 'radar' }"
            @click="viewMode = 'radar'"
          >
            双人能力雷达
          </button>
        </div>
      </div>

      <div class="skill-filters" role="tablist" aria-label="技能领域筛选">
        <button
          v-for="tab in domainTabs"
          :key="tab.key"
          type="button"
          role="tab"
          :aria-selected="activeDomain === tab.key"
          class="skill-filter-chip glass-chip"
          :class="{ 'is-active': activeDomain === tab.key }"
          @click="selectDomain(tab.key)"
        >
          <span
            v-if="tab.color"
            class="skill-cat-dot"
            :style="{ background: tab.color }"
            aria-hidden="true"
          ></span>
          {{ tab.label }}
        </button>
      </div>
    </div>

    <!-- 三期工具栏：成员筛选 + 搜索框 + 一键导出矩阵 -->
    <div class="skill-toolbar">
      <div class="skill-filters" role="tablist" aria-label="技能归属成员筛选">
        <button
          v-for="owner in ownerTabs"
          :key="owner.key"
          type="button"
          role="tab"
          :aria-selected="activeOwner === owner.key"
          class="skill-filter-chip glass-chip"
          :class="{ 'is-active': activeOwner === owner.key }"
          @click="selectOwner(owner.key)"
        >
          {{ owner.label }}
        </button>
      </div>

      <div class="skill-search-wrap">
        <input
          v-model="searchQuery"
          type="search"
          class="skill-search-input glass-chip"
          placeholder="搜索技能、亮点或应用项目…"
          aria-label="搜索技能、亮点或应用项目"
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
        <button
          type="button"
          class="skill-filter-chip glass-chip"
          aria-label="复制 Markdown 技能矩阵"
          @click="copySkillMatrix"
        >
          {{ copyState === 'copied' ? '已复制矩阵 ✓' : '复制技能矩阵' }}
        </button>
      </div>
      <CopyActionFeedback
        :state="copyState"
        :message="copyMessage"
        :text="copyText"
        @dismiss="resetSkillCopy"
      />
    </div>

    <!-- 三期：项目技术栈反向透视栏 -->
    <div class="skill-project-bar" aria-label="项目技术栈透视">
      <div class="skill-filters" role="tablist" aria-label="按站点模块透视技术栈">
        <span class="skill-meta-label">项目透视：</span>
        <button
          type="button"
          role="tab"
          :aria-selected="activeProject === null"
          class="skill-filter-chip glass-chip"
          :class="{ 'is-active': activeProject === null }"
          @click="selectProject(null)"
        >
          全部项目 ({{ projectStacks.length }})
        </button>
        <button
          v-for="proj in projectStacks"
          :key="proj.projectName"
          type="button"
          role="tab"
          :aria-selected="activeProject === proj.projectName"
          class="skill-filter-chip glass-chip"
          :class="{ 'is-active': activeProject === proj.projectName }"
          @click="selectProject(proj.projectName)"
        >
          {{ proj.projectName }}
          <span class="skill-proj-count">{{ proj.skillCount }}</span>
        </button>
      </div>

      <div v-if="activeProjectSummary" class="skill-project-banner glass-chip" role="status">
        <div class="skill-detail-title-row">
          <strong class="skill-tree-group-title">{{ activeProjectSummary.projectName }} 技术栈透视</strong>
          <span class="skill-badge is-core">
            涵盖 {{ activeProjectSummary.skillCount }} 项核心技能 · 平均熟练度 {{ activeProjectSummary.avgMastery }}% · 跨越 {{ activeProjectSummary.domains.length }} 大领域
          </span>
        </div>
        <button type="button" class="skill-filter-chip glass-chip" @click="selectProject(null)">
          退出项目透视
        </button>
      </div>
    </div>

    <!-- 统计概览栏 -->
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
        <span class="skill-stat-label">双人互补指数</span>
        <strong class="skill-stat-val">{{ synergyReport.complementarityScore }}%</strong>
      </div>
      <div class="skill-stat-item glass-chip">
        <span class="skill-stat-label">关联连线</span>
        <strong class="skill-stat-val">{{ filteredStats.edgeCount }} 条</strong>
      </div>
    </div>

    <!-- 视图 1：星图拓扑网络 -->
    <div v-if="viewMode === 'graph'" class="skill-graph-wrap glass-chip">
      <svg
        class="skill-svg"
        viewBox="0 0 640 285"
        role="group"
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
            :aria-label="`${node.name}，${DOMAIN_META[node.domain].label}，${node.expYears}`"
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
              :stroke="DOMAIN_META[node.domain].color"
            />
            <circle
              :r="focusedSkill.id === node.id ? 15 : connectedIds.has(node.id) ? 12 : 10"
              class="skill-node-core"
              :fill="DOMAIN_META[node.domain].color"
            />
            <text y="28" text-anchor="middle" class="skill-node-label">
              {{ node.name }}
            </text>
          </g>
        </g>
      </svg>
    </div>

    <!-- 视图 2：领域进阶矩阵视图 -->
    <div v-else-if="viewMode === 'tree'" class="skill-tree-wrap" aria-label="技能领域矩阵">
      <template v-if="treeGroups.length > 0">
        <div
          v-for="group in treeGroups"
          :key="group.domain"
          class="skill-tree-group glass-chip"
        >
          <div class="skill-tree-group-head">
            <span class="skill-tree-group-title">
              <span
                class="skill-cat-dot"
                :style="{ background: group.color }"
                aria-hidden="true"
              ></span>
              {{ group.label }}
              <span class="skill-meta-label">· {{ group.desc }}</span>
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
                    {{ node.expYears }}
                  </span>
                </div>
                <div class="skill-detail-title-row">
                  <span class="skill-badge">{{ formatOwnerLabel(node.owner) }}</span>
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

              <p class="skill-tree-desc">{{ node.summary }}</p>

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

    <!-- 视图 3 (三期)：双人能力雷达与互补度分析 -->
    <div v-else class="skill-radar-wrap" aria-label="双人能力雷达与互补度分析">
      <div class="skill-radar-grid">
        <div class="skill-radar-chart-card glass-chip">
          <div class="skill-tree-group-head">
            <span class="skill-tree-group-title">四维领域能力雷达</span>
            <div class="skill-filters" role="group" aria-label="雷达图层切换">
              <button
                type="button"
                class="skill-filter-chip glass-chip"
                :class="{ 'is-active': radarSeriesFilter === 'all' }"
                @click="radarSeriesFilter = 'all'"
              >
                全站对比
              </button>
              <button
                type="button"
                class="skill-filter-chip glass-chip"
                :class="{ 'is-active': radarSeriesFilter === 'tangwz' }"
                @click="radarSeriesFilter = 'tangwz'"
              >
                Tangwz
              </button>
              <button
                type="button"
                class="skill-filter-chip glass-chip"
                :class="{ 'is-active': radarSeriesFilter === 'lixq' }"
                @click="radarSeriesFilter = 'lixq'"
              >
                Lixq
              </button>
            </div>
          </div>

          <svg
            class="skill-radar-svg"
            viewBox="0 0 280 240"
            role="img"
            aria-label="前端架构、后端与数据、工程与安全、三维与视觉四维能力雷达图"
          >
            <!-- 同心刻度网 -->
            <g class="radar-grid-rings">
              <polygon
                v-for="scale in [0.35, 0.68, 1]"
                :key="scale"
                :points="
                  computeRadarPolygonPoints(
                    [100 * scale, 100 * scale, 100 * scale, 100 * scale],
                    radarCenter.radius,
                    radarCenter.cx,
                    radarCenter.cy,
                  )
                "
                class="radar-ring"
              />
              <line
                v-for="(axis, idx) in radarAxes"
                :key="axis.domain"
                :x1="radarCenter.cx"
                :y1="radarCenter.cy"
                :x2="getRadarAxisEndpoint(idx, 1).x"
                :y2="getRadarAxisEndpoint(idx, 1).y"
                class="radar-axis-line"
              />
            </g>

            <!-- 全站综合多边形 -->
            <polygon
              :points="radarOverallPolygon"
              class="radar-poly radar-poly-overall"
            />
            <!-- Tangwz 能力多边形 -->
            <polygon
              v-if="radarSeriesFilter === 'all' || radarSeriesFilter === 'tangwz'"
              :points="radarTangwzPolygon"
              class="radar-poly radar-poly-tangwz"
            />
            <!-- Lixq 能力多边形 -->
            <polygon
              v-if="radarSeriesFilter === 'all' || radarSeriesFilter === 'lixq'"
              :points="radarLixqPolygon"
              class="radar-poly radar-poly-lixq"
            />

            <!-- 轴标签 -->
            <g
              v-for="(axis, idx) in radarAxes"
              :key="`label-${axis.domain}`"
              class="radar-axis-label-group"
            >
              <text
                :x="getRadarAxisEndpoint(idx, 1.24).x"
                :y="getRadarAxisEndpoint(idx, 1.24).y"
                text-anchor="middle"
                dominant-baseline="middle"
                class="skill-node-label"
              >
                {{ axis.label }} ({{ axis.avgLevel }}%)
              </text>
            </g>
          </svg>

          <div class="skill-radar-legend">
            <span class="skill-badge"><span class="skill-cat-dot" style="background: #a5b4fc"></span> 全站综合</span>
            <span class="skill-badge"><span class="skill-cat-dot" style="background: #38bdf8"></span> Tangwz 侧重工程与全栈</span>
            <span class="skill-badge"><span class="skill-cat-dot" style="background: #f472b6"></span> Lixq 侧重体验与视觉打磨</span>
          </div>
        </div>

        <div class="skill-synergy-panel glass-chip">
          <div class="skill-tree-group-head">
            <span class="skill-tree-group-title">双人分工与协作互补报告</span>
            <span class="skill-badge is-core">互补指数 {{ synergyReport.complementarityScore }}%</span>
          </div>

          <div class="skill-synergy-cards">
            <div class="skill-stat-item glass-chip">
              <span class="skill-stat-label">Tangwz 主导架构</span>
              <strong class="skill-stat-val">{{ synergyReport.tangwzCount }} 项核心栈</strong>
            </div>
            <div class="skill-stat-item glass-chip">
              <span class="skill-stat-label">Lixq 视觉体验打磨</span>
              <strong class="skill-stat-val">{{ synergyReport.lixqCount }} 项体验栈</strong>
            </div>
            <div class="skill-stat-item glass-chip">
              <span class="skill-stat-label">双人共同主理</span>
              <strong class="skill-stat-val">{{ synergyReport.sharedCount }} 项 ({{ synergyReport.topSharedSkills.join(' / ') }})</strong>
            </div>
            <div class="skill-stat-item glass-chip">
              <span class="skill-stat-label">全站覆盖模块数</span>
              <strong class="skill-stat-val">{{ synergyReport.totalProjects }} 个线上模块 · {{ synergyReport.domainCoveragePct }}% 领域覆盖</strong>
            </div>
          </div>

          <div class="skill-domain-bars">
            <div
              v-for="axis in radarAxes"
              :key="axis.domain"
              class="skill-domain-bar-row"
            >
              <div class="skill-tree-item-top">
                <span class="skill-detail-title-row">
                  <span class="skill-cat-dot" :style="{ background: axis.color }"></span>
                  <strong class="skill-tree-name-btn" @click="selectDomain(axis.domain)">{{ axis.label }}</strong>
                </span>
                <span class="skill-level-text">
                  代表：{{ axis.maxNodeName }} · 综合 {{ axis.avgLevel }}%
                </span>
              </div>
              <div class="skill-meter" aria-hidden="true">
                <div
                  class="skill-meter-fill"
                  :style="{ width: `${axis.avgLevel}%`, background: axis.color }"
                ></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 底部技能详情、实战亮点与演进路径卡 -->
    <div class="skill-detail glass-chip">
      <p class="sr-only" role="status" aria-live="polite" aria-atomic="true">{{ skillSelectionAnnouncement }}</p>
      <div class="skill-detail-top">
        <div class="skill-detail-title-row">
          <span
            class="skill-cat-dot"
            :style="{ background: DOMAIN_META[focusedSkill.domain].color }"
            aria-hidden="true"
          ></span>
          <h3 class="skill-detail-name">{{ focusedSkill.name }}</h3>
          <span class="skill-badge">{{ DOMAIN_META[focusedSkill.domain].label }}</span>
          <span class="skill-badge">{{ formatOwnerLabel(focusedSkill.owner) }}</span>
        </div>
        <span class="skill-level-text">{{ focusedSkill.expYears }} · {{ focusedSkill.level }}%</span>
      </div>

      <div class="skill-meter" aria-hidden="true">
        <div
          class="skill-meter-fill"
          :style="{
            width: `${focusedSkill.level}%`,
            background: DOMAIN_META[focusedSkill.domain].color,
          }"
        ></div>
      </div>

      <p class="skill-detail-desc">{{ focusedSkill.summary }}</p>

      <!-- 三期：核心实战亮点列表 -->
      <div v-if="focusedSkill.highlights.length > 0" class="skill-meta-group">
        <span class="skill-meta-label">站内实战亮点</span>
        <div class="skill-meta-chips">
          <span
            v-for="hl in focusedSkill.highlights"
            :key="hl"
            class="skill-mini-chip"
          >
            ✦ {{ hl }}
          </span>
        </div>
      </div>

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
          <span class="skill-meta-label">应用项目（点击透视该项目全栈）</span>
          <div class="skill-meta-chips">
            <button
              v-for="proj in focusedSkill.projects"
              :key="proj"
              type="button"
              class="skill-mini-chip is-link"
              :class="{ 'is-current': activeProject === proj }"
              @click="selectProject(proj)"
            >
              {{ proj }}
            </button>
          </div>
        </div>
        <div class="skill-meta-group">
          <span class="skill-meta-label">关联技能</span>
          <div class="skill-meta-chips">
            <button
              v-for="connId in focusedSkill.relatedIds"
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
.skill-title-wrap, .skill-view-switch, .skill-filters, .skill-search-wrap, .skill-radar-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.skill-title-wrap { gap: 10px; }
.skill-search-wrap { flex: 1; min-width: 200px; justify-content: flex-end; }
.skill-search-input { flex: 1; max-width: 240px; min-width: 140px; padding: 5px 12px; border-radius: 999px; font-size: 12px; color: var(--text-strong); outline: none; }
.skill-search-input::placeholder { color: rgba(255, 255, 255, 0.45); }
.skill-search-input:focus-visible { border-color: rgba(165, 180, 252, 0.55); }
.skill-filter-chip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px; border-radius: 999px; font-size: 12px; color: rgba(255, 255, 255, 0.72); cursor: pointer; }
.skill-filter-chip:hover, .skill-filter-chip:focus-visible, .skill-filter-chip.is-active { color: var(--text-strong); border-color: rgba(165, 180, 252, 0.5); }
.skill-cat-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; display: inline-block; }
.skill-project-bar { display: grid; gap: 8px; }
.skill-proj-count { font-size: 10.5px; opacity: 0.7; }
.skill-project-banner { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 14px; border-radius: 12px; border-color: rgba(165, 180, 252, 0.4); }
.skill-stats-bar { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.skill-stat-item { display: flex; flex-direction: column; gap: 2px; padding: 8px 12px; border-radius: 12px; }
.skill-stat-label { font-size: 11px; color: rgba(255, 255, 255, 0.58); }
.skill-stat-val { font-size: 14px; font-weight: 600; color: var(--text-strong); font-variant-numeric: tabular-nums; }
.skill-graph-wrap { border-radius: 16px; padding: 10px; overflow: hidden; }
.skill-svg, .skill-radar-svg { width: 100%; height: auto; display: block; user-select: none; }
.skill-edge { stroke: rgba(255, 255, 255, 0.16); stroke-width: 1.4; }
.skill-edge.is-highlighted { stroke: rgba(165, 180, 252, 0.78); stroke-width: 2.2; }
.skill-edge.is-dimmed, .skill-node.is-dimmed { opacity: 0.22; }
.skill-node { cursor: pointer; outline: none; }
.skill-node-core { stroke: rgba(255, 255, 255, 0.45); stroke-width: 1.5; }
.skill-node.is-selected .skill-node-core, .skill-node:hover .skill-node-core, .skill-node:focus-visible .skill-node-core { stroke: #fff; stroke-width: 2; }
.skill-node-halo { fill: none; stroke-width: 1.5; stroke-opacity: 0.5; }
.skill-node-label { fill: rgba(255, 255, 255, 0.78); font-size: 11px; font-weight: 500; pointer-events: none; }
.skill-node.is-selected .skill-node-label, .skill-node.is-connected .skill-node-label { fill: #fff; font-weight: 600; }
.skill-tree-wrap, .skill-radar-wrap { display: grid; gap: 12px; }
.skill-radar-grid { display: grid; grid-template-columns: minmax(250px, 1fr) minmax(260px, 1.15fr); gap: 12px; }
.skill-radar-chart-card, .skill-synergy-panel, .skill-tree-group { border-radius: 14px; padding: 12px 14px; display: grid; gap: 10px; align-content: start; }
.radar-ring { fill: none; stroke: rgba(255, 255, 255, 0.12); stroke-dasharray: 2 2; }
.radar-axis-line { stroke: rgba(255, 255, 255, 0.16); stroke-width: 1; }
.radar-poly { fill-opacity: 0.22; stroke-width: 1.8; transition: all 0.25s ease; }
.radar-poly-overall { fill: #818cf8; stroke: #a5b4fc; }
.radar-poly-tangwz { fill: #38bdf8; stroke: #38bdf8; fill-opacity: 0.16; }
.radar-poly-lixq { fill: #f472b6; stroke: #f472b6; fill-opacity: 0.16; }
.skill-synergy-cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.skill-domain-bars { display: grid; gap: 8px; }
.skill-domain-bar-row { display: grid; gap: 4px; }
.skill-tree-group-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.skill-tree-group-title { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 7px; font-size: 13px; font-weight: 600; color: var(--text-strong); }
.skill-tree-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.skill-tree-item { border-radius: 12px; padding: 12px; display: grid; gap: 8px; align-content: start; cursor: pointer; transition: border-color 0.2s, box-shadow 0.2s; }
.skill-tree-item.is-selected { border-color: rgba(165, 180, 252, 0.6); box-shadow: 0 0 14px rgba(99, 102, 241, 0.22); }
.skill-tree-item.is-connected { border-color: rgba(255, 255, 255, 0.22); }
.skill-tree-item-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; }
.skill-tree-name-btn { background: none; border: none; padding: 0; font-size: 13.5px; font-weight: 600; color: var(--text-strong); cursor: pointer; }
.skill-tree-desc { font-size: 12px; line-height: 1.55; color: var(--text-normal); }
.skill-tree-relations { display: grid; gap: 6px; padding-top: 4px; border-top: 1px solid rgba(255, 255, 255, 0.07); }
.skill-tree-rel-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.skill-empty { border-radius: 14px; padding: 16px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
.skill-detail { border-radius: 14px; display: grid; align-content: start; padding: 14px; gap: 8px; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.skill-detail-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.skill-detail-title-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.skill-detail-name { font-size: 16px; font-weight: 700; color: var(--text-strong); }
.skill-badge { border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(255, 255, 255, 0.05); font-size: 11px; color: var(--text-normal); padding: 2px 8px; display: inline-flex; align-items: center; gap: 5px; }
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
@media (max-width: 680px) {
  .skill-stats-bar, .skill-synergy-cards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .skill-tree-grid, .skill-radar-grid { grid-template-columns: 1fr; }
}
@media (max-width: 560px) {
  .card { padding: 20px 18px; }
  .skill-detail-meta { grid-template-columns: 1fr; }
  .skill-search-wrap, .skill-search-input { max-width: none; width: 100%; }
}
@media (prefers-reduced-motion: reduce) {
  .skill-filter-chip, .skill-edge, .skill-node, .skill-node-core, .skill-meter-fill, .skill-tree-item, .radar-poly { transform: none; transition: none; }
}
</style>
