<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { YearbookRecord } from '@/lib/yearbook'
import {
  auditYearbookPrintReadiness,
  buildPrintableYearbookHtml,
  buildYearbookBindingAndTrimPlan,
  buildYearbookBleedCropConfig,
  buildYearbookBookletImposition,
  buildYearbookChapterSummaries,
  buildYearbookColophonInfo,
  buildYearbookDuplexProductionPlan,
  buildYearbookPaginationPlan,
  buildYearbookPreflightReport,
  buildYearbookPrintBindingAndExportSummary,
  buildYearbookPrintBleedAndChapterSummary,
  buildYearbookPrintDispatchSheet,
  buildYearbookPrintIndexSummary,
  buildYearbookPrintJobManifest,
  buildYearbookPrintLayoutAndTocSummary,
  buildYearbookPrintCoverAndSpineSummary,
  buildYearbookPrintReadySummary,
  buildYearbookSpinePreview,
  DEFAULT_YEARBOOK_PRINT_CONFIG,
  formatYearbookPrintChecklistMarkdown,
  getYearbookPrintThemePreset,
  validateYearbookPrintLayout,
  YEARBOOK_PRINT_THEME_PRESETS,
  type YearbookBindingStyle,
  type YearbookColorMode,
  type YearbookColumnLayout,
  type YearbookCoverStyle,
  type YearbookFontScale,
  type YearbookMarginPreset,
  type YearbookPaperSize,
  type YearbookPaperStock,
  type YearbookPhotoLayout,
  type YearbookPrintConfig,
  type YearbookPrintOrientation,
  type YearbookPrintThemePresetId,
  type YearbookRunningHeaderPreset,
  type YearbookTypographyTheme,
  type YearbookWatermarkPreset,
} from '@/lib/yearbook-print'

const props = defineProps<{
  year: number
  title: string
  names: readonly string[]
  records: YearbookRecord[]
  printing?: boolean
}>()

const emit = defineEmits<{
  'update-html': [html: string]
  'trigger-print': [html: string]
  'trigger-download': [html: string]
}>()

const config = ref<YearbookPrintConfig>({ ...DEFAULT_YEARBOOK_PRINT_CONFIG })
const copyHint = ref('')
const selectedThemeId = ref<YearbookPrintThemePresetId>('classic-warm')
const showBookletSummary = ref(false)
const printReadyOnly = ref(false)

const storylineDigest = computed(() => {
  const quarters = [
    { key: 'Q1', label: 'Q1 · 春季篇 (1-3月)', records: [] as YearbookRecord[] },
    { key: 'Q2', label: 'Q2 · 夏季篇 (4-6月)', records: [] as YearbookRecord[] },
    { key: 'Q3', label: 'Q3 · 秋季篇 (7-9月)', records: [] as YearbookRecord[] },
    { key: 'Q4', label: 'Q4 · 冬季篇 (10-12月)', records: [] as YearbookRecord[] },
  ]
  for (const record of props.records) {
    const month = Number.parseInt(String(record.date || '').slice(5, 7), 10)
    const idx = Number.isFinite(month) && month >= 1 && month <= 12 ? Math.floor((month - 1) / 3) : 0
    quarters[idx]!.records.push(record)
  }
  return quarters.filter((q) => q.records.length > 0)
})

const readiness = computed(() =>
  auditYearbookPrintReadiness(props.records, config.value),
)

const chapterSummaries = computed(() =>
  buildYearbookChapterSummaries(props.records, config.value),
)

const bookletSheets = computed(() =>
  buildYearbookBookletImposition(readiness.value.estimate.estimatedPages),
)

const bleedCropConfig = computed(() =>
  buildYearbookBleedCropConfig(config.value),
)

const layoutValidation = computed(() =>
  validateYearbookPrintLayout(config.value),
)

const colophonInfo = computed(() =>
  buildYearbookColophonInfo(
    {
      year: props.year,
      title: props.title,
      names: props.names,
    },
    config.value,
  ),
)

const indexSummary = computed(() =>
  buildYearbookPrintIndexSummary(props.records, config.value, 5),
)

const paginationPlan = computed(() =>
  buildYearbookPaginationPlan(props.records, config.value),
)

const spinePreview = computed(() =>
  buildYearbookSpinePreview(
    {
      year: props.year,
      title: props.title,
      names: props.names,
      records: props.records,
    },
    config.value,
  ),
)

const preflightReport = computed(() =>
  buildYearbookPreflightReport(props.records, config.value),
)

const printJobManifest = computed(() =>
  buildYearbookPrintJobManifest(
    {
      year: props.year,
      title: props.title,
      records: props.records,
    },
    config.value,
  ),
)

const duplexProductionPlan = computed(() =>
  buildYearbookDuplexProductionPlan(props.records, config.value),
)

const bindingAndTrimPlan = computed(() =>
  buildYearbookBindingAndTrimPlan(props.records, config.value),
)

const printReadySummary = computed(() =>
  buildYearbookPrintReadySummary(props.records, config.value),
)

const printDispatchSheet = computed(() =>
  buildYearbookPrintDispatchSheet(props.records, config.value),
)

const printBleedAndChapterSummary = computed(() =>
  buildYearbookPrintBleedAndChapterSummary(props.records, config.value),
)

const printBindingAndExportSummary = computed(() =>
  buildYearbookPrintBindingAndExportSummary(props.records, config.value),
)

const printLayoutAndTocSummary = computed(() =>
  buildYearbookPrintLayoutAndTocSummary(props.records, config.value),
)

const printCoverAndSpineSummary = computed(() =>
  buildYearbookPrintCoverAndSpineSummary(props.records, config.value),
)

function applyThemePreset(id: YearbookPrintThemePresetId): void {
  selectedThemeId.value = id
  const preset = getYearbookPrintThemePreset(id)
  config.value = {
    ...config.value,
    colorMode: preset.colorMode,
    coverStyle: preset.coverStyle,
    fontScale: preset.fontScale,
    marginPreset: preset.marginPreset,
    includeBleedMarks: preset.includeBleedMarks,
  }
}

const customHtml = computed(() => {
  if (!props.records.length) return ''
  try {
    return buildPrintableYearbookHtml(
      {
        year: props.year,
        title: props.title,
        names: props.names,
        records: props.records,
      },
      config.value,
    )
  } catch {
    return ''
  }
})

watch(
  customHtml,
  (html) => {
    if (html) emit('update-html', html)
  },
  { immediate: true },
)

function applyPreset(preset: 'classic' | 'booklet' | 'eco' | 'magazine'): void {
  if (preset === 'classic') {
    config.value = { ...DEFAULT_YEARBOOK_PRINT_CONFIG }
  } else if (preset === 'booklet') {
    config.value = {
      ...config.value,
      paperSize: 'A5',
      orientation: 'portrait',
      marginPreset: 'compact',
      fontScale: 'sm',
      colorMode: 'warm',
      photoLayout: 'single-large',
      coverStyle: 'minimal',
      columnLayout: 'single',
      pageBreakPerMemory: true,
    }
  } else if (preset === 'magazine') {
    config.value = {
      ...config.value,
      paperSize: 'A4',
      orientation: 'portrait',
      marginPreset: 'compact',
      fontScale: 'sm',
      colorMode: 'warm',
      photoLayout: 'grid-2',
      coverStyle: 'editorial',
      columnLayout: 'two-column',
      pageBreakPerMemory: false,
    }
  } else {
    config.value = {
      ...config.value,
      paperSize: 'A4',
      orientation: 'portrait',
      marginPreset: 'compact',
      fontScale: 'md',
      colorMode: 'ink-saving',
      photoLayout: 'grid-2',
      coverStyle: 'minimal',
      columnLayout: 'single',
      pageBreakPerMemory: false,
    }
  }
}

async function copyPrintChecklist(): Promise<void> {
  if (!props.records.length) return
  const md = formatYearbookPrintChecklistMarkdown(
    {
      year: props.year,
      title: props.title,
      names: props.names,
      records: props.records,
    },
    config.value,
  )
  try {
    await navigator.clipboard?.writeText(md)
    copyHint.value = '已复制印前清单'
    setTimeout(() => {
      copyHint.value = ''
    }, 2000)
  } catch {
    copyHint.value = '复制失败'
  }
}

const PAPER_SIZES: YearbookPaperSize[] = ['A4', 'A5', 'B5', 'Letter']
const ORIENTATIONS: Array<{ key: YearbookPrintOrientation; label: string }> = [
  { key: 'portrait', label: '纵向' },
  { key: 'landscape', label: '横向' },
]
const TYPOGRAPHY_THEMES: Array<{ key: YearbookTypographyTheme; label: string }> = [
  { key: 'serif', label: '典藏宋体' },
  { key: 'sans', label: '现代黑体' },
  { key: 'editorial-mono', label: '刊物等宽混排' },
]
const BINDING_STYLES: Array<{ key: YearbookBindingStyle; label: string }> = [
  { key: 'saddle-stitch', label: '骑马钉装订' },
  { key: 'perfect-bound', label: '无线胶装' },
  { key: 'loose-leaf', label: '活页打孔' },
]
const RUNNING_HEADERS: Array<{ key: YearbookRunningHeaderPreset; label: string }> = [
  { key: 'none', label: '无页眉页脚' },
  { key: 'minimal-title', label: '极简书名页眉' },
  { key: 'editorial-folio', label: '刊物双行页眉' },
]
const PAPER_STOCKS: Array<{ key: YearbookPaperStock; label: string }> = [
  { key: 'uncoated-100g', label: '100g 米白道林纸' },
  { key: 'matte-120g', label: '120g 哑粉画册纸' },
  { key: 'archival-cotton', label: '140g 典藏棉纸' },
]
const WATERMARK_PRESETS: Array<{ key: YearbookWatermarkPreset; label: string }> = [
  { key: 'none', label: '无水印' },
  { key: 'draft-only', label: '校样草稿水印' },
  { key: 'private-keepsake', label: '私藏纪念印记' },
  { key: 'year-stamp', label: '年度年份暗纹' },
]
const MARGINS: Array<{ key: YearbookMarginPreset; label: string }> = [
  { key: 'compact', label: '紧凑 12mm' },
  { key: 'standard', label: '标准 18mm' },
  { key: 'wide', label: '宽松 24mm' },
]
const FONTS: Array<{ key: YearbookFontScale; label: string }> = [
  { key: 'sm', label: '精致 14px' },
  { key: 'md', label: '标准 16px' },
  { key: 'lg', label: '舒朗 18px' },
]
const COLOR_MODES: Array<{ key: YearbookColorMode; label: string }> = [
  { key: 'warm', label: '暖米典藏' },
  { key: 'ink-saving', label: '省墨纯净' },
  { key: 'high-contrast', label: '高对比黑白' },
]
const PHOTO_LAYOUTS: Array<{ key: YearbookPhotoLayout; label: string }> = [
  { key: 'grid-2', label: '双列画廊' },
  { key: 'single-large', label: '单栏大图' },
  { key: 'text-only', label: '纯文字版' },
]
const COVER_STYLES: Array<{ key: YearbookCoverStyle; label: string }> = [
  { key: 'classic-frame', label: '经典框线' },
  { key: 'minimal', label: '极简留白' },
  { key: 'editorial', label: '杂志刊头' },
]
const COLUMN_LAYOUTS: Array<{ key: YearbookColumnLayout; label: string }> = [
  { key: 'single', label: '单栏典藏' },
  { key: 'two-column', label: '双栏杂志' },
]
</script>

<template>
  <section class="ybp-panel glass" aria-label="年鉴打印七期工作台">
    <header class="ybp-head">
      <div>
        <span class="ybp-kicker">PRINT STUDIO V7 · 印前装帧与版式</span>
        <h4>年鉴打印工作台</h4>
      </div>
      <div class="ybp-presets" role="group" aria-label="快速装帧预设">
        <button type="button" class="ybp-chip" @click="applyPreset('classic')">A4 典藏册</button>
        <button type="button" class="ybp-chip" @click="applyPreset('magazine')">双栏杂志刊</button>
        <button type="button" class="ybp-chip" @click="applyPreset('booklet')">A5 随身手账</button>
        <button type="button" class="ybp-chip" @click="applyPreset('eco')">省墨环保稿</button>
      </div>
    </header>

    <!-- 实时页数与纸张估算条 -->
    <div class="ybp-metrics">
      <div class="ybp-metric glass-chip">
        <span>预计总页数</span>
        <strong>{{ readiness.estimate.estimatedPages }} 页</strong>
      </div>
      <div class="ybp-metric glass-chip">
        <span>纸张消耗</span>
        <strong>双面 {{ readiness.estimate.duplexSheets }} 张 / 单面 {{ readiness.estimate.simplexSheets }} 张</strong>
      </div>
      <div class="ybp-metric glass-chip">
        <span>内联图片</span>
        <strong>{{ readiness.estimate.inlinePhotoCount }} 张</strong>
      </div>
      <div class="ybp-metric glass-chip">
        <span>油墨负载</span>
        <strong>{{ readiness.estimate.inkLevel === 'high' ? '偏高（建议彩印）' : readiness.estimate.inkLevel === 'moderate' ? '适中' : '极低（省墨）' }}</strong>
      </div>
    </div>

    <div class="ybp-status-strip glass-chip" role="status" aria-label="当前排版与装帧摘要">
      <span>共 {{ records.length }} 条记录</span>
      <span>{{ config.paperSize }} · {{ config.orientation === 'landscape' ? '横向' : '纵向' }}</span>
      <span>边距：{{ config.marginPreset }}</span>
      <span>{{ COLOR_MODES.find((c) => c.key === config.colorMode)?.label || config.colorMode }} · {{ config.columnLayout === 'two-column' ? '双栏' : '单栏' }}</span>
      <span>{{ config.includeCover ? '含封面' : '无封面' }} · {{ config.includeToc ? '含目录' : '无目录' }}</span>
      <span>装订：{{ config.bindingStyle }}</span>
      <span>字号：{{ config.fontScale }}</span>
      <span :class="layoutValidation.valid ? 'is-ok' : 'is-warn'">
        {{ layoutValidation.valid ? '版式校验通过' : '需调整版式' }}
      </span>
      <span>主题：{{ getYearbookPrintThemePreset(selectedThemeId).label }}</span>
      <button
        type="button"
        class="ybp-chip"
        @click="config = { ...DEFAULT_YEARBOOK_PRINT_CONFIG }; selectedThemeId = 'classic-warm'"
      >
        恢复默认
      </button>
    </div>

    <!-- 版式参数网格 -->
    <div class="ybp-controls">
      <label class="ybp-field">
        <span>纸张尺幅</span>
        <select v-model="config.paperSize" aria-label="纸张尺幅">
          <option v-for="s in PAPER_SIZES" :key="s" :value="s">{{ s }}</option>
        </select>
      </label>

      <label class="ybp-field">
        <span>方向</span>
        <select v-model="config.orientation" aria-label="打印方向">
          <option v-for="o in ORIENTATIONS" :key="o.key" :value="o.key">{{ o.label }}</option>
        </select>
      </label>

      <label class="ybp-field">
        <span>页边距</span>
        <select v-model="config.marginPreset" aria-label="页边距">
          <option v-for="m in MARGINS" :key="m.key" :value="m.key">{{ m.label }}</option>
        </select>
      </label>

      <label class="ybp-field">
        <span>正文字号</span>
        <select v-model="config.fontScale" aria-label="正文字号">
          <option v-for="f in FONTS" :key="f.key" :value="f.key">{{ f.label }}</option>
        </select>
      </label>

      <label class="ybp-field">
        <span>色彩模式</span>
        <select v-model="config.colorMode" aria-label="色彩模式">
          <option v-for="c in COLOR_MODES" :key="c.key" :value="c.key">{{ c.label }}</option>
        </select>
      </label>

      <label class="ybp-field">
        <span>照片排版</span>
        <select v-model="config.photoLayout" aria-label="照片排版">
          <option v-for="p in PHOTO_LAYOUTS" :key="p.key" :value="p.key">{{ p.label }}</option>
        </select>
      </label>

      <label class="ybp-field">
        <span>封面风格</span>
        <select v-model="config.coverStyle" aria-label="封面风格">
          <option v-for="cs in COVER_STYLES" :key="cs.key" :value="cs.key">{{ cs.label }}</option>
        </select>
      </label>

      <label class="ybp-field">
        <span>正文栏式</span>
        <select v-model="config.columnLayout" aria-label="正文栏式">
          <option v-for="cl in COLUMN_LAYOUTS" :key="cl.key" :value="cl.key">{{ cl.label }}</option>
        </select>
      </label>

      <label class="ybp-field">
        <span>主题预设</span>
        <select
          :value="selectedThemeId"
          aria-label="打印主题预设"
          @change="applyThemePreset(($event.target as HTMLSelectElement).value as YearbookPrintThemePresetId)"
        >
          <option v-for="tp in YEARBOOK_PRINT_THEME_PRESETS" :key="tp.id" :value="tp.id">
            {{ tp.label }}
          </option>
        </select>
      </label>

      <label class="ybp-field">
        <span>字体主题</span>
        <select v-model="config.typographyTheme" aria-label="字体主题">
          <option v-for="t in TYPOGRAPHY_THEMES" :key="t.key" :value="t.key">
            {{ t.label }}
          </option>
        </select>
      </label>

      <label class="ybp-field">
        <span>装订方式</span>
        <select v-model="config.bindingStyle" aria-label="装订方式">
          <option v-for="b in BINDING_STYLES" :key="b.key" :value="b.key">
            {{ b.label }}
          </option>
        </select>
      </label>

      <label class="ybp-field">
        <span>页眉页脚</span>
        <select v-model="config.runningHeaderPreset" aria-label="页眉页脚预设">
          <option v-for="rh in RUNNING_HEADERS" :key="rh.key" :value="rh.key">
            {{ rh.label }}
          </option>
        </select>
      </label>

      <label class="ybp-field">
        <span>纸张克重</span>
        <select v-model="config.paperStock" aria-label="纸张克重">
          <option v-for="ps in PAPER_STOCKS" :key="ps.key" :value="ps.key">
            {{ ps.label }}
          </option>
        </select>
      </label>

      <label class="ybp-field">
        <span>水印印记</span>
        <select v-model="config.watermarkPreset" aria-label="水印印记">
          <option v-for="wm in WATERMARK_PRESETS" :key="wm.key" :value="wm.key">
            {{ wm.label }}
          </option>
        </select>
      </label>
    </div>

    <!-- 装帧开关与题记 -->
    <div class="ybp-toggles">
      <label class="ybp-check">
        <input v-model="config.includeCover" type="checkbox" />
        <span>独立封面页</span>
      </label>
      <label class="ybp-check">
        <input v-model="config.includeToc" type="checkbox" />
        <span>章节目录页</span>
      </label>
      <label class="ybp-check">
        <input v-model="config.pageBreakPerMemory" type="checkbox" />
        <span>每篇独立成页</span>
      </label>
      <label class="ybp-check">
        <input v-model="config.includeSignatureLine" type="checkbox" />
        <span>尾页双人签章栏</span>
      </label>
      <label class="ybp-check">
        <input v-model="config.includeBleedMarks" type="checkbox" />
        <span>裁切出血参考线</span>
      </label>
      <label class="ybp-check">
        <input v-model="showBookletSummary" type="checkbox" />
        <span>拼版与章节概览</span>
      </label>
      <input
        v-model="config.headerFooterNote"
        type="text"
        maxlength="60"
        class="ybp-note-input"
        placeholder="可选：封面扉页寄语或藏书题记…"
        aria-label="封面扉页寄语"
      />
    </div>

    <div v-if="showBookletSummary" class="ybp-v4-summary glass-chip" aria-label="拼版与章节概览">
      <span>共 {{ chapterSummaries.length }} 个月份章节</span>
      <span>·</span>
      <span>骑马钉对开 {{ bookletSheets.length }} 张（{{ bookletSheets.length * 4 }} 页位）</span>
      <span>·</span>
      <span>
        {{ bleedCropConfig.enabled ? `出血 ${bleedCropConfig.bleedMm}mm / 裁切线 ${bleedCropConfig.cropMarkLengthMm}mm` : `安全边距 ${bleedCropConfig.safeMarginMm}mm` }}
      </span>
      <span>·</span>
      <span>安全净距 {{ layoutValidation.safeAreaMm }}mm</span>
      <span v-if="indexSummary.totalEntries > 0">·</span>
      <span v-if="indexSummary.totalEntries > 0">
        目录索引 {{ indexSummary.totalEntries }} 篇（p.{{ indexSummary.startPage }}–{{ indexSummary.endPage }}）
      </span>
      <span>·</span>
      <span>
        {{ paginationPlan.typographyLabel }} · {{ paginationPlan.bindingLabel }}<template v-if="paginationPlan.recommendedSpineMm > 0">（书脊约 {{ paginationPlan.recommendedSpineMm }}mm）</template>
      </span>
      <span>·</span>
      <span>{{ paginationPlan.pageBreakSummary }}</span>
      <span>·</span>
      <span>{{ printLayoutAndTocSummary.summaryLine }}</span>
      <span>·</span>
      <span>{{ printCoverAndSpineSummary.summaryLine }}</span>
    </div>

    <div v-if="showBookletSummary" class="ybp-v5-colophon glass-chip" aria-label="版权页与题记预览">
      <div class="ybp-v5-colophon-head">
        <strong>{{ colophonInfo.editionLabel }}</strong>
        <span>{{ colophonInfo.authorsLine }} · {{ colophonInfo.specSummary }}</span>
      </div>
      <p class="ybp-v5-dedication">{{ colophonInfo.dedication }}</p>
      <ul v-if="layoutValidation.warnings.length" class="ybp-v5-warnings" aria-label="版式校验提示">
        <li v-for="(warn, idx) in layoutValidation.warnings" :key="idx">⚠️ {{ warn }}</li>
      </ul>
    </div>

    <div v-if="showBookletSummary" class="ybp-v7-spine glass-chip" aria-label="书脊与页眉预览">
      <span>书脊预览：{{ spinePreview.spineTitle }}（{{ spinePreview.yearLabel }}）</span>
      <span>·</span>
      <span>{{ spinePreview.bindingLabel }}<template v-if="spinePreview.spineWidthMm > 0"> · 脊厚 {{ spinePreview.spineWidthMm }}mm</template></span>
      <span>·</span>
      <span>{{ spinePreview.runningHeaderLabel }}</span>
    </div>

    <!-- 印前检查提示与快捷动作 -->
    <div class="ybp-preflight" aria-label="印前预检与装订边距">
      <div class="ybp-preflight-head">
        <strong>印前预检 · {{ preflightReport.score }}%</strong>
        <span>
          内距 {{ preflightReport.innerGutterMm }}mm · 外距 {{ preflightReport.outerMarginMm }}mm ·
          约 {{ preflightReport.estimatedWeightGrams }}g（{{ preflightReport.paperStockLabel }}）
        </span>
      </div>
      <ul class="ybp-preflight-list">
        <li
          v-for="item in preflightReport.items"
          :key="item.id"
          :class="['ybp-preflight-item', `is-${item.status}`]"
        >
          <span class="ybp-preflight-badge">{{ item.status === 'pass' ? '通过' : '提醒' }}</span>
          <span class="ybp-preflight-label">{{ item.label }}</span>
          <span class="ybp-preflight-detail">{{ item.detail }}</span>
        </li>
      </ul>
      <div class="ybp-v9-manifest" aria-label="印制工单摘要">
        <span class="ybp-v9-badge">{{ printJobManifest.readyBadge }}</span>
        <span>{{ printJobManifest.summaryLine }}</span>
        <span>·</span>
        <span>{{ printJobManifest.inkCoverageLabel }}</span>
        <span>·</span>
        <span>{{ printJobManifest.duplexOrderHint }}</span>
      </div>
      <div class="ybp-v11-duplex" aria-label="双面装帧与印前估算">
        <span class="ybp-v11-badge">{{ duplexProductionPlan.editionTag }}</span>
        <span>{{ duplexProductionPlan.summaryLine }}</span>
      </div>
      <div class="ybp-v12-binding" aria-label="装帧裁切与分册装订建议">
        <span class="ybp-v12-badge">{{ bindingAndTrimPlan.editionTag }}</span>
        <span>{{ bindingAndTrimPlan.summaryLine }}</span>
      </div>
      <div class="ybp-v13-summary" aria-label="印前总览与章节目录校验">
        <span class="ybp-v13-badge">{{ printReadySummary.editionTag }}</span>
        <span>{{ printReadySummary.summaryLine }}</span>
      </div>
      <div class="ybp-v14-dispatch" aria-label="分册页码编排与印前校对单">
        <span class="ybp-v14-badge">{{ printDispatchSheet.editionTag }}</span>
        <span>{{ printDispatchSheet.summaryLine }}</span>
      </div>
      <div class="ybp-v15-bleed-chapter" aria-label="出血裁切与章节分页汇总">
        <span class="ybp-v15-badge">{{ printBleedAndChapterSummary.editionTag }}</span>
        <span>{{ printBleedAndChapterSummary.summaryLine }}</span>
      </div>
      <div class="ybp-v16-binding-export" aria-label="装订双面与导出校验">
        <span class="ybp-v16-badge">{{ printBindingAndExportSummary.editionTag }}</span>
        <span>{{ printBindingAndExportSummary.summaryLine }}</span>
      </div>
    </div>

    <div class="ybp-quick-editions" role="group" aria-label="快速印前方案">
      <span class="ybp-quick-label">快速方案</span>
      <button
        type="button"
        class="ybp-chip"
        :class="{ 'is-active': config.paperSize === 'A4' && config.marginPreset === 'standard' }"
        @click="config = { ...config, paperSize: 'A4', marginPreset: 'standard' }"
      >
        精装纪念册 (A4)
      </button>
      <button
        type="button"
        class="ybp-chip"
        :class="{ 'is-active': config.paperSize === 'A5' && config.bindingStyle === 'saddle-stitch' }"
        @click="config = { ...config, paperSize: 'A5', bindingStyle: 'saddle-stitch', marginPreset: 'compact' }"
      >
        便携小册子 (A5)
      </button>
      <button
        type="button"
        class="ybp-chip"
        :class="{ 'is-active': config.marginPreset === 'compact' && config.paperSize === 'A4' }"
        @click="config = { ...config, paperSize: 'A4', marginPreset: 'compact' }"
      >
        紧凑省纸版
      </button>
      <span class="ybp-quick-meta">
        约 {{ readiness.estimate.estimatedPages }} 页 · {{ bookletSheets.length }} 张双面纸
      </span>
    </div>

    <section v-if="storylineDigest.length" class="ybp-digest" :class="{ 'is-print-ready': printReadyOnly }">
      <div class="ybp-digest-head">
        <strong>季度故事线摘要</strong>
        <label class="ybp-print-toggle">
          <input v-model="printReadyOnly" type="checkbox" />
          <span>打印优化视图</span>
        </label>
      </div>
      <div class="ybp-digest-grid">
        <div v-for="q in storylineDigest" :key="q.key" class="ybp-digest-quarter">
          <span class="ybp-digest-label">{{ q.label }} ({{ q.records.length }})</span>
          <p class="ybp-digest-titles">{{ q.records.slice(0, 3).map((r) => r.title || r.date).join(' · ') }}</p>
        </div>
      </div>
    </section>

    <footer class="ybp-foot">
      <ul class="ybp-audits" aria-label="印前检查结果">
        <li
          v-for="item in readiness.audits"
          :key="item.code"
          :class="{ 'is-warn': item.severity === 'warn' }"
        >
          {{ item.severity === 'warn' ? '⚠️' : '✓' }} {{ item.message }}
        </li>
      </ul>
      <div class="ybp-actions">
        <button type="button" class="ybp-chip" @click="copyPrintChecklist">
          {{ copyHint || '复制印前清单' }}
        </button>
        <button
          type="button"
          class="ybp-chip"
          :disabled="!customHtml"
          @click="emit('trigger-download', customHtml)"
        >
          下载定制打印版 HTML
        </button>
        <button
          type="button"
          class="ybp-chip is-primary"
          :disabled="!customHtml || printing"
          @click="emit('trigger-print', customHtml)"
        >
          {{ printing ? '正在唤醒打印…' : '按此规格立即打印' }}
        </button>
      </div>
    </footer>
  </section>
</template>

<style scoped>
.ybp-panel {
  margin-bottom: 14px;
  padding: 14px 16px;
  border-radius: 16px;
  display: grid;
  gap: 12px;
}
.ybp-head, .ybp-presets, .ybp-toggles, .ybp-foot, .ybp-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.ybp-kicker {
  font-size: 0.7rem;
  letter-spacing: 0.1em;
  color: rgba(199, 210, 254, 0.78);
}
.ybp-head h4 {
  margin: 2px 0 0;
  font-size: 0.98rem;
  color: var(--text-strong);
}
.ybp-metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(145px, 1fr));
  gap: 8px;
}
.ybp-metric {
  padding: 8px 10px;
  border-radius: 10px;
  display: grid;
}
.ybp-preflight {
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.03);
  display: grid;
  gap: 8px;
}
.ybp-preflight-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 6px;
  font-size: 0.78rem;
  color: rgba(226, 232, 240, 0.85);
}
.ybp-preflight-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 5px;
}
.ybp-preflight-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 0.76rem;
  color: rgba(226, 232, 240, 0.82);
}
.ybp-preflight-badge {
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 0.68rem;
  background: rgba(52, 211, 153, 0.16);
  color: #6ee7b7;
}
.ybp-preflight-item.is-warn .ybp-preflight-badge {
  background: rgba(251, 191, 36, 0.18);
  color: #fcd34d;
}
.ybp-preflight-label {
  font-weight: 600;
}
.ybp-preflight-detail {
  color: rgba(148, 163, 184, 0.9);
}
.ybp-v9-manifest {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding-top: 6px;
  border-top: 1px dashed rgba(255, 255, 255, 0.1);
  font-size: 0.74rem;
  color: rgba(226, 232, 240, 0.84);
}
.ybp-v9-badge {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 0.68rem;
  background: rgba(99, 102, 241, 0.22);
  color: #c7d2fe;
}
.ybp-v11-duplex {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 0.74rem;
  color: rgba(226, 232, 240, 0.84);
}
.ybp-v11-badge {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 0.68rem;
  background: rgba(236, 72, 153, 0.18);
  color: #fbcfe8;
}
.ybp-metric span { color: var(--text-dim); }
.ybp-metric strong { color: var(--text-strong); font-size: 0.86rem; font-variant-numeric: tabular-nums; }
.ybp-controls {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(135px, 1fr));
  gap: 8px;
}
.ybp-field {
  display: grid;
  gap: 4px;
  font-size: 0.75rem;
  color: var(--text-dim);
}
.ybp-field select, .ybp-note-input {
  padding: 5px 8px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(2, 6, 23, 0.45);
  color: var(--text-strong);
  font-size: 0.78rem;
}
.ybp-note-input { flex: 1; min-width: 180px; }
.ybp-check {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.78rem;
  color: var(--text-normal);
  cursor: pointer;
}
.ybp-v4-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 10px;
  font-size: 0.76rem;
  color: var(--text-normal);
  font-variant-numeric: tabular-nums;
}
.ybp-v5-colophon {
  padding: 8px 10px;
  border-radius: 10px;
  display: grid;
  gap: 4px;
  font-size: 0.75rem;
  color: var(--text-normal);
}
.ybp-v5-colophon-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 6px;
  color: var(--text-strong);
}
.ybp-v5-dedication {
  margin: 0;
  color: var(--text-dim);
}
.ybp-v5-warnings {
  list-style: none;
  margin: 2px 0 0;
  padding: 0;
  display: grid;
  gap: 2px;
  color: #fde68a;
}
.ybp-v7-spine {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 10px;
  font-size: 0.75rem;
  color: var(--text-normal);
}
.ybp-audits {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 3px;
  font-size: 0.76rem;
  color: rgba(255, 255, 255, 0.78);
}
.ybp-audits .is-warn { color: #fde68a; }
.ybp-chip {
  padding: 5px 11px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.05);
  color: var(--text-strong);
  font-size: 0.76rem;
  cursor: pointer;
}
.ybp-chip.is-primary {
  background: linear-gradient(120deg, rgba(99, 102, 241, 0.38), rgba(236, 72, 153, 0.38));
  border-color: rgba(236, 72, 153, 0.52);
}
.ybp-status-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  padding: 6px 12px;
  border-radius: 10px;
  font-size: 0.75rem;
  color: rgba(255, 255, 255, 0.82);
}
.ybp-status-strip .is-ok {
  color: #86efac;
  font-weight: 600;
}
.ybp-status-strip .is-warn {
  color: #fde68a;
  font-weight: 600;
}
.ybp-quick-editions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
  padding: 8px 10px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.04);
  font-size: 0.78rem;
}
.ybp-quick-label {
  font-weight: 600;
  opacity: 0.8;
}
.ybp-quick-meta {
  margin-left: auto;
  opacity: 0.75;
}
@media print {
  .ybp-actions,
  .ybp-print-toggle,
  .ybp-controls,
  .ybp-theme-row {
    display: none !important;
  }
  .ybp-digest {
    page-break-inside: avoid;
    break-inside: avoid;
  }
}
</style>
