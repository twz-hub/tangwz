<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, ref, watch } from 'vue'
import {
  GUESTBOOK_CONTENT_LIMIT,
  GUESTBOOK_NICKNAME_LIMIT,
  findGuestbookSensitiveHints,
  type GuestbookReplyTarget,
  type GuestbookSubmitState,
} from '@/lib/guestbook-composer'
import {
  GUESTBOOK_STICKERS_V2,
  recordRecentSticker,
} from '@/lib/guestbook-stickers'
import { safeStorage } from '@/utils'

const GuestbookStickerPopover = defineAsyncComponent(() => import('./GuestbookStickerPopover.vue'))
// Keep the public popover lazy: the compact composer remains cheap until a visitor asks for more.

const props = withDefaults(
  defineProps<{
    content: string
    nickname: string
    replyTarget: GuestbookReplyTarget | null
    posting: boolean
    error: string
    success: string
    submissionState: GuestbookSubmitState
    messages?: ReadonlyArray<{ content: string; nickname?: string }>
    recentTokens?: string[]
  }>(),
  {
    messages: () => [],
    recentTokens: () => [],
  },
)

const emit = defineEmits<{
  'update:content': [value: string]
  'update:nickname': [value: string]
  'cancel-reply': []
  submit: []
  keydown: [event: KeyboardEvent]
}>()

const RECENT_STICKERS_KEY = 'tangwz:gb-recent-stickers'
const visibleStickers = GUESTBOOK_STICKERS_V2.slice(0, 6)
const input = ref<HTMLTextAreaElement | null>(null)
const stickerPanelOpen = ref(false)
const stickerNotice = ref('')
const recentStickers = ref<string[]>(loadRecentStickers())

function loadRecentStickers(): string[] {
  try {
    const raw = safeStorage.get(RECENT_STICKERS_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((token): token is string => typeof token === 'string') : []
  } catch {
    return []
  }
}

const sensitiveHints = computed(() => findGuestbookSensitiveHints(props.nickname, props.content))
const remainingCharacters = computed(() => Math.max(0, GUESTBOOK_CONTENT_LIMIT - props.content.length))
const isNearLimit = computed(() => props.content.length >= GUESTBOOK_CONTENT_LIMIT - 50)
const capacityAnnouncement = computed(() => {
  if (remainingCharacters.value === 0) return `留言已达 ${GUESTBOOK_CONTENT_LIMIT} 字上限，请删减后再继续输入。`
  if (isNearLimit.value) return `留言接近 ${GUESTBOOK_CONTENT_LIMIT} 字上限，剩余不超过 50 字。`
  return ''
})
const targetDescription = computed(() => props.replyTarget
  ? `当前只是在公开留言中回应 @${props.replyTarget.nickname}，不会建立私密线程或发送通知。`
  : '留言会公开显示在留言板上；不填写昵称也可以匿名发布。')

watch(() => props.replyTarget, (target, previous) => {
  if (!target || target === previous) return
  stickerNotice.value = ''
  void nextTick(() => input.value?.focus())
})
watch(() => props.content, () => { stickerNotice.value = '' })

function onContentInput(event: Event): void {
  const target = event.target
  if (!(target instanceof HTMLTextAreaElement)) return
  emit('update:content', target.value)
}

function onNicknameInput(event: Event): void {
  const target = event.target
  if (!(target instanceof HTMLInputElement)) return
  emit('update:nickname', target.value)
}

function onKeydown(event: KeyboardEvent): void {
  emit('keydown', event)
}

function insertSticker(token: string): void {
  const current = props.content
  const separator = current && !/\s$/.test(current) ? ' ' : ''
  const next = `${current}${separator}${token} `
  if (next.length > GUESTBOOK_CONTENT_LIMIT) {
    stickerNotice.value = `留言已达 ${GUESTBOOK_CONTENT_LIMIT} 字，未插入表情包；原文未改动。`
    input.value?.focus()
    return
  }
  emit('update:content', next)
  recentStickers.value = recordRecentSticker(recentStickers.value, token)
  safeStorage.set(RECENT_STICKERS_KEY, JSON.stringify(recentStickers.value))
  stickerNotice.value = ''
  void nextTick(() => input.value?.focus())
}

function toggleStickerPanel(): void {
  stickerPanelOpen.value = !stickerPanelOpen.value
  stickerNotice.value = ''
}

function closeStickerPanel(): void {
  stickerPanelOpen.value = false
}

function submit(): void {
  emit('submit')
}
</script>

<template>
  <section class="gb-composer glass enter" style="--d: 0.16s" :aria-busy="posting">
    <div class="gb-composer-heading">
      <div>
        <label for="guestbook-message" class="gb-composer-label">
          {{ replyTarget ? `回应 @${replyTarget.nickname}` : '留言内容' }}
        </label>
        <p id="guestbook-draft-note" class="gb-composer-subtitle">草稿仅保留在当前页面，刷新或离开后不会自动恢复；离页提醒不等于自动保存。</p>
      </div>
      <span id="guestbook-count" class="gb-composer-count" :class="{ 'is-warn': isNearLimit }">
        {{ content.length }}/{{ GUESTBOOK_CONTENT_LIMIT }}
      </span>
    </div>

    <p class="gb-public-notice" role="note">
      <strong>公开留言</strong> · {{ targetDescription }}
    </p>

    <div v-if="replyTarget" class="gb-reply-context" role="status" aria-live="polite">
      <div class="gb-reply-context-copy">
        <span class="gb-reply-context-label">回应对象</span>
        <strong>@{{ replyTarget.nickname }}</strong>
        <span class="gb-reply-context-quote">{{ replyTarget.content }}</span>
      </div>
      <button class="gb-reply-context-cancel" type="button" @click="emit('cancel-reply')">
        取消回应
      </button>
    </div>

    <textarea
      ref="input"
      id="guestbook-message"
      :value="content"
      class="field gb-composer-textarea"
      rows="3"
      :maxlength="GUESTBOOK_CONTENT_LIMIT"
      placeholder="写点什么…"
      aria-describedby="guestbook-count guestbook-public-note guestbook-draft-note"
      @input="onContentInput"
      @keydown="onKeydown"
    ></textarea>
    <span id="guestbook-public-note" class="sr-only">{{ targetDescription }}</span>

    <p v-if="sensitiveHints.length" class="gb-sensitive-hint" role="status">
      提示：检测到可能包含{{ sensitiveHints.join('、') }}，建议文明友好交流、避免外链或广告。
    </p>
    <p v-if="stickerNotice" class="gb-composer-inline-notice" role="status" aria-live="polite">
      {{ stickerNotice }}
    </p>

    <div class="gb-sticker-toolbar" role="group" aria-label="插入表情包">
      <span class="gb-toolbar-label">表情包</span>
      <span v-if="content.includes('[')" class="gb-toolbar-meta">
        已插入 {{ content.match(/\[[^\]]+\]/g)?.length ?? 0 }} 个
      </span>
      <span class="gb-toolbar-meta">
        <template v-if="content.length === 0">可写 {{ GUESTBOOK_CONTENT_LIMIT }} 字</template>
        <template v-else-if="remainingCharacters === 0">已达上限</template>
        <template v-else>还可输入 {{ remainingCharacters }} 字</template>
      </span>
      <button
        v-for="sticker in visibleStickers"
        :key="sticker.token"
        type="button"
        class="gb-sticker-button"
        :title="`${sticker.key} ${sticker.kaomoji}`"
        :aria-label="`插入${sticker.key}表情包`"
        @click="insertSticker(sticker.token)"
      >
        <span aria-hidden="true">{{ sticker.icon }}</span>
        <span>{{ sticker.key }}</span>
      </button>
      <button
        type="button"
        class="gb-sticker-more"
        :aria-expanded="stickerPanelOpen"
        aria-controls="guestbook-sticker-panel"
        @click="toggleStickerPanel"
      >
        {{ stickerPanelOpen ? '收起表情' : '更多表情 ▾' }}
      </button>
    </div>
    <span class="sr-only" role="status" aria-live="polite" aria-atomic="true">{{ capacityAnnouncement }}</span>

    <GuestbookStickerPopover
      v-if="stickerPanelOpen"
      id="guestbook-sticker-panel"
      :recent-tokens="recentStickers"
      :messages="messages"
      :draft-text="content"
      @select-sticker="insertSticker"
      @select-kaomoji="insertSticker"
      @close="closeStickerPanel"
    />

    <div class="gb-composer-fields">
      <label class="gb-nickname-field">
        <span>昵称</span>
        <input
          :value="nickname"
          class="field"
          type="text"
          :maxlength="GUESTBOOK_NICKNAME_LIMIT"
          placeholder="可匿名"
          aria-label="昵称（可匿名）"
          @input="onNicknameInput"
        />
      </label>
      <button class="btn primary gb-submit-button" type="button" :disabled="posting" @click="submit">
        {{ posting ? (submissionState === 'confirmed' ? '刷新留言中…' : '发布中…') : '发布公开留言' }}
      </button>
    </div>

    <p class="gb-composer-shortcut">Ctrl / ⌘ + Enter 发布 · Enter 换行</p>
    <p v-if="error" class="error gb-composer-feedback" :data-state="submissionState" role="alert">
      {{ error }}
    </p>
    <p v-if="success" class="success gb-composer-feedback" :data-state="submissionState" role="status" aria-live="polite">
      {{ success }}
    </p>
  </section>
</template>

<style scoped>
.gb-composer{display:grid;gap:14px;padding:20px 24px}
.gb-composer-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:14px}
.gb-composer-label{display:block;color:var(--text-strong);font-size:15px;font-weight:600}
.gb-composer-subtitle{margin:4px 0 0;color:rgba(255,255,255,.7);font-size:12px;line-height:1.55}
.gb-composer-count,.gb-toolbar-meta{color:rgba(255,255,255,.68);font-size:12px;font-variant-numeric:tabular-nums}
.gb-composer-count.is-warn{color:var(--accent-pink);font-weight:600}
.gb-public-notice{margin:0;padding:9px 11px;border:1px solid rgba(129,140,248,.28);border-radius:10px;background:rgba(99,102,241,.1);color:rgba(255,255,255,.82);font-size:12.5px;line-height:1.65}
.gb-public-notice strong{color:#c7d2fe}
.gb-reply-context{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;border:1px solid rgba(244,114,182,.32);border-radius:10px;background:rgba(236,72,153,.11);font-size:12.5px}
.gb-reply-context-copy{display:flex;align-items:center;gap:7px;min-width:0;flex-wrap:wrap}
.gb-reply-context-label{color:#fbcfe8}
.gb-reply-context-quote{max-width:100%;overflow:hidden;color:rgba(255,255,255,.68);text-overflow:ellipsis;white-space:nowrap}
.gb-reply-context-cancel{min-height:40px;padding:6px 10px;border:1px solid rgba(251,207,232,.32);border-radius:8px;background:transparent;color:#fbcfe8;cursor:pointer;white-space:nowrap}
.gb-composer-textarea{min-height:96px}
.gb-sensitive-hint,.gb-composer-inline-notice{margin:0;padding:8px 12px;border-radius:8px;font-size:12.5px;line-height:1.55}
.gb-sensitive-hint{color:#fde68a;background:rgba(245,158,11,.12);border:1px solid rgba(245,158,11,.28)}
.gb-composer-inline-notice{color:#c7d2fe;background:rgba(99,102,241,.12);border:1px solid rgba(129,140,248,.28)}
.gb-sticker-toolbar{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.gb-toolbar-label{color:var(--text-normal);font-size:12.5px;font-weight:600}
.gb-sticker-button,.gb-sticker-more{display:inline-flex;align-items:center;gap:4px;min-height:38px;padding:4px 9px;border:1px solid rgba(255,255,255,.14);border-radius:999px;background:rgba(255,255,255,.05);color:var(--text-normal);font-size:12px;cursor:pointer}
.gb-sticker-button:hover,.gb-sticker-button:focus-visible,.gb-sticker-more:hover,.gb-sticker-more:focus-visible{border-color:rgba(129,140,248,.58);background:rgba(99,102,241,.2);color:#fff}
.gb-composer-fields{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:9px}
.gb-nickname-field{display:grid;gap:5px;color:rgba(255,255,255,.7);font-size:12px}
.gb-submit-button{min-height:44px;white-space:nowrap}
.gb-composer-shortcut{margin:0;color:rgba(255,255,255,.58);font-size:11.5px}
.gb-composer-feedback{margin:0;padding:8px 10px;border-inline-start:2px solid currentColor;font-size:13px;line-height:1.55}
.gb-composer :deep(.field){width:100%;min-width:0;padding:10px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(2,6,23,.25);color:var(--text-strong)}
.gb-composer :deep(.field)::placeholder{color:rgba(255,255,255,.54)}
.gb-composer :deep(.field:focus-visible),.gb-composer button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.gb-composer :deep(textarea.field){resize:vertical;line-height:1.7}
.gb-composer :deep(.gb-sticker-popover){margin-top:0}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media (max-width:560px){.gb-composer{padding-inline:16px}.gb-composer-fields{grid-template-columns:1fr}.gb-submit-button{width:100%}.gb-reply-context{align-items:flex-start;flex-direction:column}.gb-reply-context-cancel{width:100%}}
</style>
