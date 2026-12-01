<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, onUnmounted, ref, watch } from 'vue'
import { getNestObject, nestObjects, type NestObjectId } from '@/content/nest-objects'

const props = defineProps<{
  initialId?: NestObjectId
  discovered: readonly NestObjectId[]
  storageAvailable: boolean
}>()
const emit = defineEmits<{ close: []; visit: [id: NestObjectId] }>()
const selected = ref<NestObjectId>(getNestObject(props.initialId)?.id ?? props.discovered.find((id) => getNestObject(id)) ?? 'tea')
const current = computed(() => getNestObject(selected.value)!)
const discoveredIds = computed(() => new Set(props.discovered.filter((id) => getNestObject(id))))
const number = computed(() => String(nestObjects.findIndex((item) => item.id === selected.value) + 1).padStart(2, '0'))
const shell = ref<HTMLElement>()
const detail = ref<HTMLElement>()
const closeButton = ref<HTMLButtonElement>()
let previousFocus: HTMLElement | null = null
let previousOverflow = ''
let previousInert = false
let background: HTMLElement | null = null

watch(() => props.initialId, (id) => { if (getNestObject(id)) selected.value = id! })
watch(selected, () => {
  // Only the wide layout makes this pane scrollable; narrow pages keep their natural position.
  if (detail.value) detail.value.scrollTop = 0
}, { flush: 'post' })

function keydown(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    emit('close')
    return
  }
  if (event.key !== 'Tab') return
  const elements = [...(shell.value?.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex="0"]') ?? [])]
    .filter((element) => element.getClientRects().length > 0)
  const first = elements[0]
  const last = elements[elements.length - 1]
  if (!shell.value?.contains(document.activeElement) || event.shiftKey && document.activeElement === first || !event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    ;(event.shiftKey ? last : first)?.focus()
  }
}

onMounted(() => {
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  previousOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  background = document.getElementById('app')
  if (background) { previousInert = background.inert; background.inert = true }
  window.addEventListener('keydown', keydown)
  closeButton.value?.focus({ preventScroll: true })
})
onBeforeUnmount(() => { window.removeEventListener('keydown', keydown) })
onUnmounted(() => {
  document.body.style.overflow = previousOverflow
  if (background) background.inert = previousInert
  const target = previousFocus?.isConnected && previousFocus !== document.body
    ? previousFocus : document.querySelector<HTMLElement>('[data-object-atlas-trigger]')
  target?.focus({ preventScroll: true })
})
</script>

<template>
  <Teleport to="body">
    <div class="atlas-shade" @click.self="emit('close')">
      <section ref="shell" class="object-atlas" role="dialog" aria-modal="true" aria-labelledby="object-atlas-title" data-object-atlas>
        <header class="atlas-heading">
          <div><span class="atlas-eyebrow">OUR LITTLE HOME</span><h2 id="object-atlas-title">小窝物件图鉴</h2></div>
          <button ref="closeButton" class="atlas-close" type="button" aria-label="关闭物件图鉴" @click="emit('close')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button>
        </header>
        <div class="atlas-body">
          <nav class="atlas-index" aria-label="小窝物件">
            <p class="atlas-progress">已遇见 <strong>{{ discoveredIds.size }}</strong> / {{ nestObjects.length }}</p>
            <div class="atlas-entries">
              <button v-for="(item, index) in nestObjects" :key="item.id" type="button" :data-object-entry="item.id" :aria-pressed="selected === item.id" @click="selected = item.id">
                <span class="entry-number" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span>
                <span class="entry-label"><span>{{ item.title }}</span><small>{{ discoveredIds.has(item.id) ? '已遇见' : '等你发现' }}</small></span>
                <span v-if="discoveredIds.has(item.id)" class="entry-dot" aria-hidden="true"></span>
              </button>
            </div>
          </nav>
          <article ref="detail" class="atlas-detail" :data-object-story="current.id" aria-live="polite">
            <div class="atlas-illustration" aria-hidden="true">
              <svg viewBox="0 0 220 160" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path class="illustration-ground" d="M33 140h154" />
                <g v-if="selected === 'tea'">
                  <ellipse class="illustration-fill" cx="107" cy="128" rx="63" ry="10" />
                  <path d="M66 70h80v35c0 16-15 25-40 25s-40-9-40-25V70Z" />
                  <ellipse cx="106" cy="70" rx="40" ry="9" />
                  <path d="M146 77h9c22 0 22 31 0 31h-9M88 49c-14-11 12-15 0-28m23 27c-14-11 12-15 0-28m22 29c-14-11 12-15 0-28" />
                  <path class="illustration-soft" d="M78 84v20c0 8 7 13 16 15" />
                </g>
                <g v-else-if="selected === 'curtain'">
                  <path class="illustration-fill" d="M48 25h124v112H48Z" />
                  <path d="M72 33h76v100H72ZM110 33v100M72 83h76M41 24h138" />
                  <path d="M47 27h42c-1 29-12 50-27 65l-4 42H47V27Zm126 0h-42c1 29 12 50 27 65l4 42h11V27ZM49 88l17 4m88 0 17-4" />
                  <path class="illustration-soft" d="M61 34c0 18-3 34-8 45m106-45c0 18 3 34 8 45M88 118l16-10 12 7 15-14" />
                  <circle cx="128" cy="53" r="7" />
                </g>
                <g v-else-if="selected === 'fire'">
                  <path class="illustration-fill" d="M47 56h126v14H47ZM58 70h104v66H58Z" />
                  <path d="M47 56h126v14H47ZM58 70v66m104-66v66M78 136v-30c0-44 64-44 64 0v30M48 136h124" />
                  <path d="m87 129 45-7m-41-3 38 14M103 117c-17-12 4-22 0-34 20 8 15 16 22 19 4-4 5-7 4-11 14 16 7 27-6 28" />
                  <path class="illustration-soft" d="M89 56V35h39v21m-32-14h25m-20 7h14" />
                </g>
                <g v-else-if="selected === 'art'">
                  <path class="illustration-fill" d="M46 28h128v104H46Z" />
                  <path d="M46 28h128v104H46ZM55 37h110v86H55Z" />
                  <path d="m56 104 35-41 35 41m-18-22 24-29 32 47M56 112h108" />
                  <path class="illustration-soft" d="m79 78 12-15 12 15m18-12 11-13 11 15M70 118h44m14 0h23" />
                  <circle cx="72" cy="54" r="7" />
                </g>
                <g v-else-if="selected === 'cat'">
                  <ellipse class="illustration-fill" cx="115" cy="128" rx="64" ry="11" />
                  <path d="M83 89c-13 5-24 18-24 33 0 10 17 13 48 13h47c24 0 30-20 13-25-12-4-20 7-13 12m-47 13c-1-14 7-24 20-28M79 71l-3-31 24 15c9-3 16-3 25 0l25-15-4 31c17 31-3 47-33 47S63 102 79 71Z" />
                  <path d="m88 83 8 3 7-3m20 0 8 3 7-3m-29 6 5 4 5-4m-5 4v6m0 0c-4 5-8 5-12 1m12-1c4 5 8 5 12 1M70 89l17 3m-18 6 18-1m52-5 17-3m-17 8 18 1" />
                  <path class="illustration-soft" d="m82 48 3 14m57-14-3 14m-35 71 7 1m-19-2 6 1" />
                </g>
                <g v-else>
                  <circle class="illustration-fill" cx="102" cy="87" r="45" />
                  <circle cx="102" cy="87" r="45" />
                  <path d="M74 52c35 5 60 24 70 50M65 61c35 4 65 23 76 50M60 72c33 2 63 21 75 48M58 84c28 0 55 15 67 43M104 42c-10 11-14 23-13 37m28-34c-12 11-16 23-16 37m29-28c-12 10-17 23-17 34M67 112c13-4 28-5 43-1m-35 13c12-3 24-4 36-2M138 114c25 3 7 25 27 25 10 0 11-10 3-12" />
                </g>
              </svg>
              <span class="illustration-caption">NO. {{ number }}</span>
            </div>
            <div class="atlas-story-copy">
              <p class="object-subtitle">{{ current.subtitle }}</p>
              <h3>{{ current.title }}</h3>
              <p class="object-story">{{ current.story }}</p>
              <button class="atlas-visit" type="button" data-object-visit @click="emit('visit', current.id)">{{ current.actionLabel }}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5" /></svg></button>
            </div>
          </article>
        </div>
        <footer class="atlas-footer"><span>{{ storageAvailable ? '发现记录保存在当前浏览器' : '本次发现仅保留到离开页面' }}</span><span>小物件，也有小故事</span></footer>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.atlas-shade { position: fixed; inset: 0; z-index: 120; display: grid; place-items: center; padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); background: #09120ed6; }
.object-atlas { --atlas-ink: #35483c; --atlas-muted: #53614f; display: flex; flex-direction: column; width: min(760px, 100%); max-height: 100%; overflow: hidden; border: 1px solid #e7e0cd; border-radius: 5px; color: var(--atlas-ink); background: #f2eddd; box-shadow: 0 20px 85px #0005; font-family: 'Noto Serif SC', 'Songti SC', SimSun, serif; }
.atlas-heading { display: flex; flex-shrink: 0; align-items: center; justify-content: space-between; gap: 12px; padding: 22px 28px 18px; border-bottom: 1px solid #88927d35; }
.atlas-eyebrow { color: var(--atlas-muted); font: 9px/1.5 ui-sans-serif, system-ui, sans-serif; letter-spacing: .2em; }
.atlas-heading h2 { margin: 5px 0 0; font-size: 21px; font-weight: 500; letter-spacing: .12em; }
.atlas-close { display: grid; flex-shrink: 0; place-items: center; width: 44px; height: 44px; padding: 11px; border: 0; border-radius: 50%; color: var(--atlas-ink); background: transparent; cursor: pointer; }
.atlas-close svg, .atlas-visit svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.atlas-body { display: grid; grid-template-columns: 180px minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); min-height: 0; overflow: clip; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: #b2b5a0 transparent; }
.atlas-index, .atlas-detail { min-height: 0; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: #b2b5a0 transparent; }
.atlas-index { padding: 20px 15px; border-right: 1px solid #88927d35; }
.atlas-progress { margin: 0 10px 15px; color: var(--atlas-muted); font-size: 11px; }
.atlas-progress strong { color: var(--atlas-ink); font-size: 15px; font-weight: 500; }
.atlas-entries { display: grid; gap: 6px; }
.atlas-entries button { position: relative; display: flex; align-items: center; gap: 11px; width: 100%; min-height: 57px; padding: 8px 10px; border: 1px solid transparent; border-radius: 3px; color: var(--atlas-ink); background: transparent; font: inherit; text-align: left; cursor: pointer; }
.atlas-entries button[aria-pressed=true] { border-color: #8e9b803d; background: #7b8e6b12; }
.entry-number { color: #58654e; font-size: 10px; }
.entry-label { display: grid; gap: 5px; font-size: 13px; }
.entry-label small { color: var(--atlas-muted); font-size: 10px; }
.entry-dot { position: absolute; right: 7px; top: 12px; width: 4px; height: 4px; border-radius: 50%; background: #788b66; }
.atlas-detail { padding: 28px 44px 32px; }
.atlas-illustration { display: grid; justify-items: center; margin-bottom: 24px; color: #5f765b; }
.atlas-illustration > svg { display: block; width: min(100%, 220px); height: 160px; }
.illustration-fill { fill: #879a7510; }
.illustration-soft, .illustration-ground { opacity: .55; }
.illustration-caption { margin-top: 5px; color: #56634e; font: 9px/1.5 ui-sans-serif, system-ui, sans-serif; letter-spacing: .15em; }
.object-subtitle { margin: 0 0 9px; color: var(--atlas-muted); font-size: 11px; letter-spacing: .1em; }
.atlas-story-copy h3 { margin: 0 0 16px; font-size: 24px; font-weight: 500; letter-spacing: .12em; }
.object-story { margin: 0; font-size: 14px; line-height: 2.15; overflow-wrap: anywhere; }
.atlas-visit { display: inline-flex; align-items: center; justify-content: center; gap: 20px; min-height: 44px; margin-top: 22px; padding: 9px 16px; border: 1px solid #687c573a; border-radius: 3px; color: var(--atlas-ink); background: #7b8e6b0d; font: 13px/1.5 'Noto Serif SC', 'Songti SC', SimSun, serif; cursor: pointer; }
.atlas-visit svg { width: 18px; height: 18px; }
.atlas-close:hover, .atlas-entries button:hover, .atlas-visit:hover { background: #7b8e6b20; }
.object-atlas button:focus-visible { outline: 2px solid #5b7254; outline-offset: 2px; }
.atlas-footer { display: flex; flex-shrink: 0; flex-wrap: wrap; justify-content: space-between; gap: 8px 16px; padding: 13px 28px; border-top: 1px solid #88927d35; color: var(--atlas-muted); font-size: 10px; line-height: 1.6; }
@media (max-width: 560px) {
  .atlas-shade { padding: max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); }
  .atlas-heading { padding: 15px 16px 12px; }
  .atlas-heading h2 { font-size: 18px; }
  .atlas-body { display: block; overflow: auto; }
  .atlas-index, .atlas-detail { overflow: visible; }
  .atlas-index { padding: 13px 12px; border-right: 0; border-bottom: 1px solid #88927d35; }
  .atlas-progress { margin: 0 4px 9px; }
  .atlas-entries { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px; }
  .atlas-entries button { min-width: 0; min-height: 58px; padding: 8px 5px; }
  .entry-number { display: none; }
  .entry-label { gap: 5px; font-size: 11px; }
  .entry-label small { font-size: 9px; }
  .entry-dot { top: 7px; right: 5px; width: 3px; height: 3px; }
  .atlas-detail { padding: 20px 23px 24px; }
  .atlas-illustration { margin-bottom: 17px; }
  .atlas-illustration > svg { height: 125px; }
  .atlas-story-copy h3 { margin-bottom: 12px; font-size: 22px; }
  .object-story { font-size: 13px; line-height: 2.05; }
  .atlas-visit { margin-top: 16px; }
  .atlas-footer { padding: 11px 16px; font-size: 9px; }
  .atlas-footer > span:last-child { display: none; }
}
@media (max-height: 539px) and (min-width: 561px) {
  .atlas-heading { padding: 10px 22px; }
  .atlas-heading h2 { font-size: 18px; }
  .atlas-body { grid-template-columns: 150px minmax(0, 1fr); }
  .atlas-index { padding: 12px 8px; }
  .atlas-progress { margin-bottom: 7px; }
  .atlas-entries { gap: 0; }
  .atlas-entries button { min-height: 48px; gap: 7px; }
  .atlas-detail { display: grid; grid-template-columns: 105px minmax(0, 1fr); align-content: start; gap: 20px; padding: 23px 24px; }
  .atlas-illustration { align-self: start; margin-top: 22px; margin-bottom: 0; }
  .atlas-illustration > svg { height: 100px; }
  .atlas-story-copy h3 { font-size: 22px; margin-bottom: 10px; }
  .object-story { font-size: 13px; line-height: 1.9; }
  .atlas-visit { margin-top: 14px; }
  .atlas-footer { padding: 9px 22px; }
}
@media (prefers-reduced-motion: reduce) { .object-atlas * { scroll-behavior: auto; } }
</style>
