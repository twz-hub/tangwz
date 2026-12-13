<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'
import { createVisitorAchievementState, visitorAchievementBadges, type VisitorAchievementCategory, type VisitorAchievementState } from '@/nest/visitor-achievements'
import { visitorAchievementCategorySummary, visitorAchievementGoals, visitorAchievementSnapshots, type VisitorAchievementGoalOrder } from '@/nest/visitor-achievement-guide'

const props = defineProps<{ state: VisitorAchievementState; storageAvailable: boolean }>()
const id = useId()
const selectedCategory = ref<'all' | VisitorAchievementCategory>('all')
const selectedView = ref<'earned' | 'goals'>('earned')
const badgeCatalog = visitorAchievementBadges(createVisitorAchievementState())
const snapshots = computed(() => visitorAchievementSnapshots(props.state))
const summaries = computed(() => ({
  all: visitorAchievementCategorySummary(snapshots.value),
  objects: visitorAchievementCategorySummary(snapshots.value, 'objects'),
  activities: visitorAchievementCategorySummary(snapshots.value, 'activities'),
}))
const categoryLabel = computed(() => selectedCategory.value === 'all' ? '全部分类' : labelForCategory(selectedCategory.value))
const categorySummary = computed(() => summaries.value[selectedCategory.value])
const earnedBadges = computed(() => snapshots.value.filter(snapshot => snapshot.unlocked).map(snapshot => ({
  ...snapshot,
  description: badgeCatalog.find(badge => badge.id === snapshot.id)!.description,
})))
const goalOrder = ref<VisitorAchievementGoalOrder>('catalog')
const visibleEarnedBadges = computed(() => earnedBadges.value.filter(badge => selectedCategory.value === 'all' || badge.category === selectedCategory.value))
const categories = ['all', ...new Set(badgeCatalog.map(badge => badge.category))] as const
const categoryFilters = computed(() => categories.map(category => {
  const earnedView = selectedView.value === 'earned'
  const label = category === 'all' ? (earnedView ? '全部已获得' : '全部建议') : labelForCategory(category)
  const { earned, total, pending } = summaries.value[category]
  const count = earnedView ? `${earned}/${total}` : String(pending)
  const ariaLabel = earnedView ? `${label}，已获得 ${count} 枚` : `${label}，待完成 ${count} 条建议`
  return { category, label, count, ariaLabel }
}))
const visibleGoals = computed(() => visitorAchievementGoals(props.state, selectedCategory.value, goalOrder.value))
const visibleCountLabel = computed(() => selectedView.value === 'earned'
  ? `当前显示 ${visibleEarnedBadges.value.length} 枚已获得徽章`
  : `当前显示 ${visibleGoals.value.length} 条待完成建议`)
const noGoalsMessage = computed(() => !summaries.value.all.pending
  ? '当前没有待完成建议；本机徽章已全部获得。'
  : '当前分类没有待完成建议；该分类徽章已全部获得，其他分类仍有待完成建议。')
const noEarnedMessage = computed(() => selectedCategory.value === 'all'
  ? '还没有获得徽章，完成小窝里的真实互动后会在这里看到记录。'
  : '当前分类还没有获得徽章；可切换分类查看其他记录或待完成建议。')
watch(
  () => snapshots.value.flatMap(snapshot => snapshot.conditions.map(condition => Number(condition.completed))).join(''),
  (current, previous) => {
    selectedCategory.value = 'all'
    if (!current.includes('1') && previous !== current) {
      selectedView.value = 'earned'
      goalOrder.value = 'catalog'
    }
  },
)

function containGameplayKey(event: KeyboardEvent): void {
  if (event.key !== 'Escape' && event.key !== 'Tab') event.stopPropagation()
}

const icons = {
  'first-pet': 'M8.5 11c1.1 0 2-1.6 2-3.5S9.6 4 8.5 4s-2 1.6-2 3.5S7.4 11 8.5 11m7 0c1.1 0 2-1.6 2-3.5S16.6 4 15.5 4s-2 1.6-2 3.5 0.9 3.5 2 3.5M4.5 15c1.1 0 2-1.1 2-2.5S5.6 10 4.5 10s-2 1.1-2 2.5S3.4 15 4.5 15m15 0c1.1 0 2-1.1 2-2.5S20.6 10 19.5 10s-2 1.1-2 2.5.9 2.5 2 2.5M12 12c-2.3 0-3.3 2.4-5 4-1.6 1.5-.6 5 1.7 5 1.2 0 2.1-.6 3.3-.6s2.1.6 3.3.6c2.3 0 3.3-3.5 1.7-5-1.7-1.6-2.7-4-5-4',
  'room-explorer': 'm12 3 10 9h-3v9h-5v-6h-4v6H5v-9H2zm0 2.7L7 10.2V19h1v-6h8v6h1v-8.8z',
  'memory-winner': 'M3 3h8v8H3zm2 2v4h4V5zm8-2h8v8h-8zm2 2v4h4V5zM3 13h8v8H3zm2 2v4h4v-4zm14-2 2 2-5 6-3-3 1.5-1.5 1.4 1.4z',
  'first-photo': 'M9 3 7 6H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3l-2-3zm3 5a5 5 0 1 1 0 10 5 5 0 0 1 0-10m0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  'object-collector': 'M3 3h8v8H3zm2 2v4h4V5zm8-2h8v8h-8zm2 2v4h4V5zM3 13h8v8H3zm2 2v4h4v-4zm10-2h2v3h3v2h-3v3h-2v-3h-3v-2h3z',
  'visit-trifecta': 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m-1 15-4-4 1.4-1.4L11 14.2l5.6-5.6L18 10z',
} as const

// Fixed catalog artwork, not a progress display: every plate is identical in both views.
const badgePlates = {
  'first-pet': {
    number: '01', caption: '掌印与软垫',
    engraving: 'M8 74q12-9 28 0m-26 5q11-5 24 0M12 52q-6-10 1-13 6 0 6 9m2 3q2-12 8-10 5 4-2 12m-12 4q8-10 15 0t-15 0M113 46l16-5m-15 11 19 1m-21 6 15 9M24 94q48 10 96 0l-7 8H31z',
  },
  'room-explorer': {
    number: '02', caption: '门廊与小窗',
    engraving: 'M9 78V33l13-10 13 10v45M15 78V39h14v39m-11-18h2M111 32h23v34h-23zm11 0v34m-11-17h23M107 74h29M38 94h68m-61 7h54M26 86h13m66 0h13',
  },
  'memory-winner': {
    number: '03', caption: '成对的纸牌',
    engraving: 'm8 36 20-7 10 36-20 7zm8 4 9-3 6 22-9 3zm6 6-3 7 6 3 3-7zm84-11 20 7-10 36-20-7zm4 9 9 3-6 22-9-3zm1 6-3 7 6 3 3-7M38 96l8-5 8 5-8 5zm52 0 8-5 8 5-8 5zM58 96h28',
  },
  'first-photo': {
    number: '04', caption: '取景框外的山',
    engraving: 'M9 49V28h24M111 28h24v21M9 66v19h24m78 0h24V66M14 75l9-15 12 15m74-6 9-13 13 19M23 39v9m-4-4h8m96-8v10m-5-5h10M36 97l15-9 14 9 15-6 27 6',
  },
  'object-collector': {
    number: '05', caption: '屋里的风物',
    engraving: 'M9 32h22v13H9zm22 3h4v7h-4M7 49h28M111 27h23v27l-8-7-5 7-10-7zm11 0v17M11 63h22v18H11zm4 14 6-7 8 7M111 67q11-15 23 0m-23 0q1 16 12 15 12-1 11-15m-22 0 20 9m-18-15 17 20M43 99q-5-10 4-15-1 8 5 9 5-5 4-8 10 12-2 16m35-6q1-12 12-8t2 13q-13 5-14-5m2-4 14 8m-11-13 7 15',
  },
  'visit-trifecta': {
    number: '06', caption: '三叶与结带',
    engraving: 'M31 83Q11 63 17 31m0 14q-12-2-9-13 11 1 9 13m0 15q-13 0-12-12 11-1 12 12m5 14Q9 78 7 66q10-4 15 8m0-16q13-4 10-16-12 1-10 16m8 15q12-6 8-16-11 3-8 16M113 83q20-20 14-52m0 14q12-2 9-13-11 1-9 13m0 15q13 0 12-12-11-1-12 12m-5 14q13 4 15-8-10-4-15 8m0-16q-13-4-10-16 12 1 10 16m-8 15q-12-6-8-16 11 3 8 16M57 96q-14-13-18-2t18 2q14-13 18-2t-18 2m0 0 8 8m-8-8-8 8M82 96h22',
  },
} satisfies Record<keyof typeof icons, { number: string; caption: string; engraving: string }>

// Six fixed die-cut outlines; each visual frame remains catalog-specific.
const badgeFrames = {
  'first-pet': 'M32 2C48 2 60 14 60 30S48 58 32 58 4 46 4 30 16 2 32 2Z',
  'room-explorer': 'M5 57V24L32 2l27 22v33H5Z',
  'memory-winner': 'M12 3h40l9 27-9 27H12L3 30Z',
  'first-photo': 'M8 3h48v54H8Z M3 12v36m58-36v36',
  'object-collector': 'M32 1 61 16v28L32 59 3 44V16Z',
  'visit-trifecta': 'M32 1 42 7l12 1 3 12 6 10-6 10-3 12-12 1-10 6-10-6-12-1-3-12-6-10 6-10L10 8l12-1Z',
} satisfies Record<keyof typeof icons, string>

function labelForCategory(category: VisitorAchievementCategory): string {
  return category === 'objects' ? '物件互动' : '游戏与拍照'
}

onBeforeUnmount(() => {
  selectedCategory.value = 'all'
  selectedView.value = 'earned'
})
</script>

<template>
  <section class="achievement-wall" :aria-labelledby="`${id}-title`" @keydown="containGameplayKey" @keyup="containGameplayKey">
    <h2 :id="`${id}-title`">本机探访徽章</h2>
    <p class="storage" role="status">
      {{ storageAvailable ? '进度保留在此浏览器本机；本图鉴只读，不会上传或更改进度。' : '浏览器存储不可用：进度仅在当前页面内存中保留；本图鉴不会上传或更改进度。' }}
    </p>
    <p class="local-note">徽章与待完成建议只根据现有本机进度生成；本机记录不表示完成时间、访客身份或当前探访证明，也不记录姓名、文字、私密书页或照片内容，不会增加奖励。</p>
    <p class="earned-count" role="status" aria-live="polite" aria-atomic="true">已获得 {{ earnedBadges.length }} 枚徽章。</p>
    <p class="local-note" aria-label="徽章分类进度总览">
      分类进度：物件互动已获得 {{ summaries.objects.earned }}/{{ summaries.objects.total }} 枚，游戏与拍照已获得 {{ summaries.activities.earned }}/{{ summaries.activities.total }} 枚；分类完成不等于全部徽章完成。
    </p>
    <p v-if="selectedView === 'earned'" class="next-goal" role="status">
      {{ visibleGoals.length ? `下一步建议：${visibleGoals[0]!.title}。${visibleGoals[0]!.guidance}` : noGoalsMessage }}
    </p>

    <div class="view-filter" role="group" aria-label="选择徽章列表" :aria-describedby="`${id}-view-boundary`">
      <button type="button" :aria-pressed="selectedView === 'earned'" :aria-label="`已获得，共 ${summaries.all.earned} 枚（全部分类）`"
        @click="selectedView = 'earned'; selectedCategory = 'all'">已获得，共 {{ summaries.all.earned }} 枚（全部分类）</button>
      <button type="button" :aria-pressed="selectedView === 'goals'" :aria-label="`待完成建议，共 ${summaries.all.pending} 条（全部分类）`"
        @click="selectedView = 'goals'; selectedCategory = 'all'">待完成建议，共 {{ summaries.all.pending }} 条（全部分类）</button>
    </div>

    <div class="filters" role="group" :aria-label="selectedView === 'earned' ? '筛选已获得的徽章' : '筛选待完成建议'" :aria-describedby="`${id}-view-boundary`">
      <button
        v-for="filter in categoryFilters"
        :key="filter.category"
        type="button"
        :aria-pressed="selectedCategory === filter.category"
        :aria-label="filter.ariaLabel"
        @click="selectedCategory = filter.category"
      >{{ filter.label }} <span class="filter-count" aria-hidden="true">{{ filter.count }}</span></button>
    </div>
    <div v-if="selectedView === 'goals' && visibleGoals.length > 1" class="filters" role="group" aria-label="建议排序" :aria-describedby="`${id}-view-boundary`">
      <button type="button" :aria-pressed="goalOrder === 'catalog'" @click="goalOrder = 'catalog'">图鉴顺序</button>
      <button type="button" :aria-pressed="goalOrder === 'closest'" @click="goalOrder = 'closest'">剩余条件少的优先</button>
    </div>
    <p :id="`${id}-view-boundary`" class="local-note" data-achievement-view-boundary>
      {{ selectedView === 'earned' ? '已获得列表仅供查看，不代表本次探访完成。' : '待完成建议只根据已有本机记录生成，不是强制任务，也不会自动记账。' }}
    </p>
    <p :id="`${id}-visible-count`" class="local-note" aria-live="polite" aria-atomic="true" data-achievement-visible-count>{{ categoryLabel }} · {{ visibleCountLabel }}</p>

    <p class="local-note" aria-live="polite" aria-label="当前分类徽章摘要">
      {{ categoryLabel }}：共 {{ categorySummary.total }} 枚，已获得 {{ categorySummary.earned }} 枚，待完成 {{ categorySummary.pending }} 枚。{{ categorySummary.completionSummary }}
    </p>
    <p v-if="categorySummary.explorationSummary" class="local-note" aria-label="探索条件说明">{{ categorySummary.explorationSummary }}</p>

    <p v-if="selectedView === 'earned' && !visibleEarnedBadges.length" class="empty" role="status" :aria-describedby="`${id}-visible-count`">{{ noEarnedMessage }}</p>
    <ul v-else-if="selectedView === 'earned'" class="badges" aria-label="已获得的本机探访徽章" :aria-describedby="`${id}-visible-count`">
      <li v-for="badge in visibleEarnedBadges" :key="badge.id" class="badge">
        <div class="badge-copy">
          <div class="badge-heading">
            <div class="badge-plate" :class="`plate-${badge.id}`" aria-hidden="true">
              <span class="plate-number">{{ badgePlates[badge.id].number }}</span>
              <svg class="plate-engraving" viewBox="0 0 144 112" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                <path :d="badgePlates[badge.id].engraving" />
              </svg>
              <span class="plate-caption">{{ badgePlates[badge.id].caption }}</span>
            </div>
            <svg class="badge-emblem" viewBox="0 0 64 76" width="72" height="84" fill="currentColor" fill-rule="evenodd" aria-hidden="true" focusable="false">
              <path class="badge-glyph" :d="icons[badge.id]" transform="translate(17 15) scale(1.25)" />
              <path class="badge-frame" :d="badgeFrames[badge.id]" fill="none" stroke="currentColor" />
              <path class="badge-ribbon" d="m17 51-4 20 10-4 7 6 3-17m14-5 4 20-10-4-7 6-3-17" fill="none" stroke="currentColor" stroke-linejoin="round" />
              <circle class="badge-ring" cx="32" cy="30" r="27" fill="none" stroke="currentColor" />
              <circle class="badge-inset" cx="32" cy="30" r="23" fill="none" stroke="currentColor" />
            </svg>
            <h3 :id="`${id}-earned-${badge.id}`">{{ badge.title }}</h3>
            <span class="badge-state">已获得 · 本机记录</span>
          </div>
          <details class="conditions">
            <summary>{{ badge.title }}：查看本机记录条件 · <span class="condition-summary">{{ badge.conditionSummary }} {{ badge.unlocked ? '徽章已获得' : badge.remainingSummary }}</span></summary>
            <p>{{ badge.description }}</p>
            <p :id="`${id}-earned-${badge.id}-requirement`">{{ badge.requirement }}</p>
            <dl v-if="badge.remainingConditions.length" aria-label="尚需条件" :aria-describedby="`${id}-earned-${badge.id}`">
              <div v-for="condition in badge.remainingConditions" :key="condition.id" class="condition">
                <dt>{{ condition.label }}</dt>
                <dd>{{ badge.id === 'room-explorer' ? '可选物件' : '必需条件' }}</dd>
              </div>
            </dl>
            <p>以下仅展示已有本机记录；不包含完成时间、访客身份或当前探访证明。展开或查看不会完成互动。</p>
            <dl :aria-labelledby="`${id}-earned-${badge.id}`" :aria-describedby="`${id}-earned-${badge.id}-requirement`">
              <div v-for="condition in badge.conditions" :key="condition.id" class="condition">
                <dt>{{ condition.label }}</dt>
                <dd>{{ condition.completed ? '已有本机记录' : badge.id === 'room-explorer' ? '尚无本机记录 · 探访门槛已满足，此项可选' : '尚无本机记录' }}</dd>
              </div>
            </dl>
          </details>
        </div>
      </li>
    </ul>
    <template v-else>
      <p v-if="!visibleGoals.length" class="empty" role="status" :aria-describedby="`${id}-visible-count`">{{ noGoalsMessage }}</p>
      <ul v-else class="goals" aria-label="依据本机进度生成的待完成建议" :aria-describedby="`${id}-visible-count`">
        <li v-for="goal in visibleGoals" :key="goal.id" class="goal">
          <div class="badge-heading">
            <div class="badge-plate" :class="`plate-${goal.id}`" aria-hidden="true">
              <span class="plate-number">{{ badgePlates[goal.id].number }}</span>
              <svg class="plate-engraving" viewBox="0 0 144 112" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                <path :d="badgePlates[goal.id].engraving" />
              </svg>
              <span class="plate-caption">{{ badgePlates[goal.id].caption }}</span>
            </div>
            <svg class="badge-emblem" viewBox="0 0 64 76" width="72" height="84" fill="currentColor" fill-rule="evenodd" aria-hidden="true" focusable="false">
              <path class="badge-glyph" :d="icons[goal.id]" transform="translate(17 15) scale(1.25)" />
              <path class="badge-frame" :d="badgeFrames[goal.id]" fill="none" stroke="currentColor" />
              <path class="badge-ribbon" d="m17 51-4 20 10-4 7 6 3-17m14-5 4 20-10-4-7 6-3-17" fill="none" stroke="currentColor" stroke-linejoin="round" />
              <circle class="badge-ring" cx="32" cy="30" r="27" fill="none" stroke="currentColor" />
              <circle class="badge-inset" cx="32" cy="30" r="23" fill="none" stroke="currentColor" />
            </svg>
            <h3 :id="`${id}-goal-${goal.id}`">{{ goal.title }}</h3>
            <span class="badge-state">待完成 · 自选建议</span>
          </div>
          <details class="conditions">
            <summary>{{ goal.title }}：查看完成条件 · <span class="condition-summary">{{ goal.conditionSummary }} <span :id="`${id}-goal-${goal.id}-remaining`">{{ goal.remainingSummary }}</span></span></summary>
            <p>{{ goal.guidance }}</p>
            <p :id="`${id}-goal-${goal.id}-requirement`">{{ goal.requirement }}</p>
            <dl v-if="goal.remainingConditions.length" aria-label="尚需条件" :aria-describedby="`${id}-goal-${goal.id} ${id}-goal-${goal.id}-remaining`">
              <div v-for="condition in goal.remainingConditions" :key="condition.id" class="condition">
                <dt>{{ condition.label }}</dt>
                <dd>{{ goal.id === 'room-explorer' ? '可选物件' : '必需条件' }}</dd>
              </div>
            </dl>
            <p>以下仅展示已有本机记录；不包含完成时间、访客身份或当前探访证明。展开或查看不会完成互动。</p>
            <dl :aria-labelledby="`${id}-goal-${goal.id}`" :aria-describedby="`${id}-goal-${goal.id}-requirement`">
              <div v-for="condition in goal.conditions" :key="condition.id" class="condition">
                <dt>{{ condition.label }}</dt>
                <dd>{{ condition.completed ? '已有完成记录' : '尚无完成记录' }}</dd>
              </div>
            </dl>
          </details>
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.achievement-wall { min-width: 0; color: #fff; font-size: 14px; line-height: 1.6; overflow-wrap: anywhere; }
.achievement-wall > h2 { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.achievement-wall > h2::before, .achievement-wall > h2::after { content: ''; height: 1px; flex: 1; background: linear-gradient(90deg, transparent, #ffffff70); }
.achievement-wall > h2::after { transform: scaleX(-1); }
.achievement-wall .badges, .achievement-wall .goals { position: relative; gap: 18px; margin: 22px 0; padding: 18px 14px; border: 1px solid #ffffff35; border-radius: 12px 12px 5px 5px; background: linear-gradient(180deg, #ffffff08, #ffffff02 34%, #0000000b); box-shadow: inset 0 1px 0 #ffffff18, 0 10px 30px #00000013; }
.badges::before, .goals::before { content: ''; position: absolute; inset: 5px; pointer-events: none; border: 1px solid #ffffff15; border-radius: 8px 8px 3px 3px; }
.badges::after, .goals::after { content: ''; position: absolute; top: -1px; left: 14px; right: 14px; height: 3px; background: repeating-linear-gradient(90deg, #ffffff48 0 2px, transparent 2px 8px); opacity: .55; }
.badge, .goal { position: relative; min-width: 0; overflow: hidden; padding: 10px 10px 0; border: 1px solid #ffffff50; border-radius: 16px 16px 6px 6px; }
.badge::before, .goal::before { content: ''; position: absolute; z-index: 1; top: 0; right: 0; width: 18px; height: 18px; background: linear-gradient(225deg, #ffffff18 0 48%, #ffffff35 49% 52%, transparent 53%); pointer-events: none; }
.badge::after, .goal::after { content: ''; position: absolute; top: 0; bottom: 0; left: 0; width: 3px; background: linear-gradient(180deg, #ffffff70, #ffffff10 70%, transparent); }
.badge-plate { position: relative; display: grid; place-items: center; width: 100%; min-height: 98px; overflow: hidden; border: 1px solid #ffffff35; border-radius: 5px; color: #fff; background: linear-gradient(145deg, #ffffff0d, #00000013); box-shadow: inset 0 1px 0 #ffffff20, inset 0 -12px 20px #ffffff04; }
.badge-plate::before, .badge-plate::after { content: ''; position: absolute; left: 8px; right: 8px; height: 1px; background: #ffffff20; }
.badge-plate::before { top: 7px; }
.badge-plate::after { bottom: 7px; }
.plate-number { position: absolute; z-index: 1; top: 9px; left: 11px; color: #ffffffa8; font-size: 10px; font-variant-numeric: tabular-nums; letter-spacing: .18em; }
.plate-caption { position: absolute; z-index: 1; right: 9px; bottom: 8px; color: #ffffffb8; font-size: 10px; letter-spacing: .12em; writing-mode: vertical-rl; }
.plate-engraving { position: absolute; inset: 0 6px; width: calc(100% - 12px); height: 100%; color: #ffffff80; opacity: .9; }
.plate-first-pet { background-image: radial-gradient(ellipse at 50% 70%, #ffffff0d, transparent 46%), linear-gradient(145deg, #ffffff0d, #00000013); }
.plate-room-explorer { background-image: linear-gradient(90deg, #ffffff08 1px, transparent 1px), linear-gradient(145deg, #ffffff0d, #00000013); background-size: 14px 100%, auto; }
.plate-memory-winner { background-image: repeating-linear-gradient(135deg, #ffffff05 0 1px, transparent 1px 8px), linear-gradient(145deg, #ffffff0d, #00000013); }
.plate-first-photo { background-image: radial-gradient(ellipse at 50% 55%, #ffffff0b, transparent 45%), linear-gradient(145deg, #ffffff0d, #00000013); }
.plate-object-collector { background-image: repeating-linear-gradient(90deg, transparent 0 18px, #ffffff08 18px 19px), repeating-linear-gradient(0deg, transparent 0 17px, #ffffff08 17px 18px), linear-gradient(145deg, #ffffff0d, #00000013); }
.plate-visit-trifecta { background-image: radial-gradient(ellipse at 50% 55%, #ffffff0b, transparent 40%), linear-gradient(145deg, #ffffff0d, #00000013); }
h2 { margin: 0 0 8px; font-size: 18px; font-weight: 550; }
.storage, .earned-count, .empty, .local-note, .next-goal { margin: 8px 0; color: #e0e8df; }
.local-note, .next-goal { font-size: 13px; }
.view-filter, .filters { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
.view-filter button[aria-pressed='true'], .filters button[aria-pressed='true'] { outline: 2px solid #fff; outline-offset: 1px; }
.filters .filter-count { color: #d3e0d8; font-size: 12px; font-variant-numeric: tabular-nums; }
.badges, .goals { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); align-items: start; gap: 16px; margin: 20px 0; padding: 0; list-style: none; }
.badge, .goal { min-width: 0; padding: 16px 12px 0; border: 1px solid #ffffff50; border-radius: 16px 16px 6px 6px; }
.badge { background: linear-gradient(160deg, #ffffff10, transparent 65%); box-shadow: inset 0 1px 0 #ffffff30; }
.goal { border-style: dashed; border-color: #ffffff38; }
.badge-heading { display: grid; justify-items: center; gap: 8px; padding-bottom: 14px; text-align: center; }
.badge-heading .badge-emblem { display: block; width: 72px; height: 84px; max-width: 100%; color: #fff; overflow: visible; }
.badge .badge-emblem { filter: drop-shadow(0 3px 4px #00000030); }
.badge-frame { stroke-width: 1.5; stroke-linejoin: round; }
.goal .badge-frame { stroke-dasharray: 2 3; }
.badge-emblem .badge-ring { opacity: .3; }
.badge-ring { stroke-width: 1.5; }
.badge-inset { stroke-width: 0.75; opacity: 0.5; }
.badge .badge-ring { fill: #ffffff0d; }
.badge-ribbon { stroke-width: 1.5; }
.goal .badge-ring { stroke-dasharray: 3 4; }
.goal .badge-inset { opacity: 0.25; }
.goal .badge-ribbon { opacity: 0.45; }
.badge-state { font-size: 12px; line-height: 1.5; letter-spacing: 0.04em; }
.badge .badge-state { padding: 3px 8px; border: 1px solid #ffffff60; border-radius: 20px; background: #ffffff12; }
.goal .badge-state { color: #e0e8df; padding: 4px 0; }
h3 { min-width: 0; margin: 0; font-size: 16px; font-weight: 550; line-height: 1.45; text-wrap: balance; }
@media (max-width: 380px) {
  .badges, .goals { gap: 12px; }
  .badge, .goal { padding-inline: 10px; }
}
.badge-copy p, .goal p { margin: 4px 0 0; color: #e0e8df; }
.condition-summary { display: block; margin-top: 4px; font-size: 13px; color: #e0e8df; }
.conditions { margin-top: 0; border-top: 1px solid #ffffff26; }
.conditions summary { min-height: 44px; padding: 10px 0; cursor: pointer; font-size: 13px; }
.conditions[open] { padding-bottom: 12px; }
.conditions[open] summary { margin-bottom: 8px; border-bottom: 1px solid #ffffff26; }
.conditions summary:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
.conditions > p { margin: 4px 0; color: #e0e8df; font-size: 13px; }
.conditions dl { display: grid; gap: 4px; margin: 6px 0 0; }
.condition { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; padding: 4px 0; border-bottom: 1px solid #ffffff20; }
.condition dt, .condition dd { margin: 0; }
.condition dd { color: #d3e0d8; }
button { min-width: 44px; min-height: 44px; max-width: 100%; padding: 8px 12px; border: 1px solid #ffffff50; border-radius: 6px; background: transparent; color: #fff; font: inherit; cursor: pointer; touch-action: manipulation; overflow-wrap: anywhere; }
button:hover { background: #ffffff12; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
</style>
