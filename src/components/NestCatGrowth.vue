<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, useId, watch } from 'vue'
import { catGrowthKeepsakes, catGrowthIntimacy, catGrowthMilestones, catGrowthNextStageGuide, catGrowthVisitSummary, type CatGrowthMilestone, type CatGrowthState } from '@/nest/cat-growth'

// The page owns care and disposal. Only the optional illustration accessory is local;
// opening/closing this panel cannot create progress or restart the visit.
const props = withDefaults(defineProps<{ state: CatGrowthState; active?: boolean }>(), { active: true })
const emit = defineEmits<{ greet: [] }>()
const composing = ref(false)
function startComposition(): void { composing.value = true }
function endComposition(): void { composing.value = false }
onMounted(() => {
  document.addEventListener('compositionstart', startComposition)
  document.addEventListener('compositionend', endComposition)
})
onBeforeUnmount(() => {
  document.removeEventListener('compositionstart', startComposition)
  document.removeEventListener('compositionend', endComposition)
})
function requestGreet(event: MouseEvent): void {
  if (!event.isTrusted || !props.active || composing.value || typeof document === 'undefined' || document.hidden
    || catGrowthIntimacy(props.state).level < 2) return
  emit('greet') // Request only; the parent must recheck scene availability and canonical care.
}
const headingId = useId()
const intimacy = computed(() => catGrowthIntimacy(props.state))
const bowSelected = ref(false)
const bowVisible = computed(() => intimacy.value.cosmetic !== null && bowSelected.value)
watch(() => intimacy.value.cosmetic, () => { bowSelected.value = false }, { flush: 'sync' })
function toggleBow(event: MouseEvent): void {
  if (event.isTrusted && props.active && intimacy.value.cosmetic) bowSelected.value = !bowSelected.value
}
const keepsakes = computed(() => catGrowthKeepsakes(props.state).map(item => ({ ...item,
  href: `data:text/plain;charset=utf-8,${encodeURIComponent(item.text)}`,
})))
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
// Fixed decorative settings, not condition meters: doorway, yarn trail, resting nook.
const stageSettings = {
  hello: 'M12 52V27a20 20 0 0 1 40 0v25 M17 51V27a15 15 0 0 1 30 0v24 M7 54h50 M11 58h42 M6 18v6m-3-3h6 M55 31v4m-2-2h4',
  playmate: 'M11 45C1 31 10 10 29 8C45 5 61 19 57 37 M8 44l3 5 5-2 M48 12l5 2-1 5 M12 54c5-7 11 7 18 0s11 5 18 0 12-4 9 2 M5 27h5m-2.5-2.5v5 M48 44l3 2 3-2-3-2Z',
  companion: 'M8 44V29a24 24 0 0 1 48 0v15 M13 43V29a19 19 0 0 1 38 0v14 M10 47Q32 40 54 47L57 55Q32 62 7 55Z M14 52q18-4 36 0 M39 9a7 7 0 0 0 10 8 8 8 0 0 1-10-8Z M18 14v4m-2-2h4',
} satisfies Record<CatGrowthMilestone['id'], string>
const nextStageSummary = computed(() => {
  const { stage, missingConditions } = nextStage.value
  if (!stage) return '本次阶段已全部体验'
  const remaining = missingConditions.map(condition => condition.label).join('、')
  return `下一阶段：${stage.title} · 已满足 ${stage.satisfiedConditions.length}/${stage.conditions.length} 项条件 · 还可体验：${remaining}${props.active ? '' : '（恢复场景后可继续）'}`
})
const experienceArt = {
  pet: 'M6 17 7 9l5 3 5-3 1 8q0 7-6 7t-6-7M9 17h1m4 0h1m-4 3h2',
  play: 'M22 14a8 8 0 1 1-16 0 8 8 0 1 1 16 0M7 10q8-1 12 9M6 15q6-1 10 6M12 6q6 4 9 10M19 21q7 6 9-1',
  feed: 'M4 17h24l-3 8H7ZM9 11q-3-3 0-6m7 6q-3-3 0-6m7 6q-3-3 0-6',
} as const
const latestMilestone = computed(() => [...milestones.value].reverse().find(item => item.unlocked) ?? null)
const current = computed(() => latestMilestone.value?.title ?? '慢慢认识')
const growthFeedback = computed(() => {
  if (!latestMilestone.value) return {
    title: '刚刚认识',
    message: '从轻轻摸摸开始就好；麦麦会按自己的节奏熟悉你。',
    stage: 'hello' as const,
  }
  if (latestMilestone.value.id === 'hello') return {
    title: '麦麦记住了这次靠近',
    message: '初次靠近已经体验过，不用重复；想继续的话，可以任选一种方式一起玩。',
    stage: 'playmate' as const,
  }
  if (latestMilestone.value.id === 'playmate') return {
    title: '你们已经一起玩过',
    message: '玩耍体验已满足，不必再赢游戏；喂食是接下来仍可选择的一种相处。',
    stage: 'companion' as const,
  }
  return {
    title: '这一程已经安心相伴',
    message: '本次三个阶段都已体验完成。可以自在相伴，不必继续收集或重复互动。',
    stage: 'complete' as const,
  }
})
</script>

<template>
  <section class="cat-growth" :aria-labelledby="headingId" data-cat-growth>
    <h3 :id="headingId">和麦麦慢慢熟悉</h3>
    <p class="growth-status" role="status" aria-live="polite" aria-atomic="true">本次陪伴：{{ current }}{{ experiencedLabels.length ? ` · 已体验${experiencedLabels.join('、')}` : '' }}{{ active ? '' : ' · 场景暂不可互动，已有体验仍在；恢复后可以继续。' }}</p>
    <section class="growth-feedback" :class="`growth-feedback--${growthFeedback.stage}`" :data-growth-feedback="growthFeedback.stage" :aria-label="growthFeedback.title">
      <span class="feedback-mark" aria-hidden="true"><svg viewBox="0 0 32 32" focusable="false"><path d="M5 17q3-7 10-7t12 7M8 19q7 6 14 0M16 5v3m-9 1-2-2m20 2 2-2" /></svg></span>
      <span class="feedback-copy"><strong>{{ growthFeedback.title }}</strong><span>{{ growthFeedback.message }}</span></span>
      <span class="feedback-next" aria-hidden="true">{{ growthFeedback.stage === 'hello' ? '01' : growthFeedback.stage === 'playmate' ? '02' : growthFeedback.stage === 'companion' ? '03' : '✓' }}</span>
    </section>
    <section class="visit-level" data-cat-intimacy :aria-labelledby="`${headingId}-level`">
      <p :id="`${headingId}-level`" role="status" aria-live="polite" aria-atomic="true">本次熟悉等级 {{ intimacy.level }}/3 · {{ intimacy.title }}</p>
      <p :id="`${headingId}-unlock`">等级仅由本次访问已完成的阶段派生：1级摸摸；2级摸摸和任选一次玩耍；3级再加喂食，解锁面板纸领结。不是累计经验或真实亲密度，重复互动不升级；刷新或离页重置。</p>
      <svg class="bow-portrait" viewBox="0 0 32 36" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
        <path d="M6 17 7 5l6 4h6l6-4 1 12q0 10-10 10T6 17ZM11 16v1m10-1v1m-7 4q2 2 4 0" />
        <path v-if="bowVisible" data-growth-bow d="m16 30-7-3v7l7-4 7 4v-7Z" />
      </svg>
      <button type="button" data-growth-bow-toggle :disabled="!active || !intimacy.cosmetic" :aria-pressed="bowVisible" :aria-describedby="`${headingId}-unlock`" @click="toggleBow">{{ !intimacy.cosmetic ? '面板纸领结 · 3级解锁' : bowVisible ? '取下面板纸领结' : '戴上面板纸领结' }}</button>
      <p :id="`${headingId}-greet`">2级解锁请求入口；点击仅发出动作请求，不表示麦麦已接受或完成，也不记录新体验。</p>
      <button type="button" data-growth-greet :disabled="!active || composing || intimacy.level < 2" :aria-describedby="`${headingId}-greet`" @compositionstart="startComposition" @compositionend="endComposition" @click="requestGreet">{{ intimacy.level < 2 ? '伸展招呼 · 2级解锁' : '请求麦麦伸展招呼' }}</button>
      <p>仅装饰上方插画，不改变场景猫或获得永久装扮；选择只在面板打开期间保留，不记录体验。</p>
    </section>
    <section v-if="keepsakes.length" class="growth-keepsakes" data-growth-keepsakes>
      <strong>选一张相伴纸笺，留在自己的设备</strong>
      <p>只导出下列已真实体验阶段的固定文字；不含身份、时间、私密内容或照片。不写回进度，也不上传。</p>
      <a v-for="item in keepsakes" :key="item.id" :href="item.href" :download="`maimai-${item.id}.txt`">保存「{{ item.title }}」纸笺</a>
    </section>
    <div class="experience-stamps" aria-label="本次相处印记">
      <div v-for="condition in summary.conditions" :key="condition.id" class="experience-stamp" :class="{ 'is-experienced': condition.completed }" :data-experience-stamp="condition.id" :data-experienced="condition.completed">
        <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path :d="experienceArt[condition.id]" /></svg>
        <strong>{{ condition.label }}</strong><span>{{ condition.completed ? '本次已体验' : '还可体验' }}</span>
      </div>
    </div>
    <p :id="`${headingId}-stages`" data-cat-growth-stage-overview>本次阶段概览：已体验 {{ experiencedStageCount }}/{{ milestones.length }} 个阶段；这里只汇总本次访问状态，不新增进度，也不要求按顺序体验。</p>
    <p>只有场景里实际完成的摸摸、喂食、玩耍和完整翻牌胜局会留下体验。每种只需一次，没有倒计时，也不会因为离开而让麦麦难过。</p>
    <p class="growth-curve-note">成长阶梯按各阶段的条件满足比例展示，不是时间曲线或真实亲密度测量；同一种体验只计一次，先喂食或玩耍也会保留，但不会替代摸摸。</p>
    <ol class="stage-rail" aria-label="本次陪伴阶段" :aria-describedby="`${headingId}-stages`">
      <li v-for="row in stageRows" :key="row.item.id" class="stage-card" :class="`stage-card--${row.status}`" :data-cat-growth-milestone="row.item.id" :data-stage-status="row.status">
        <details class="play-details stage-details" :data-cat-growth-comparison="row.item.id" :aria-labelledby="`${headingId}-${row.item.id}-title`">
          <summary :id="`${headingId}-${row.item.id}-title`">
            <svg class="stage-art" :data-stage-art="row.item.id" viewBox="0 0 64 64" width="64" height="64" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
              <path class="stage-subject" :d="stageArt[row.item.id]" transform="translate(20 20)" />
              <path class="stage-setting" :d="stageSettings[row.item.id]" />
            </svg>
            <span class="stage-content">
              <span class="stage-heading"><span class="stage-name">{{ row.item.title }}</span> · <span class="stage-state" :data-stage-state="row.status">{{ stageLabels[row.status] }}</span></span>
              <span class="stage-count"> · 已满足 {{ row.item.satisfiedConditions.length }}/{{ row.item.conditions.length }} 项条件</span>
              <span class="stage-cue"> · 逐项对照（体验顺序不限）</span>
              <span class="stage-meter" :data-growth-meter="row.item.id" role="meter"
                :aria-label="`${row.item.title}条件满足数`" aria-valuemin="0" :aria-valuemax="row.item.conditions.length"
                :aria-valuenow="row.item.satisfiedConditions.length"
                :aria-valuetext="`${row.item.satisfiedConditions.length}/${row.item.conditions.length} 项条件满足；${row.item.unlocked ? '阶段已体验' : '阶段尚未体验'}`">
                <span v-for="condition in row.item.conditions" :key="condition.id" class="stage-meter-step"
                  :class="{ 'is-met': condition.completed }" :data-meter-condition="condition.id" :data-met="condition.completed"
                  :title="`${condition.label}：${condition.completed ? '本次已体验' : '本次尚未体验'}`" aria-hidden="true">
                  <svg viewBox="0 0 16 16" focusable="false"><path :d="condition.completed ? 'm3 8 3 3 7-7' : 'M4 8h8'" /></svg>
                </span>
              </span>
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
.visit-level { margin: 10px 0; }
.bow-portrait { width: 48px; height: 54px; vertical-align: middle; }
.visit-level button { max-width: 100%; min-height: 44px; padding: 8px 12px; border: 1px solid currentColor; border-radius: 8px; background: transparent; color: #fff; font: inherit; white-space: normal; cursor: pointer; }
.visit-level button:disabled { color: #d5d9e0; cursor: default; border-style: dashed; }
.visit-level button[aria-pressed=true] { text-decoration: underline; text-underline-offset: 3px; }
.visit-level button:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
.growth-feedback { position: relative; display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; align-items: center; gap: 10px; min-width: 0; margin: 10px 0 12px; padding: 10px 12px 14px; overflow: hidden; border: 1px solid rgb(255 255 255 / 24%); border-radius: 14px 14px 8px 8px; background: linear-gradient(118deg, rgb(255 255 255 / 13%), rgb(255 255 255 / 3%) 60%), repeating-linear-gradient(135deg, transparent 0 13px, rgb(255 255 255 / 2%) 13px 14px); box-shadow: inset 0 1px 0 rgb(255 255 255 / 22%), 0 4px 12px rgb(0 0 0 / 13%); }
.growth-feedback::before { content: ''; position: absolute; inset: 4px; border: 1px solid rgb(255 255 255 / 8%); border-radius: 10px 10px 5px 5px; pointer-events: none; }
.growth-feedback--playmate { background: linear-gradient(118deg, rgb(255 255 255 / 16%), rgb(255 255 255 / 4%) 60%), repeating-linear-gradient(135deg, transparent 0 13px, rgb(255 255 255 / 2%) 13px 14px); }
.growth-feedback--companion, .growth-feedback--complete { border-color: rgb(255 255 255 / 40%); background: linear-gradient(118deg, rgb(255 255 255 / 19%), rgb(255 255 255 / 5%) 60%), repeating-linear-gradient(135deg, transparent 0 13px, rgb(255 255 255 / 2%) 13px 14px); }
.feedback-mark { display: grid; width: 38px; height: 38px; place-items: center; border: 1px solid rgb(255 255 255 / 25%); border-radius: 50%; background: rgb(255 255 255 / 7%); }
.feedback-mark svg { width: 25px; height: 25px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.feedback-copy { display: grid; min-width: 0; gap: 2px; }
.feedback-copy strong { font-size: 12px; font-weight: 650; }
.feedback-copy > span { color: #e4e7ec; font-size: 11px; line-height: 1.55; }
.feedback-next { min-width: 30px; color: #fff; font-size: 14px; font-variant-numeric: tabular-nums; font-weight: 650; text-align: center; }
.growth-feedback--complete .feedback-mark { border-style: double; border-width: 3px; box-sizing: border-box; }
@media (max-width: 390px) { .growth-feedback { grid-template-columns: 32px minmax(0, 1fr); gap: 8px; padding: 10px; } .feedback-mark { width: 30px; height: 30px; } .feedback-next { display: none; } }
@media (forced-colors: active) { .growth-feedback { background: none; box-shadow: none; border-color: currentColor; } .growth-feedback::before { border-color: currentColor; } .feedback-mark { border-color: currentColor; } }
.experience-stamps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin: 10px 0; }
.experience-stamp { display: grid; justify-items: center; gap: 3px; min-width: 0; padding: 8px 3px; border: 1px dashed rgb(255 255 255 / 28%); border-radius: 22px 22px 6px 6px; color: #e4e7ec; text-align: center; }
.experience-stamp svg { width: 32px; height: 32px; stroke-width: 1.4; }
.experience-stamp strong { font-size: 11px; font-weight: 600; }
.experience-stamp span { font-size: 10px; }
.experience-stamp.is-experienced { border-style: solid; border-color: rgb(255 255 255 / 60%); background: linear-gradient(160deg, rgb(255 255 255 / 16%), transparent); box-shadow: inset 0 0 0 3px rgb(255 255 255 / 5%); color: #fff; }
.experience-stamp.is-experienced strong { text-decoration: underline; text-underline-offset: 3px; }
@media (max-width: 390px) { .experience-stamps { gap: 4px; } }
@media (forced-colors: active) { .experience-stamp { border-color: currentColor; } .experience-stamp.is-experienced { background: none; box-shadow: none; border-width: 2px; } }
.visit-summary { margin-top: 10px; padding: 8px 10px; border: 1px solid rgb(255 255 255 / 10%); border-radius: 10px; }
h4 { margin: 0; font-size: 12px; font-weight: 600; }
.summary-list { display: grid; gap: 2px; margin: 5px 0 0; padding-inline-start: 17px; }
.summary-list li { padding-inline-start: 0; }
.play-details { margin-top: 5px; font-size: 12px; line-height: 1.7; }
.play-details summary { width: fit-content; color: #e4e7ec; cursor: pointer; }
.play-details p { margin-top: 4px; }
.play-details .summary-list { margin-top: 4px; }
li { min-width: 0; padding-inline-start: 2px; font-size: 12px; line-height: 1.7; }
.stage-rail { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; margin: 14px 0; padding: 0; list-style: none; }
.stage-card { position: relative; min-width: 0; padding: 12px; border: 1px solid rgb(255 255 255 / 18%); border-radius: 16px; background: linear-gradient(135deg, rgb(255 255 255 / 6%), transparent 65%); box-shadow: inset 0 1px 0 rgb(255 255 255 / 12%), 0 4px 12px rgb(0 0 0 / 12%); color: #e4e7ec; }
.stage-card::before { content: ''; position: absolute; inset: 4px; border: 1px solid rgb(255 255 255 / 6%); border-radius: 12px; pointer-events: none; }
.stage-card--done { border-color: rgb(255 255 255 / 52%); background: linear-gradient(135deg, rgb(255 255 255 / 17%), rgb(255 255 255 / 4%)); color: #fff; }
.stage-card--next { border-color: rgb(255 255 255 / 42%); background: radial-gradient(ellipse at 0 0, rgb(255 255 255 / 16%), transparent 75%); color: #fff; }
.stage-card--later { border-style: dashed; color: #d5d9e0; }
.stage-art { box-sizing: border-box; flex: 0 0 64px; width: 64px; height: 64px; margin-top: 2px; color: #fff; background: radial-gradient(circle at 50% 35%, rgb(255 255 255 / 13%), transparent 75%); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 12%), 0 3px 8px rgb(0 0 0 / 16%); }
.stage-art[data-stage-art="hello"] { border-radius: 32px 32px 10px 10px; }
.stage-art[data-stage-art="playmate"] { border-radius: 50%; }
.stage-art[data-stage-art="companion"] { border-radius: 32px 32px 22px 22px; }
.stage-setting { stroke-width: 1; opacity: .48; }
.stage-subject { stroke-width: 1.7; }
.stage-card--done .stage-subject { stroke-width: 2; }
.stage-card--done .stage-setting { opacity: .8; }
.stage-card--next .stage-art { filter: drop-shadow(0 0 3px rgb(255 255 255 / 35%)); }
.stage-content { min-width: 0; flex: 1; align-self: center; }
.stage-heading { display: block; }
.stage-name { font-size: 13px; font-weight: 650; }
.stage-state { display: inline-block; padding: 0 5px; border: 1px solid rgb(255 255 255 / 28%); border-radius: 5px; font-size: 11px; font-weight: 600; }
.stage-card--done .stage-state { background: rgb(255 255 255 / 14%); text-decoration: underline; text-underline-offset: 3px; }
.stage-card--next .stage-state { border-bottom: 2px solid currentColor; }
.stage-card--later .stage-state { border-style: dashed; }
.stage-count, .stage-cue { display: block; color: #d5d9e0; font-size: 11px; }
.stage-count { margin-top: 3px; font-variant-numeric: tabular-nums; }
.stage-cue { margin-top: 2px; }
.growth-curve-note { padding-left: 10px; border-left: 2px solid rgb(255 255 255 / 28%); font-size: 11px; }
.stage-meter { display: flex; gap: 3px; width: 100%; max-width: 180px; margin-top: 8px; }
.stage-meter-step { display: grid; flex: 1; min-width: 0; height: 18px; place-items: center; border: 1px dashed rgb(255 255 255 / 45%); border-radius: 4px; background: transparent; }
.stage-meter-step svg { width: 14px; height: 14px; fill: none; stroke: #fff; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.stage-meter-step.is-met { border-style: solid; background: rgb(255 255 255 / 24%); box-shadow: inset 0 1px 0 rgb(255 255 255 / 25%); }
@media (forced-colors: active) { .stage-meter-step { border-color: currentColor; } .stage-meter-step.is-met { background: none; box-shadow: none; border-width: 2px; } .stage-meter-step svg { stroke: currentColor; } }
.stage-details { width: 100%; min-width: 0; margin-top: 0; }
.stage-details summary { display: flex; align-items: flex-start; gap: 12px; width: 100%; min-height: 44px; color: inherit; list-style: none; }
.stage-details summary::after { content: ''; box-sizing: border-box; flex: 0 0 7px; width: 7px; height: 7px; margin: 8px 2px 0 0; border-right: 1.5px solid currentColor; border-bottom: 1.5px solid currentColor; rotate: 45deg; pointer-events: none; }
.stage-details[open] summary::after { rotate: 225deg; }
.stage-details summary::-webkit-details-marker { display: none; }
.stage-details[open] .stage-cue { text-decoration: underline; text-underline-offset: 3px; }
.stage-details summary:focus-visible { outline: 2px solid #fff; outline-offset: 3px; border-radius: 2px; }
.milestone-description { display: block; margin-top: 10px; padding-top: 10px; border-top: 1px solid rgb(255 255 255 / 16%); }
.milestone-description, .growth-privacy, .condition-guidance { color: #d5d9e0; }
.condition-list { display: grid; gap: 4px; margin: 5px 0 0; padding-inline-start: 16px; }
.condition-list li { padding-inline-start: 0; }
.condition-guidance { display: block; }
@media (max-width: 390px) { .stage-card { padding: 10px 8px; } .stage-details summary { gap: 8px; } .stage-art { flex-basis: 48px; width: 48px; height: 48px; } .stage-state { padding-inline: 3px; } }
@media (forced-colors: active) { .stage-card, .stage-art { box-shadow: none; } .stage-setting { opacity: 1; } .stage-state { border-color: currentColor; } }
@media (prefers-reduced-motion: reduce) { .stage-card--next .stage-art { filter: none; } }
.growth-keepsakes { margin-block: 12px; padding: 12px; border: 1px solid #ffffff35; border-radius: 8px; }
.growth-keepsakes p { font-size: 13px; }
.growth-keepsakes a { display: inline-block; margin: 4px 12px 4px 0; min-height: 44px; padding-block: 10px; box-sizing: border-box; color: inherit; }
.growth-keepsakes a:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
</style>
