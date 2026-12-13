<script setup lang="ts">
import { computed, useId } from 'vue'
import { catGrowthMilestones, catGrowthNextStageGuide, catGrowthVisitSummary, type CatGrowthMilestone, type CatGrowthState } from '@/nest/cat-growth'

// Inline read-only view. The page owns the visit controller and its disposal;
// opening/closing this panel must not create progress or restart the visit.
const props = withDefaults(defineProps<{ state: CatGrowthState; active?: boolean }>(), { active: true })
const headingId = useId()
const summary = computed(() => catGrowthVisitSummary(props.state))
const experiencedLabels = computed(() => summary.value.conditions.filter(condition => condition.completed).map(condition => condition.label))
const milestones = computed(() => catGrowthMilestones(props.state))
const experiencedStageCount = computed(() => milestones.value.filter(item => item.unlocked).length)
const nextStage = computed(() => catGrowthNextStageGuide(props.state))
const stageRows = computed(() => milestones.value.map(item => ({
  item,
  status: item.unlocked ? 'done' : item.id === nextStage.value.stage?.id ? 'next' : 'later',
} as const)))
const stageLabels = { done: '已体验', next: '下一阶段', later: '后续阶段' }
// 麦麦探头、拖着线尾的毛线球、蜷尾小憩。
const stageArt = {
  hello: 'M3 11 3.5 3 9 6Q12 5 15 6L20.5 3 21 11C23 18 18 21 12 21S1 18 3 11Z M8 11v1m8-1v1 M10.5 15Q12 17 13.5 15 M1.5 13l3 .5M2 17l2.5-1M22.5 13l-3 .5M22 17l-2.5-1',
  playmate: 'M18 11a8 8 0 1 1-16 0 8 8 0 1 1 16 0Z M3 7Q11 6 16 16M2 11Q9 10 13 18 M9 3Q16 7 18 12M5 17l3-5 M9 19l2-4 M14 18C14 23 23 22 22 17Q21 14 20 16',
  companion: 'M5 17C-1 9 7 2 14 4C21 5 24 14 19 19Q16 22 9 21C4 21 3 17 7 17H14Q18 17 18 14 M7 17V8l3.5 2h3L17 8v7 M9 13q1 1.5 2 0m2 0q1 1.5 2 0',
} satisfies Record<CatGrowthMilestone['id'], string>
const nextStageSummary = computed(() => {
  const { stage, missingConditions } = nextStage.value
  if (!stage) return '本次阶段已全部体验'
  const remaining = missingConditions.map(condition => condition.label).join('、')
  return `下一阶段：${stage.title} · 已满足 ${stage.satisfiedConditions.length}/${stage.conditions.length} 项条件 · 还可体验：${remaining}${props.active ? '' : '（恢复场景后可继续）'}`
})
const current = computed(() => [...milestones.value].reverse().find(item => item.unlocked)?.title ?? '慢慢认识')
</script>

<template>
  <section class="cat-growth" :aria-labelledby="headingId" data-cat-growth>
    <h3 :id="headingId">和麦麦慢慢熟悉</h3>
    <p class="growth-status" role="status" aria-live="polite" aria-atomic="true">本次陪伴：{{ current }}{{ experiencedLabels.length ? ` · 已体验${experiencedLabels.join('、')}` : '' }}{{ active ? '' : ' · 场景暂不可互动，已有体验仍在；恢复后可以继续。' }}</p>
    <p :id="`${headingId}-stages`" data-cat-growth-stage-overview>本次阶段概览：已体验 {{ experiencedStageCount }}/{{ milestones.length }} 个阶段；这里只汇总本次访问状态，不新增进度，也不要求按顺序体验。</p>
    <p>只有场景里实际完成的摸摸、喂食、玩耍和完整翻牌胜局会留下体验。每种只需一次，没有倒计时，也不会因为离开而让麦麦难过。</p>
    <ol class="stage-rail" aria-label="本次陪伴阶段" :aria-describedby="`${headingId}-stages`">
      <li v-for="row in stageRows" :key="row.item.id" class="stage-card" :class="`stage-card--${row.status}`" :data-cat-growth-milestone="row.item.id" :data-stage-status="row.status">
        <details class="play-details stage-details" :data-cat-growth-comparison="row.item.id" :aria-labelledby="`${headingId}-${row.item.id}-title`">
          <summary :id="`${headingId}-${row.item.id}-title`">
            <svg class="stage-art" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path :d="stageArt[row.item.id]" /></svg>
            <span class="stage-content">
              <span class="stage-heading"><span class="stage-name">{{ row.item.title }}</span> · <span class="stage-state" :data-stage-state="row.status">{{ stageLabels[row.status] }}</span></span>
              <span class="stage-count"> · 已满足 {{ row.item.satisfiedConditions.length }}/{{ row.item.conditions.length }} 项条件</span>
              <span class="stage-cue"> · 逐项对照（体验顺序不限）</span>
            </span>
          </summary>
          <span class="milestone-description">{{ row.item.description }}</span>
          <p :id="`${headingId}-${row.item.id}-remaining`" :data-cat-growth-remaining="row.item.id">
            已满足 {{ row.item.satisfiedConditions.length }} 项：{{ row.item.satisfiedConditions.map(condition => condition.label).join('、') || '暂无' }}；
            <template v-if="row.item.missingConditions.length">{{ active ? '还可体验' : '恢复场景后还可体验' }} {{ row.item.missingConditions.length }} 项：{{ row.item.missingConditions.map(condition => condition.label).join('、') }}。</template>
            <template v-else>没有待补条件，无需重复体验。</template>
          </p>
          <ul class="condition-list" :aria-label="`${row.item.title}体验条件`" :aria-describedby="`${headingId}-${row.item.id}-remaining`">
            <li v-for="condition in row.item.conditions" :key="condition.id" :data-cat-growth-condition="condition.id">
              <span>{{ condition.label }} · {{ condition.completed ? '已完成' : '还可体验' }}</span>
              <span class="condition-guidance">{{ condition.guidance }}</span>
            </li>
          </ul>
        </details>
      </li>
    </ol>
    <section class="visit-summary" aria-label="本次访问体验摘要">
      <h4 :id="`${headingId}-experiences`">本次体验 · 已体验 {{ experiencedLabels.length }}/{{ summary.conditions.length }} 项</h4>
      <ul class="summary-list" :aria-labelledby="`${headingId}-experiences`">
        <li v-for="condition in summary.conditions" :key="condition.id" :data-cat-growth-summary="condition.id">
          {{ condition.label }} · {{ condition.completed ? '已体验' : '还可体验' }}
        </li>
      </ul>
      <details class="play-details">
        <summary>玩耍方式与记录 · {{ summary.conditions.find(condition => condition.id === 'play')?.completed ? '本次已体验，无需补玩' : '任选一种，不要求赢游戏' }}</summary>
        <p>毛线球、逗猫棒、完整翻牌胜局任选一种，就算体验过玩耍；不要求赢游戏。</p>
        <ul class="summary-list">
          <li v-for="alternative in summary.playAlternatives" :key="alternative.id" :data-cat-growth-play="alternative.id">
            {{ alternative.label }} · {{ alternative.occurred ? '本次已发生' : '本次未发生' }}
          </li>
        </ul>
      </details>
    </section>
    <details class="play-details" data-cat-growth-next>
      <summary>{{ nextStageSummary }}</summary>
      <template v-if="nextStage.stage">
        <p>已满足 {{ nextStage.stage.satisfiedConditions.length }} 项：{{ nextStage.stage.satisfiedConditions.map(condition => condition.label).join('、') || '暂无' }}；还余 {{ nextStage.missingConditions.length }} 项。</p>
        <p>按去重后的体验条件计算；玩耍任选一种，不要求赢游戏；三选一只计一项，不逐项必做，体验顺序不限。这里只提供指引，不会记录完成，也无需重复已满足的条件。</p>
        <ul class="summary-list" :aria-label="`「${nextStage.stage.title}」待补体验条件`">
          <li v-for="condition in nextStage.missingConditions" :key="condition.id" :data-cat-growth-missing="condition.id">
            {{ condition.label }} · {{ condition.guidance }}
          </li>
        </ul>
      </template>
      <p v-else>本次访问的三个阶段已全部体验，没有待补条件；可以自在相伴，无需重复互动或补玩游戏。</p>
    </details>
    <p class="growth-privacy">仅本次页面访问保留，不写入浏览器存储、不上传、不同步；刷新或离页后重置。房间装饰和既有猫咪记录仍按原来的方式保存。</p>
  </section>
</template>

<style scoped>
.cat-growth { min-width: 0; padding: 12px 0 4px; color: #fff; overflow-wrap: anywhere; }
h3 { margin: 0; font-size: 14px; font-weight: 600; }
p { margin: 8px 0 0; color: #e4e7ec; font-size: 12px; line-height: 1.7; }
.growth-status { color: #fff; }
.visit-summary { margin-top: 10px; padding: 8px 10px; border: 1px solid rgb(255 255 255 / 10%); border-radius: 10px; }
h4 { margin: 0; font-size: 12px; font-weight: 600; }
.summary-list { display: grid; gap: 2px; margin: 5px 0 0; padding-inline-start: 17px; }
.summary-list li { padding-inline-start: 0; }
.play-details { margin-top: 5px; font-size: 12px; line-height: 1.7; }
.play-details summary { width: fit-content; color: #e4e7ec; cursor: pointer; }
.play-details p { margin-top: 4px; }
.play-details .summary-list { margin-top: 4px; }
li { min-width: 0; padding-inline-start: 2px; font-size: 12px; line-height: 1.7; }
.stage-rail { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; margin: 12px 0; padding: 0; list-style: none; }
.stage-card { display: flex; align-items: flex-start; gap: 9px; min-width: 0; padding: 10px 8px; border: 1px solid rgb(255 255 255 / 18%); border-radius: 10px; background: transparent; color: #e4e7ec; }
.stage-card--done { border-color: rgb(255 255 255 / 52%); background: rgb(255 255 255 / 12%); color: #fff; }
.stage-card--next { border-color: rgb(255 255 255 / 42%); background: rgb(255 255 255 / 8%); color: #fff; }
.stage-card--later { border-style: dashed; color: #d5d9e0; }
.stage-art { flex: 0 0 28px; width: 28px; height: 28px; margin-top: 2px; color: #fff; }
.stage-card--done .stage-art { stroke-width: 2; }
.stage-card--next .stage-art { filter: drop-shadow(0 0 3px rgb(255 255 255 / 55%)); }
.stage-content { min-width: 0; }
.stage-heading { display: block; }
.stage-name { font-size: 13px; font-weight: 650; }
.stage-state { display: inline-block; font-size: 11px; font-weight: 600; }
.stage-card--done .stage-state { text-decoration: underline; text-underline-offset: 3px; }
.stage-card--next .stage-state { border-bottom: 2px solid currentColor; }
.stage-count, .stage-cue { display: block; color: #d5d9e0; font-size: 11px; }
.stage-details { width: 100%; min-width: 0; margin-top: 0; }
.stage-details summary { display: flex; align-items: flex-start; gap: 9px; width: 100%; min-height: 44px; color: inherit; list-style: none; }
.stage-details summary::-webkit-details-marker { display: none; }
.stage-details[open] .stage-cue { text-decoration: underline; text-underline-offset: 3px; }
.stage-details summary:focus-visible { outline: 2px solid #fff; outline-offset: 3px; border-radius: 2px; }
.milestone-description { display: block; }
.milestone-description, .growth-privacy, .condition-guidance { color: #d5d9e0; }
.condition-list { display: grid; gap: 4px; margin: 5px 0 0; padding-inline-start: 16px; }
.condition-list li { padding-inline-start: 0; }
.condition-guidance { display: block; }
@media (max-width: 390px) { .stage-card { padding: 9px 7px; } .stage-details summary { gap: 7px; } .stage-art { flex-basis: 25px; width: 25px; height: 25px; } }
@media (prefers-reduced-motion: reduce) { .stage-card--next .stage-art { filter: none; } }
</style>
