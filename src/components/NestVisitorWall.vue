<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId } from 'vue'
import { visitorMoods, type VisitorMood, type VisitorReactionResult } from '@/nest/visitor-reaction'
import {
  createVisitorWallEntry, isVisitorWallFeaturedCard, manageVisitorWallFavorite, nextVisitorWallFeature,
  toggleVisitorWallFavorite, visitorWallFeature, visitorWallReactionText, VISITOR_WALL_CAPACITY, VISITOR_WALL_TEMPLATES,
  type VisitorWallEntry, type VisitorWallFavoriteAction, type VisitorWallFeature, type VisitorWallFeaturedCard, type VisitorWallTemplate,
} from '@/nest/visitor-wall'

const props = defineProps<{ available: boolean; react: (mood: VisitorMood) => VisitorReactionResult }>()
const emit = defineEmits<{ close: [] }>()
const id = useId()
const panel = ref<HTMLDialogElement>()
const feature = shallowRef<VisitorWallFeature | undefined>(visitorWallFeature(new Date()))
type Preview = Readonly<{ card: VisitorWallTemplate }>
const selected = shallowRef<Preview>()
const favorites = shallowRef<readonly VisitorWallFeaturedCard[]>(Object.freeze([]))
const favorited = computed(() => favorites.value.some(card => card === selected.value?.card))
const status = ref('')
const notes = ref<Array<VisitorWallEntry & { id: number }>>([])
const full = computed(() => notes.value.length >= VISITOR_WALL_CAPACITY)
const greeting = computed(() => visitorMoods.find(option => option.value === selected.value?.card.mood)?.label)
let nextId = 0
let closed = false
let locked = false
let previousFocus: HTMLElement | null = null
let background: HTMLElement | null = null
let previousInert = false
let previousOverflow = ''

let previewRevision = 0
function showPreview(card?: VisitorWallTemplate): void {
  // A cleared preview can return to the same card or to no selection at all.
  previewRevision++
  selected.value = card ? Object.freeze({ card }) : undefined
  status.value = ''
}

function reset(): void {
  showPreview()
  notes.value = []
}

function release(): void {
  // Clearing posted notes is independent of the dialog's private bookmarks.
  favorites.value = Object.freeze([])
  feature.value = undefined
  document.removeEventListener('visibilitychange', visibilityChanged)
  if (panel.value?.open) panel.value.close()
  if (!locked) return
  locked = false
  document.body.style.overflow = previousOverflow
  if (background) background.inert = previousInert
  if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
}

function close(): void {
  if (closed) return
  closed = true
  reset()
  release()
  emit('close')
}

function composing(event: Event): boolean {
  const key = event as KeyboardEvent
  return key.isComposing || key.keyCode === 229
}

function usable(event: MouseEvent): boolean {
  return locked && !closed && !!panel.value?.open && !document.hidden && event?.type === 'click' && event.isTrusted === true && !composing(event)
}

function select(event: MouseEvent, card: typeof VISITOR_WALL_TEMPLATES[number]): void {
  if (!usable(event) || !VISITOR_WALL_TEMPLATES.includes(card)) return
  showPreview(card)
}

function favoriteClick(preview: Preview) {
  return (event: MouseEvent) => {
    if (!usable(event) || !preview || selected.value !== preview) return
    const next = toggleVisitorWallFavorite(favorites.value, preview.card)
    if (!next) return
    favorites.value = next
    // Keep showing the same card while retiring every action from the old preview.
    showPreview(preview.card)
    status.value = `已${favorited.value ? '收藏' : '取消收藏'}「${preview.card.label}」。`
  }
}

function favoritePreviewClick(card: VisitorWallFeaturedCard) {
  const revision = previewRevision
  return (event: MouseEvent) => {
    if (!usable(event) || previewRevision !== revision || !isVisitorWallFeaturedCard(card) || !favorites.value.includes(card)) return
    showPreview(card)
  }
}

const favoriteActions = { up: '上移', down: '下移', remove: '移除' } as const

function manageFavoriteClick(card: VisitorWallFeaturedCard, action: VisitorWallFavoriteAction) {
  const revision = previewRevision
  return (event: MouseEvent) => {
    if (!usable(event) || previewRevision !== revision) return
    const next = manageVisitorWallFavorite(favorites.value, card, action)
    if (!next) return
    const removing = action === 'remove'
    const position = (removing ? favorites.value : next).indexOf(card)
    favorites.value = next
    // Retire the old post and greeting handlers even when the preview stays visible.
    showPreview(removing && selected.value?.card === card ? undefined : selected.value?.card)
    status.value = removing ? `已从收藏中移除「${card.label}」。` : `「${card.label}」已移至第 ${position + 1} 位。`

    // A keyed row can move, disappear, or leave the active button disabled.
    const button = event.currentTarget as HTMLButtonElement | null
    if (button && button === document.activeElement) void nextTick(() => {
      if (!usable(event) || previewRevision !== revision + 1) return
      if (button.isConnected && !button.disabled) return button.focus()
      const target = next[position] ?? next.at(-1)
      panel.value?.querySelector<HTMLButtonElement>(target ? `[data-favorite="${target.id}"]` : '.featured')?.focus()
    })
  }
}

function featureClick(pick: VisitorWallFeature, action: 'preview' | 'next' | 'switch') {
  return (event: MouseEvent) => {
    if (!usable(event) || !pick || feature.value !== pick) return
    if (action === 'preview') {
      showPreview(pick.card)
    } else if (action === 'next' || action === 'switch') {
      const next = nextVisitorWallFeature(pick, action === 'switch')
      if (!next) return
      // Even a full cycle must retire the old preview and its captured actions.
      feature.value = next
      showPreview()
    }
  }
}

function postClick(preview: Preview, greet = false) {
  return (event: MouseEvent) => {
    if (!usable(event) || !preview || full.value || selected.value !== preview || (greet && !props.available)) return
    showPreview()
    const entry = createVisitorWallEntry(preview.card.id, greet ? props.react : undefined)
    if (!entry || closed || document.hidden) return
    notes.value.unshift({ ...entry, id: nextId++ })
    status.value = `「${entry.template.label}」已贴上。${entry.reaction ? visitorWallReactionText(entry.reaction) : ''}`
  }
}

function remove(event: MouseEvent, noteId: number): void {
  if (!usable(event)) return
  notes.value = notes.value.filter(note => note.id !== noteId)
  status.value = '已取下纸条。'
}

function keydown(event: KeyboardEvent): void {
  event.stopPropagation()
  if (composing(event)) {
    // Never turn an IME confirmation keystroke into an implicit dialog action.
    if (event.key === 'Enter' || event.key === 'Escape') event.preventDefault()
    return
  }
  if (event.key === 'Escape') { event.preventDefault(); close() }
}

function cancel(event: Event): void {
  event.preventDefault()
  if (!composing(event)) close()
}

function visibilityChanged(): void {
  if (document.hidden) close()
}

onMounted(() => {
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  try {
    panel.value?.showModal()
    if (!panel.value?.open) { close(); return }
  } catch { close(); return }
  previousOverflow = document.body.style.overflow
  background = document.getElementById('app')
  if (background) { previousInert = background.inert; background.inert = true }
  document.body.style.overflow = 'hidden'
  locked = true
  document.addEventListener('visibilitychange', visibilityChanged)
  if (document.hidden) close()
})
onBeforeUnmount(() => {
  closed = true
  reset()
  release()
})
</script>

<template>
  <Teleport to="body">
    <dialog ref="panel" class="visitor-wall" data-private-surface :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-privacy`" @keydown="keydown" @keyup.stop @cancel="cancel" @close="close">
      <header>
        <h2 :id="`${id}-title`">本次访问的本机留言墙</h2>
        <button type="button" class="close" autofocus aria-label="关闭并清空本机留言墙" @click="close">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z" /></svg>
        </button>
      </header>
      <div class="wall-content">
        <p :id="`${id}-privacy`" class="privacy">纸条和收藏仅在当前弹窗可见，不会上传、发送给站主或共享给其他访客。关闭、切到后台或离开即清空。</p>
        <fieldset>
          <legend>选一张写好的纸条</legend>
          <div class="templates">
            <button v-for="card in VISITOR_WALL_TEMPLATES" :key="card.id" type="button" :aria-pressed="selected?.card === card" @click="select($event, card)">{{ card.label }}</button>
          </div>
        </fieldset>
        <fieldset v-if="feature">
          <legend>{{ feature.holiday ? '节日' : '日常' }}纸条精选</legend>
          <small>打开时按本地日期推荐，节日纸条全年可选。预览后可以收藏，不占纸条墙的位置。</small>
          <div class="form-row">
            <button type="button" class="featured" :aria-pressed="selected?.card === feature.card" :onClick="featureClick(feature, 'preview')">
              <span aria-live="polite" aria-atomic="true">预览「{{ feature.card.label }}」</span>
            </button>
            <button type="button" :onClick="featureClick(feature, 'next')">换一张</button>
            <button type="button" :onClick="featureClick(feature, 'switch')">{{ feature.holiday ? '看日常纸条' : '看节日纸条' }}</button>
          </div>
        </fieldset>
        <fieldset v-if="favorites.length">
          <legend>本次收藏 · {{ favorites.length }} 张</legend>
          <ol class="favorites" aria-label="收藏顺序">
            <li v-for="(card, index) in favorites" :key="card.id">
              <div class="form-row">
                <button type="button" :data-favorite="card.id" :aria-pressed="selected?.card === card" :onClick="favoritePreviewClick(card)">预览收藏「{{ card.label }}」</button>
                <div class="templates">
                  <button v-for="(label, action) in favoriteActions" :key="action" type="button"
                    :aria-label="`${label}收藏「${card.label}」`"
                    :disabled="(action === 'up' && index === 0) || (action === 'down' && index === favorites.length - 1)"
                    :onClick="manageFavoriteClick(card, action)">{{ label }}</button>
                </div>
              </div>
            </li>
          </ol>
        </fieldset>
        <div v-if="selected" class="preview">
          <p class="message">{{ selected.card.text }}</p>
          <button v-if="isVisitorWallFeaturedCard(selected.card)" type="button" :aria-pressed="favorited" :onClick="favoriteClick(selected)">{{ favorited ? '取消收藏' : '收藏' }}「{{ selected.card.label }}」</button>
          <div class="form-row end">
            <button type="button" class="add" :disabled="full" :onClick="postClick(selected)">只贴纸条</button>
            <button type="button" :disabled="full || !available" :onClick="postClick(selected, true)">贴上并招呼麦麦 · {{ greeting }}</button>
          </div>
          <small>{{ available ? '招呼只传递固定情绪。5 秒冷却期间仍可贴纸条，不会自动重试。' : '场景暂不可用，仍可只贴纸条。' }}</small>
        </div>
        <p class="result" role="status" aria-live="polite" aria-atomic="true">{{ status }}</p>
        <div class="form-row">
          <strong>纸条墙 · {{ notes.length }} / {{ VISITOR_WALL_CAPACITY }}</strong>
          <button v-if="notes.length" type="button" @click="usable($event) && reset()">清空纸条</button>
        </div>
        <p v-if="full">墙已满，取下一张就能贴新的。</p>
        <ol v-if="notes.length" class="notes" aria-label="仅你可见的本机留言">
          <li v-for="(note, index) in notes" :key="note.id">
            <strong>{{ note.template.label }}</strong>
            <p class="message">{{ note.template.text }}</p>
            <small v-if="note.reaction">{{ visitorWallReactionText(note.reaction) }}</small>
            <button type="button" :aria-label="`取下第 ${index + 1} 张纸条`" @click="remove($event, note.id)">取下</button>
          </li>
        </ol>
        <p v-else class="empty">这里还是空的。选好纸条后，点「只贴纸条」就能把它留在墙上。</p>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
.visitor-wall { position: fixed; inset: 0; margin: auto; box-sizing: border-box; width: min(540px, calc(100% - 24px)); max-height: calc(100dvh - 24px); padding: 0; overflow: auto; overscroll-behavior: contain; border: 1px solid #ffffff45; border-radius: 10px; background: #192b27; color: #f5f5ed; letter-spacing: 0; box-shadow: 0 16px 70px #061b1866; }
.visitor-wall::backdrop { background: #0813119c; }
header { display: flex; align-items: center; gap: 8px; padding: 10px 10px 10px 20px; border-bottom: 1px solid #ffffff26; }
h2 { margin: 0; font: 500 19px/1.5 'Songti SC', SimSun, serif; }
button { min-height: 44px; min-width: 44px; max-width: 100%; padding: 8px 10px; border: 1px solid #ffffff40; border-radius: 6px; background: transparent; color: #fff; font: inherit; cursor: pointer; touch-action: manipulation; overflow-wrap: anywhere; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
button:hover { background: #ffffff12; } button:disabled { opacity: .55; cursor: default; }
.close { display: grid; place-items: center; margin-left: auto; flex: 0 0 44px; border: 0; }
.wall-content { padding: 16px 20px; font-size: 14px; line-height: 1.65; }
.privacy { margin: 0 0 12px; color: #e0e8df; }
.empty { color: #d3e0d8; }
.notes { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(170px, 100%), 1fr)); gap: 16px; margin: 16px 0; padding: 0; list-style: none; }
.notes li { position: relative; padding: 16px 14px 10px; background: #f4ebd7; color: #253a32; border-radius: 2px 2px 12px; box-shadow: 0 5px 9px #071b1640; }
.notes li:nth-child(even) { background: #deeadf; }
.notes li::before { content: ''; position: absolute; top: -5px; left: calc(50% - 22px); width: 44px; height: 12px; background: #dec48bd9; transform: rotate(-4deg); }
.notes small, .notes button { color: inherit; } .notes button { border: 0; text-decoration: underline; }
.message { margin: 6px 0; overflow-wrap: anywhere; font: 500 16px/1.6 'Songti SC', SimSun, serif; }
fieldset { padding: 0; margin: 0 0 16px; border: 0; min-width: 0; } legend { margin-bottom: 8px; }
.templates { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.favorites { margin: 0; padding-inline-start: 1.5em; }
.favorites .form-row > * { flex: 1 1 12em; min-width: 0; }
button[aria-pressed='true'] { background: #425b4c; border-color: #fff; font-weight: 650; }
.preview { border-left: 2px solid #dec48b; padding-left: 12px; }
.preview small { margin-top: 8px; }
small { display: block; color: #c1d0c7; font-size: 12px; overflow-wrap: anywhere; }
.form-row { margin-top: 12px; flex-wrap: wrap; gap: 8px; }
.add { background: #385445; } .result { margin: 10px 0; overflow-wrap: anywhere; }
@media (max-height: 430px) { .wall-content { padding: 10px 16px; } .privacy, fieldset { margin-bottom: 10px; } }
</style>
