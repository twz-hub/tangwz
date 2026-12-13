<script setup lang="ts">
import { computed, useId } from 'vue'
import { catGrowthMilestones, catGrowthNextStageGuide, catGrowthVisitSummary, type CatGrowthState } from '@/nest/cat-growth'

// Inline read-only view. The page owns the visit controller and its disposal;
// opening/closing this panel must not create progress or restart the visit.
const props = withDefaults(defineProps<{ state: CatGrowthState; active?: boolean }>(), { active: true })
const headingId = useId()
const summary = computed(() => catGrowthVisitSummary(props.state))
const experiencedLabels = computed(() => summary.value.conditions.filter(condition => condition.completed).map(condition => condition.label))
const milestones = computed(() => catGrowthMilestones(props.state))
const experiencedStageCount = computed(() => milestones.value.filter(item => item.unlocked).length)
const nextStage = computed(() => catGrowthNextStageGuide(props.state))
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
    <ol aria-label="本次陪伴阶段" :aria-describedby="`${headingId}-stages`">
      <li v-for="item in milestones" :key="item.id" :data-cat-growth-milestone="item.id">
        <details class="play-details" :data-cat-growth-comparison="item.id" :aria-labelledby="`${headingId}-${item.id}-title`">
          <summary :id="`${headingId}-${item.id}-title`">{{ item.title }} · {{ item.unlocked ? '已体验' : '还可体验' }} · 已满足 {{ item.satisfiedConditions.length }}/{{ item.conditions.length }} 项条件 · 逐项对照（体验顺序不限）</summary>
          <span class="milestone-description">{{ item.description }}</span>
          <p :id="`${headingId}-${item.id}-remaining`" :data-cat-growth-remaining="item.id">
            已满足 {{ item.satisfiedConditions.length }} 项：{{ item.satisfiedConditions.map(condition => condition.label).join('、') || '暂无' }}；
            <template v-if="item.missingConditions.length">{{ active ? '还可体验' : '恢复场景后还可体验' }} {{ item.missingConditions.length }} 项：{{ item.missingConditions.map(condition => condition.label).join('、') }}。</template>
            <template v-else>没有待补条件，无需重复体验。</template>
          </p>
          <ul class="condition-list" :aria-label="`${item.title}体验条件`" :aria-describedby="`${headingId}-${item.id}-remaining`">
            <li v-for="condition in item.conditions" :key="condition.id" :data-cat-growth-condition="condition.id">
              <span>{{ condition.label }} · {{ condition.completed ? '已完成' : '还可体验' }}</span>
              <span class="condition-guidance">{{ condition.guidance }}</span>
            </li>
          </ul>
        </details>
      </li>
    </ol>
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
ol { display: grid; gap: 10px; margin: 12px 0; padding-inline-start: 22px; }
li { min-width: 0; padding-inline-start: 2px; font-size: 12px; line-height: 1.7; }
.milestone-description { display: block; }
.milestone-description, .growth-privacy, .condition-guidance { color: #d5d9e0; }
.condition-list { display: grid; gap: 4px; margin: 5px 0 0; padding-inline-start: 16px; }
.condition-list li { padding-inline-start: 0; }
.condition-guidance { display: block; }
</style>
