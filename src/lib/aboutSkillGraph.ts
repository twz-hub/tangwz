export type SkillDomain = 'frontend' | 'backend' | 'devops' | 'design'
export type SkillOwner = 'tangwz' | 'lixq' | 'both'

export interface SkillNode {
  id: string
  name: string
  domain: SkillDomain
  level: number
  expYears: string
  owner: SkillOwner
  x: number
  y: number
  summary: string
  highlights: string[]
  projects: string[]
  relatedIds: string[]
  prerequisites?: string[]
  extensions?: string[]
}

export interface DomainRadarAxis {
  domain: SkillDomain
  label: string
  color: string
  avgLevel: number
  tangwzAvg: number
  lixqAvg: number
  count: number
  maxNodeName: string
}

export interface OwnerSynergyReport {
  tangwzCount: number
  lixqCount: number
  sharedCount: number
  totalProjects: number
  complementarityScore: number
  domainCoveragePct: number
  topSharedSkills: string[]
}

export interface ProjectStackSummary {
  projectName: string
  skillCount: number
  avgMastery: number
  domains: SkillDomain[]
  skillIds: string[]
  owners: SkillOwner[]
}

export const DOMAIN_META: Record<SkillDomain, { label: string; color: string; desc: string }> = {
  frontend: {
    label: '前端架构',
    color: '#818cf8',
    desc: 'SPA 响应式架构、强类型路由与零依赖交互组件',
  },
  backend: {
    label: '后端与数据',
    color: '#34d399',
    desc: 'Cloudflare Workers 边缘网关、D1 存储与双人口令隔离',
  },
  devops: {
    label: '工程与安全',
    color: '#fbbf24',
    desc: '路由闭包性能预算、资源完整性与多视口自动化回归',
  },
  design: {
    label: '三维与视觉',
    color: '#f472b6',
    desc: '液态玻璃拟态体系、Three.js 小窝场景与回忆册排版',
  },
}

export const DOMAIN_ORDER: SkillDomain[] = ['frontend', 'backend', 'devops', 'design']

export const DEFAULT_SKILL_NODES: SkillNode[] = [
  {
    id: 'vue',
    name: 'Vue 3',
    domain: 'frontend',
    level: 95,
    expYears: '核心主力 · 4y+',
    owner: 'tangwz',
    x: 195,
    y: 120,
    summary: '全站 SPA 骨架与组合式 API 架构，驱动双人主页、博客仪表盘与情侣空间。',
    highlights: ['Composition API 状态复用', '异步组件按需分包', '路由级过渡与焦距管理'],
    projects: ['双人主页', 'Blog 仪表盘', '情侣空间 (/love)', '年度回忆册'],
    relatedIds: ['ts', 'vite', 'css', 'three'],
    prerequisites: ['ts', 'css'],
    extensions: ['three', 'vite'],
  },
  {
    id: 'ts',
    name: 'TypeScript',
    domain: 'frontend',
    level: 92,
    expYears: '核心主力 · 4y+',
    owner: 'tangwz',
    x: 320,
    y: 85,
    summary: '前后端统一强类型约束，保障 API 契约、路由配置与复杂状态流转可靠。',
    highlights: ['前后端共享接口类型契约', '零 any 严格编译检查', '纯函数领域模型建模'],
    projects: ['全站液态玻璃 UI', 'Worker API 网关', 'Blog 仪表盘', '一起出发 (/trips)'],
    relatedIds: ['vue', 'workers', 'vite', 'playwright'],
    prerequisites: [],
    extensions: ['vue', 'workers', 'vite', 'playwright'],
  },
  {
    id: 'css',
    name: '液态玻璃 CSS',
    domain: 'design',
    level: 90,
    expYears: '深度定制 · 3y+',
    owner: 'both',
    x: 115,
    y: 225,
    summary: '手写透明玻璃拟态、动态光斑与 spring 动效体系，兼顾可读性与零组件库轻量。',
    highlights: ['100% 透明描边液态玻璃基类', '双层昼夜视频无缝交叉淡入', '指针径向高光与视差揭示'],
    projects: ['全站液态玻璃 UI', '双人主页', '情侣空间 (/love)', '年度回忆册'],
    relatedIds: ['vue', 'three', 'ui'],
    prerequisites: ['ui'],
    extensions: ['vue', 'three'],
  },
  {
    id: 'three',
    name: 'Three.js',
    domain: 'design',
    level: 82,
    expYears: '创意交互 · 2y+',
    owner: 'both',
    x: 245,
    y: 245,
    summary: '构建「我们的小窝」3D 小猫庭院，实现室内外穿梭、互动动作与材质光影。',
    highlights: ['三维庭院与室内昼夜光影', '小猫毛发几何优化与低内存分配', '无障碍减动态同步跳转兼容'],
    projects: ['我们的小窝 (/nest)'],
    relatedIds: ['vue', 'css', 'ui'],
    prerequisites: ['vue', 'css', 'ui'],
    extensions: [],
  },
  {
    id: 'ui',
    name: '交互与排版',
    domain: 'design',
    level: 88,
    expYears: '体验打磨 · 3y+',
    owner: 'lixq',
    x: 135,
    y: 72,
    summary: '打磨情侣空间、旅行手记与离线回忆册的视觉节奏、配色温度与细节反馈。',
    highlights: ['回忆册分页自适应测量排版', '情侣空间双人卡片视觉层次', '320px 窄屏与移动端触控适配'],
    projects: ['情侣空间 (/love)', '年度回忆册', '一起出发 (/trips)', '我们的小窝 (/nest)'],
    relatedIds: ['css', 'three', 'vue'],
    prerequisites: [],
    extensions: ['css', 'three', 'vue'],
  },
  {
    id: 'workers',
    name: 'Cloudflare Workers',
    domain: 'backend',
    level: 88,
    expYears: '边缘服务 · 3y+',
    owner: 'tangwz',
    x: 455,
    y: 115,
    summary: '零运行时依赖的纯 fetch 边缘接口，承担设备心跳、文章存取与口令鉴权。',
    highlights: ['零外部依赖纯原生 Web API', '边缘缓存与 Sitemap 代理重试', 'CORS 预检与多端心跳聚合'],
    projects: ['Worker API 网关', 'Blog 仪表盘', '双人主页'],
    relatedIds: ['ts', 'd1', 'security'],
    prerequisites: ['ts'],
    extensions: ['d1', 'security'],
  },
  {
    id: 'd1',
    name: 'Cloudflare D1',
    domain: 'backend',
    level: 85,
    expYears: '数据持久化 · 2y+',
    owner: 'tangwz',
    x: 535,
    y: 215,
    summary: 'SQLite 边缘数据库，存储文章、动态、愿望清单、行程与本地压缩图片。',
    highlights: ['行程与待办批量关联查询', 'Canvas 压缩图片内联存储', '可演进 SQL 迁移与备份校验'],
    projects: ['Worker API 网关', '情侣空间 (/love)', '一起出发 (/trips)', 'Blog 仪表盘'],
    relatedIds: ['workers', 'security'],
    prerequisites: ['workers'],
    extensions: ['security'],
  },
  {
    id: 'security',
    name: '安全与鉴权',
    domain: 'backend',
    level: 84,
    expYears: '隐私防护 · 3y+',
    owner: 'tangwz',
    x: 395,
    y: 230,
    summary: 'SHA-256 timingSafeEqual 口令校验、字段级权限隔离与 D1 分钟级限频。',
    highlights: ['SHA-256 恒定时间口令比对', '双人槽位字段级写入隔离', 'D1 原子计数分钟桶防爆破'],
    projects: ['Worker API 网关', '情侣空间 (/love)'],
    relatedIds: ['workers', 'd1', 'playwright'],
    prerequisites: ['workers', 'd1'],
    extensions: ['playwright'],
  },
  {
    id: 'vite',
    name: 'Vite & 性能预算',
    domain: 'devops',
    level: 86,
    expYears: '构建优化 · 3y+',
    owner: 'tangwz',
    x: 335,
    y: 165,
    summary: '路由懒加载、悬停预取与 12 路由 gzip 闭包预算控制，保持首屏轻快。',
    highlights: ['12 路由 JS/CSS gzip 闭包守卫', '悬停预取与重型包异步拆分', '构建产物零源码映射泄露检查'],
    projects: ['全站液态玻璃 UI', '我们的小窝 (/nest)', 'Blog 仪表盘'],
    relatedIds: ['vue', 'ts', 'playwright'],
    prerequisites: ['vue', 'ts'],
    extensions: ['playwright'],
  },
  {
    id: 'playwright',
    name: '自动化回归',
    domain: 'devops',
    level: 80,
    expYears: '质量保障 · 2y+',
    owner: 'both',
    x: 495,
    y: 35,
    summary: '覆盖接口契约、类型检查、路由渲染与多视口布局的自动化验证闭环。',
    highlights: ['400+ Node 单元与接口契约测试', '多视口无障碍与慢图位移回归', '构建后 57 项静态资源完整性校验'],
    projects: ['全站液态玻璃 UI', '年度回忆册', '一起出发 (/trips)'],
    relatedIds: ['ts', 'vite', 'security'],
    prerequisites: ['ts', 'vite', 'security'],
    extensions: [],
  },
]

function averageLevels(items: SkillNode[]): number {
  if (items.length === 0) return 0
  const sum = items.reduce((acc, item) => acc + item.level, 0)
  return Math.round(sum / items.length)
}

/**
 * 构建四维领域能力雷达图指标（综合 / Tangwz / Lixq）
 */
export function buildSkillRadarMetrics(nodes: SkillNode[]): DomainRadarAxis[] {
  return DOMAIN_ORDER.map((domain) => {
    const meta = DOMAIN_META[domain]
    const inDomain = nodes.filter((n) => n.domain === domain)
    const tangwzNodes = inDomain.filter((n) => n.owner === 'tangwz' || n.owner === 'both')
    const lixqNodes = inDomain.filter((n) => n.owner === 'lixq' || n.owner === 'both')
    const topNode = [...inDomain].sort((a, b) => b.level - a.level)[0]

    // 当某成员在纯后端等细分维度仅参与联调时，给予基础协作底座分以便雷达闭合展示
    const avgLevel = averageLevels(inDomain)
    const tangwzAvg = tangwzNodes.length > 0 ? averageLevels(tangwzNodes) : Math.round(avgLevel * 0.55)
    const lixqAvg = lixqNodes.length > 0 ? averageLevels(lixqNodes) : Math.round(avgLevel * 0.62)

    return {
      domain,
      label: meta.label,
      color: meta.color,
      avgLevel,
      tangwzAvg,
      lixqAvg,
      count: inDomain.length,
      maxNodeName: topNode?.name ?? '—',
    }
  })
}

/**
 * 将 0~100 的多维能力数值映射为 SVG polygon points 字符串
 */
export function computeRadarPolygonPoints(
  values: number[],
  radius = 86,
  cx = 140,
  cy = 125,
): string {
  const count = values.length
  if (count === 0) return ''
  return values
    .map((rawVal, idx) => {
      const clamped = Math.max(0, Math.min(100, rawVal))
      const r = (clamped / 100) * radius
      const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / count
      const x = cx + r * Math.cos(angle)
      const y = cy + r * Math.sin(angle)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

/**
 * 计算双人技能互补度与全站协作报告
 */
export function computeOwnerSkillSynergy(nodes: SkillNode[]): OwnerSynergyReport {
  const tangwzCount = nodes.filter((n) => n.owner === 'tangwz').length
  const lixqCount = nodes.filter((n) => n.owner === 'lixq').length
  const sharedNodes = nodes.filter((n) => n.owner === 'both')
  const sharedCount = sharedNodes.length

  const projectSet = new Set<string>()
  const activeDomains = new Set<SkillDomain>()
  for (const node of nodes) {
    activeDomains.add(node.domain)
    for (const proj of node.projects) {
      projectSet.add(proj)
    }
  }

  const domainCoveragePct = Math.round((activeDomains.size / DOMAIN_ORDER.length) * 100)
  // 综合前后端分工广度、共同打磨节点占比与领域全覆盖率计算双人互补指数
  const avgMastery = averageLevels(nodes)
  const sharedBonus = Math.min(12, sharedCount * 3)
  const complementarityScore = Math.min(
    99,
    Math.max(60, Math.round(avgMastery * 0.65 + domainCoveragePct * 0.25 + sharedBonus)),
  )

  return {
    tangwzCount,
    lixqCount,
    sharedCount,
    totalProjects: projectSet.size,
    complementarityScore,
    domainCoveragePct,
    topSharedSkills: sharedNodes.map((n) => n.name),
  }
}

/**
 * 提取所有站点应用项目的技术栈汇总（按关联技能数降序）
 */
export function extractProjectStacks(nodes: SkillNode[]): ProjectStackSummary[] {
  const map = new Map<
    string,
    {
      levels: number[]
      domains: Set<SkillDomain>
      skillIds: string[]
      owners: Set<SkillOwner>
    }
  >()

  for (const node of nodes) {
    for (const proj of node.projects) {
      const name = proj.trim()
      if (!name) continue
      let entry = map.get(name)
      if (!entry) {
        entry = {
          levels: [],
          domains: new Set<SkillDomain>(),
          skillIds: [],
          owners: new Set<SkillOwner>(),
        }
        map.set(name, entry)
      }
      entry.levels.push(node.level)
      entry.domains.add(node.domain)
      if (!entry.skillIds.includes(node.id)) {
        entry.skillIds.push(node.id)
      }
      entry.owners.add(node.owner)
    }
  }

  return Array.from(map.entries())
    .map(([projectName, info]) => {
      const avgMastery = Math.round(
        info.levels.reduce((sum, v) => sum + v, 0) / Math.max(1, info.levels.length),
      )
      return {
        projectName,
        skillCount: info.skillIds.length,
        avgMastery,
        domains: DOMAIN_ORDER.filter((d) => info.domains.has(d)),
        skillIds: info.skillIds,
        owners: Array.from(info.owners),
      }
    })
    .sort((a, b) => b.skillCount - a.skillCount || b.avgMastery - a.avgMastery)
}

/**
 * 多维组合过滤技能节点（领域 / 归属人 / 关联项目 / 关键词）
 */
export function filterSkillNodes(
  nodes: SkillNode[],
  options?: {
    domain?: SkillDomain | 'all'
    owner?: SkillOwner | 'all'
    project?: string | null
    query?: string
  },
): SkillNode[] {
  const domain = options?.domain ?? 'all'
  const owner = options?.owner ?? 'all'
  const project = options?.project?.trim() || null
  const q = options?.query?.trim().toLowerCase() || ''

  return nodes.filter((node) => {
    if (domain !== 'all' && node.domain !== domain) return false
    if (owner !== 'all' && node.owner !== owner) return false
    if (project && !node.projects.includes(project)) return false
    if (q) {
      const inName = node.name.toLowerCase().includes(q)
      const inSummary = node.summary.toLowerCase().includes(q)
      const inExp = node.expYears.toLowerCase().includes(q)
      const inHighlights = node.highlights.some((h) => h.toLowerCase().includes(q))
      const inProjects = node.projects.some((p) => p.toLowerCase().includes(q))
      if (!inName && !inSummary && !inExp && !inHighlights && !inProjects) return false
    }
    return true
  })
}

export function formatOwnerLabel(owner: SkillOwner): string {
  if (owner === 'tangwz') return 'Tangwz'
  if (owner === 'lixq') return 'Lixq'
  return '共同主理'
}

/**
 * 导出整洁的 Markdown 技能矩阵报告供一键复制
 */
export function formatSkillMatrixMarkdown(nodes: SkillNode[]): string {
  const synergy = computeOwnerSkillSynergy(nodes)
  const lines: string[] = [
    '# Tangwz & Lixq 全站技术栈与技能矩阵',
    '',
    `> 涵盖 ${nodes.length} 项核心技能 · 双人互补指数 ${synergy.complementarityScore}% · 驱动 ${synergy.totalProjects} 个站点模块`,
    '',
  ]

  for (const domain of DOMAIN_ORDER) {
    const meta = DOMAIN_META[domain]
    const group = nodes.filter((n) => n.domain === domain).sort((a, b) => b.level - a.level)
    if (group.length === 0) continue
    lines.push(`## ${meta.label} (${group.length})`)
    for (const node of group) {
      lines.push(
        `- **${node.name}** (${node.level}% · ${node.expYears} · ${formatOwnerLabel(node.owner)})：${node.summary} [项目：${node.projects.join(' / ')}]`,
      )
    }
    lines.push('')
  }

  return lines.join('\n').trim()
}
