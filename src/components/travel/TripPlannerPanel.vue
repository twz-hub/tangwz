<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import DatePicker from '@/components/DatePicker.vue'
import { safeStorage } from '@/utils'

interface PlannerDay {
  id: string
  date: string
  title: string
  items: string
  note: string
}

interface PlannerChecklistItem {
  id: string
  text: string
  done: boolean
}

export interface PlannerTrip {
  id: string
  title: string
  destination: string
  startDate: string
  endDate: string
  budget: string
  notes: string
  days: PlannerDay[]
  checklist: PlannerChecklistItem[]
  updatedAt: number
}

const STORAGE_KEY = 'tangwz:travel-planner'
const ITINERARY_STORAGE_KEY = 'tangwz:trip-itinerary'
const DAY_MS = 86_400_000

export interface TripScheduleItem {
  id: string
  day: number
  title: string
  cost: number
}

function parseBudgetAmount(raw: string): number {
  const cleaned = String(raw || '').replace(/[^\d.]/g, '')
  const val = Number.parseFloat(cleaned)
  return Number.isFinite(val) && val >= 0 ? val : 0
}

function formatTripShareCard(
  plan: Pick<PlannerTrip, 'title' | 'destination' | 'startDate' | 'endDate' | 'budget'> | null,
  items: readonly TripScheduleItem[],
): string {
  const title = plan?.title?.trim() || '旅行计划'
  const dest = plan?.destination?.trim() || '待定'
  const dates = plan ? `${plan.startDate} ~ ${plan.endDate}` : ''
  const budgetTotal = parseBudgetAmount(plan?.budget ?? '')
  const scheduledTotal = items.reduce((sum, item) => sum + (Number.isFinite(item.cost) ? item.cost : 0), 0)
  const remaining = budgetTotal - scheduledTotal
  const lines = [
    `【${title}】`,
    `目的地：${dest}${dates ? ` | 日期：${dates}` : ''}`,
    `预算总计：¥${budgetTotal.toFixed(0)} | 已排日程：¥${scheduledTotal.toFixed(0)} | 剩余：¥${remaining.toFixed(0)}`,
  ]
  if (items.length > 0) {
    lines.push('日程安排：')
    const sorted = [...items].sort((a, b) => a.day - b.day)
    for (const item of sorted) {
      lines.push(`- 第${item.day}天 ${item.title} (¥${item.cost.toFixed(0)})`)
    }
  }
  return lines.join('\n')
}

function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function newId(): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function parseIsoDate(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const ms = Date.UTC(y, m - 1, d)
  const check = new Date(ms)
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null
  return ms
}

function createEmptyTrip(): PlannerTrip {
  const t = today()
  return {
    id: newId(),
    title: '',
    destination: '',
    startDate: t,
    endDate: t,
    budget: '',
    notes: '',
    days: [],
    checklist: [],
    updatedAt: Date.now(),
  }
}

const plans = ref<PlannerTrip[]>([])
const activeId = ref<string | null>(null)
const statusMsg = ref('')
const newCheckText = ref('')
const scheduleItems = ref<TripScheduleItem[]>([])
const newScheduleDay = ref(1)
const newScheduleTitle = ref('')
const newScheduleCost = ref('')

const activePlan = computed(() => plans.value.find((p) => p.id === activeId.value) ?? null)

const checklistProgress = computed(() => {
  const list = activePlan.value?.checklist ?? []
  const done = list.filter((item) => item.done).length
  return { done, total: list.length }
})

const budgetTotal = computed(() => parseBudgetAmount(activePlan.value?.budget ?? ''))
const totalScheduledCost = computed(() =>
  scheduleItems.value.reduce((sum, item) => sum + (Number.isFinite(item.cost) ? item.cost : 0), 0),
)
const remainingBudget = computed(() => budgetTotal.value - totalScheduledCost.value)

function loadScheduleItems(): void {
  const raw = safeStorage.get(ITINERARY_STORAGE_KEY)
  if (!raw) {
    scheduleItems.value = []
    return
  }
  try {
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      scheduleItems.value = parsed.filter(
        (item): item is TripScheduleItem =>
          Boolean(item && typeof item.id === 'string' && typeof item.title === 'string'),
      )
    }
  } catch {
    scheduleItems.value = []
  }
}

function persistScheduleItems(): void {
  safeStorage.set(ITINERARY_STORAGE_KEY, JSON.stringify(scheduleItems.value))
}

function addScheduleItem(): void {
  const title = newScheduleTitle.value.trim()
  if (!title) return
  const day = Math.max(1, Math.floor(Number(newScheduleDay.value) || 1))
  const cost = Math.max(0, Number.parseFloat(newScheduleCost.value) || 0)
  scheduleItems.value.push({ id: newId(), day, title, cost })
  newScheduleTitle.value = ''
  newScheduleCost.value = ''
  persistScheduleItems()
}

function removeScheduleItem(id: string): void {
  scheduleItems.value = scheduleItems.value.filter((item) => item.id !== id)
  persistScheduleItems()
}

async function exportShareCard(): Promise<void> {
  const text = formatTripShareCard(activePlan.value, scheduleItems.value)
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
    }
    statusMsg.value = '已复制分享卡'
  } catch {
    statusMsg.value = '已生成分享卡'
  }
}

function loadPlans(): void {
  const raw = safeStorage.get(STORAGE_KEY)
  if (!raw) {
    plans.value = []
    return
  }
  try {
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      plans.value = parsed.filter((item): item is PlannerTrip => Boolean(item && typeof item.id === 'string'))
      if (plans.value.length > 0) {
        activeId.value = plans.value[0].id
      }
    }
  } catch {
    plans.value = []
  }
}

function persistPlans(message = ''): void {
  try {
    safeStorage.set(STORAGE_KEY, JSON.stringify(plans.value))
    if (message) statusMsg.value = message
  } catch {
    statusMsg.value = '本地存储空间不足，未能保存'
  }
}

function createPlan(): void {
  const trip = createEmptyTrip()
  trip.title = `新行程 ${plans.value.length + 1}`
  plans.value.unshift(trip)
  activeId.value = trip.id
  persistPlans('已创建新规划草稿')
}

function deletePlan(id: string): void {
  plans.value = plans.value.filter((p) => p.id !== id)
  if (activeId.value === id) {
    activeId.value = plans.value[0]?.id ?? null
  }
  persistPlans('已删除规划草稿')
}

function generateDays(): void {
  const plan = activePlan.value
  if (!plan) return
  const start = parseIsoDate(plan.startDate)
  const end = parseIsoDate(plan.endDate)
  if (start === null || end === null || end < start) {
    statusMsg.value = '请先选择有效的出发与返程日期'
    return
  }
  const count = Math.min(30, Math.floor((end - start) / DAY_MS) + 1)
  const existingDates = new Set(plan.days.map((d) => d.date))
  for (let i = 0; i < count; i++) {
    const date = new Date(start + i * DAY_MS).toISOString().slice(0, 10)
    if (!existingDates.has(date)) {
      plan.days.push({
        id: newId(),
        date,
        title: `第 ${i + 1} 天`,
        items: '',
        note: '',
      })
      existingDates.add(date)
    }
  }
  plan.days.sort((a, b) => a.date.localeCompare(b.date))
  plan.updatedAt = Date.now()
  persistPlans('已按日期补全每日安排')
}

function addDay(): void {
  const plan = activePlan.value
  if (!plan || plan.days.length >= 60) return
  plan.days.push({
    id: newId(),
    date: plan.startDate || today(),
    title: `第 ${plan.days.length + 1} 天`,
    items: '',
    note: '',
  })
  plan.updatedAt = Date.now()
  persistPlans()
}

function removeDay(index: number): void {
  const plan = activePlan.value
  if (!plan) return
  plan.days.splice(index, 1)
  plan.updatedAt = Date.now()
  persistPlans()
}

function addChecklistItem(): void {
  const plan = activePlan.value
  const text = newCheckText.value.trim()
  if (!plan || !text) return
  plan.checklist.push({ id: newId(), text, done: false })
  newCheckText.value = ''
  plan.updatedAt = Date.now()
  persistPlans()
}

function removeChecklistItem(index: number): void {
  const plan = activePlan.value
  if (!plan) return
  plan.checklist.splice(index, 1)
  plan.updatedAt = Date.now()
  persistPlans()
}

function exportJson(): void {
  const plan = activePlan.value
  if (!plan) return
  const blob = new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${(plan.title || 'travel-plan').replace(/[^\w\u4e00-\u9fa5-]+/g, '_')}.json`
  a.click()
  URL.revokeObjectURL(url)
  statusMsg.value = '已导出规划 JSON'
}

watch(
  plans,
  () => {
    if (plans.value.length > 0 || safeStorage.get(STORAGE_KEY)) {
      persistPlans()
    }
  },
  { deep: true },
)

onMounted(() => {
  loadPlans()
  loadScheduleItems()
})
</script>

<template>
  <section class="planner-root" aria-label="行程规划器">
    <div class="planner-head">
      <div>
        <h2>行程规划器</h2>
        <p class="planner-sub">本地草稿自动保存在浏览器（tangwz:travel-planner），可随时编辑或导出</p>
      </div>
      <div class="planner-head-actions">
        <button v-if="activePlan" type="button" class="glass-chip planner-btn" @click="exportJson">
          导出 JSON
        </button>
        <button type="button" class="glass-chip planner-btn is-primary" @click="createPlan">
          + 新建规划
        </button>
      </div>
    </div>

    <p v-if="statusMsg" class="planner-status" role="status">{{ statusMsg }}</p>

    <div class="planner-workspace">
      <aside class="glass planner-sidebar spotlight" aria-label="规划草稿列表">
        <p v-if="!plans.length" class="planner-empty-hint">还没有本地规划草稿，点击右上角「新建规划」开始。</p>
        <ul v-else class="planner-list">
          <li v-for="plan in plans" :key="plan.id">
            <button
              type="button"
              class="planner-list-item"
              :class="{ 'is-active': plan.id === activeId }"
              :aria-current="plan.id === activeId ? 'true' : undefined"
              @click="activeId = plan.id"
            >
              <span class="planner-list-title">{{ plan.title || '未命名行程' }}</span>
              <small class="planner-list-meta">{{ plan.destination || '待定目的地' }} · {{ plan.startDate }}</small>
            </button>
          </li>
        </ul>
      </aside>

      <article v-if="activePlan" v-reveal class="glass planner-editor spotlight">
        <div class="planner-editor-top">
          <h3>规划详情</h3>
          <button
            type="button"
            class="glass-chip planner-btn is-danger"
            aria-label="删除当前规划草稿"
            @click="deletePlan(activePlan.id)"
          >
            删除草稿
          </button>
        </div>

        <div class="form-row planner-row">
          <label class="planner-field-label">
            <span>行程名称</span>
            <input v-model="activePlan.title" class="field" maxlength="120" placeholder="例如：秋季京都漫步" />
          </label>
          <label class="planner-field-label">
            <span>目的地 / 城市</span>
            <input v-model="activePlan.destination" class="field" maxlength="120" placeholder="城市或地区" />
          </label>
        </div>

        <div class="form-row planner-row">
          <DatePicker v-model="activePlan.startDate" class="field is-compact" label="出发日期" />
          <DatePicker v-model="activePlan.endDate" class="field is-compact" label="返程日期" />
          <label class="planner-field-label">
            <span>预算参考<template v-if="activePlan.budget.trim()"> · 已填</template><template v-else> · 未填</template></span>
            <input v-model="activePlan.budget" class="field" maxlength="60" placeholder="例如：¥3,000" />
          </label>
        </div>

        <div class="planner-budget-summary">
          <span>已排日程：¥{{ totalScheduledCost.toFixed(0) }}</span>
          <span :class="{ 'is-over': remainingBudget < 0 }">
            {{ remainingBudget >= 0 ? `剩余预算：¥${remainingBudget.toFixed(0)}` : `超出预算：¥${Math.abs(remainingBudget).toFixed(0)}` }}
          </span>
          <button type="button" class="glass-chip planner-btn" @click="exportShareCard">导出分享卡</button>
        </div>

        <label class="planner-field-label">
          <span>总体备忘</span>
          <textarea v-model="activePlan.notes" class="field planner-textarea" rows="2" maxlength="1000" placeholder="交通、住宿或整体节奏想法…" />
        </label>

        <div class="planner-section">
          <div class="planner-section-head">
            <h4>每日安排 ({{ activePlan.days.length }})</h4>
            <div class="planner-section-actions">
              <button type="button" class="glass-chip planner-btn" @click="generateDays">按日期补全</button>
              <button type="button" class="glass-chip planner-btn" @click="addDay">+ 添加一天</button>
            </div>
          </div>

          <p v-if="!activePlan.days.length" class="planner-empty-hint">暂无每日安排，可点击「按日期补全」或「添加一天」。</p>
          <div v-for="(day, index) in activePlan.days" :key="day.id" class="glass planner-day-card">
            <div class="form-row planner-row">
              <DatePicker v-model="day.date" class="field is-compact" :label="`第 ${index + 1} 天日期`" />
              <label class="planner-field-label">
                <span>当日主题</span>
                <input v-model="day.title" class="field" maxlength="80" placeholder="当日主题或区域" />
              </label>
              <button
                type="button"
                class="glass-chip planner-btn"
                :aria-label="`移除第 ${index + 1} 天`"
                @click="removeDay(index)"
              >
                移除
              </button>
            </div>
            <label class="planner-field-label">
              <span>行程安排</span>
              <textarea v-model="day.items" class="field planner-textarea" rows="2" maxlength="1000" placeholder="上午 / 下午 / 晚上想去的地方…" />
            </label>
            <label class="planner-field-label">
              <span>备注</span>
              <input v-model="day.note" class="field" maxlength="240" placeholder="交通或预约提醒" />
            </label>
          </div>
        </div>

        <div class="planner-section">
          <div class="planner-section-head">
            <h4>日程明细与预算 ({{ scheduleItems.length }})</h4>
          </div>
          <form class="form-row planner-row" @submit.prevent="addScheduleItem">
            <input v-model.number="newScheduleDay" type="number" min="1" class="field is-compact" aria-label="第几天" placeholder="天数" />
            <input v-model="newScheduleTitle" class="field" maxlength="120" aria-label="日程项目" placeholder="日程项目，如：西湖游船" />
            <input v-model="newScheduleCost" type="number" min="0" step="1" class="field is-compact" aria-label="预估费用" placeholder="费用(¥)" />
            <button type="submit" class="glass-chip planner-btn">添加日程</button>
          </form>
          <ul v-if="scheduleItems.length" class="planner-checklist">
            <li v-for="item in scheduleItems" :key="item.id" class="planner-check-item">
              <span>第 {{ item.day }} 天 · {{ item.title }} · ¥{{ item.cost.toFixed(0) }}</span>
              <button type="button" class="glass-chip planner-btn" @click="removeScheduleItem(item.id)">移除</button>
            </li>
          </ul>
        </div>

        <div class="planner-section">
          <div class="planner-section-head">
            <h4>行前清单 ({{ checklistProgress.done }} / {{ checklistProgress.total }})</h4>
          </div>
          <form class="form-row planner-row" @submit.prevent="addChecklistItem">
            <input
              v-model="newCheckText"
              class="field"
              maxlength="160"
              placeholder="添加行前准备事项，如：证件、充电宝…"
              aria-label="新行前准备事项"
            />
            <button type="submit" class="glass-chip planner-btn">添加</button>
          </form>
          <ul v-if="activePlan.checklist.length" class="planner-checklist">
            <li v-for="(item, index) in activePlan.checklist" :key="item.id" class="planner-check-item">
              <label class="planner-check-label">
                <input v-model="item.done" type="checkbox" :aria-label="`完成 ${item.text}`" />
                <span :class="{ 'is-done': item.done }">{{ item.text }}</span>
              </label>
              <button
                type="button"
                class="glass-chip planner-btn"
                :aria-label="`移除 ${item.text}`"
                @click="removeChecklistItem(index)"
              >
                移除
              </button>
            </li>
          </ul>
        </div>
      </article>

      <div v-else class="glass planner-editor planner-empty-state">
        <p>选择左侧草稿或新建一个行程规划。</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.planner-root {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.planner-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.planner-head h2 {
  margin: 0;
  font-size: 1.25rem;
}

.planner-sub {
  margin: 4px 0 0;
  font-size: 0.85rem;
  opacity: 0.72;
}

.planner-head-actions,
.planner-section-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.planner-status {
  margin: 0;
  font-size: 0.85rem;
  color: #a5b4fc;
}

.planner-workspace {
  display: grid;
  grid-template-columns: minmax(220px, 280px) minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}

.planner-sidebar,
.planner-editor {
  padding: 18px;
  border-radius: 18px;
}

.planner-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.planner-list-item {
  width: 100%;
  text-align: left;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: transparent;
  color: inherit;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
  transition: border-color 0.2s ease, background-color 0.2s ease;
}

.planner-list-item:hover,
.planner-list-item.is-active {
  border-color: rgba(129, 140, 248, 0.55);
  background: rgba(255, 255, 255, 0.05);
}

.planner-list-item:focus-visible,
.planner-btn:focus-visible {
  outline: 2px solid #818cf8;
  outline-offset: 2px;
}

.planner-list-title {
  font-weight: 600;
  font-size: 0.95rem;
}

.planner-list-meta {
  font-size: 0.78rem;
  opacity: 0.7;
}

.planner-editor {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.planner-editor-top,
.planner-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.planner-editor-top h3,
.planner-section-head h4 {
  margin: 0;
}

.planner-row {
  gap: 10px;
  flex-wrap: wrap;
}

.planner-field-label {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1 1 180px;
  font-size: 0.85rem;
}

.planner-textarea {
  resize: vertical;
  min-height: 60px;
}

.planner-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 8px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}

.planner-day-card {
  padding: 12px;
  border-radius: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.planner-checklist {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.planner-check-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.planner-check-label {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}

.planner-check-label .is-done {
  text-decoration: line-through;
  opacity: 0.55;
}

.planner-btn {
  padding: 6px 12px;
  font-size: 0.84rem;
  cursor: pointer;
  color: inherit;
}

.planner-btn.is-primary {
  border-color: rgba(129, 140, 248, 0.6);
}

.planner-btn.is-danger {
  border-color: rgba(248, 113, 113, 0.45);
}

.planner-empty-hint,
.planner-empty-state {
  margin: 0;
  font-size: 0.88rem;
  opacity: 0.72;
}

@media (max-width: 768px) {
  .planner-workspace {
    grid-template-columns: 1fr;
  }
}
</style>
