<script setup lang="ts">
import { computed } from 'vue'
import type { GuestbookMessage } from '@/lib/api'
import { parseGuestbookStickers } from '@/lib/guestbook-stickers'

const props = defineProps<{
  rootMessage: GuestbookMessage
  replies: GuestbookMessage[]
  formatDate: (timestamp: number) => string
}>()

const emit = defineEmits<{
  reply: [message: GuestbookMessage, isNested: boolean]
}>()

const orderedReplies = computed(() =>
  [...props.replies].sort((first, second) => first.created_at - second.created_at || first.id - second.id),
)

const messagesById = computed(() => {
  const messages = new Map<number, GuestbookMessage>([[props.rootMessage.id, props.rootMessage]])
  for (const message of props.replies) messages.set(message.id, message)
  return messages
})

function authorName(message: GuestbookMessage): string {
  return message.nickname.trim() || '匿名'
}

function replyParent(message: GuestbookMessage): GuestbookMessage | null {
  const parentId = message.parent_id
  if (typeof parentId !== 'number' || parentId === props.rootMessage.id) return null
  return messagesById.value.get(parentId) ?? null
}
</script>

<template>
  <section class="gb-replies" aria-label="留言回复">
    <h3 class="gb-replies-heading">回复 ({{ orderedReplies.length }})</h3>
    <ol class="gb-reply-list">
      <li v-for="message in orderedReplies" :key="message.id" class="gb-reply-card">
        <div class="gb-reply-heading">
          <strong class="gb-reply-author">{{ authorName(message) }}</strong>
          <time class="gb-reply-date" :datetime="new Date(message.created_at).toISOString()">
            {{ props.formatDate(message.created_at) }}
          </time>
        </div>
        <p v-if="replyParent(message)" class="gb-reply-context">
          回复 @{{ authorName(replyParent(message)!) }}
        </p>
        <p class="gb-reply-content">
          <template v-for="(part, index) in parseGuestbookStickers(message.content)" :key="index">
            <span v-if="part.type === 'sticker'" class="gb-reply-sticker" :title="part.sticker.kaomoji">
              <span aria-hidden="true">{{ part.sticker.icon }}</span>
              <span>{{ part.sticker.key }}</span>
            </span>
            <template v-else>{{ part.value }}</template>
          </template>
        </p>
        <button
          class="gb-reply-action"
          type="button"
          :aria-label="`回复 ${authorName(message)}`"
          @click="emit('reply', message, true)"
        >
          回复
        </button>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.gb-replies{display:grid;gap:12px;margin-top:16px;padding-top:16px;border-top:1px solid rgba(255,255,255,.12)}
.gb-replies-heading{font-size:14px;font-weight:600;color:var(--text-normal)}
.gb-reply-list{display:grid;gap:12px;list-style:none;margin:0;padding:0}
.gb-reply-card{display:grid;gap:10px;min-width:0;padding:16px;border:1px solid rgba(255,255,255,.12);border-radius:12px;background:rgba(255,255,255,.055);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
.gb-reply-heading{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap}
.gb-reply-author{font-size:14px;color:var(--accent-soft)}
.gb-reply-date{font-size:12px;color:var(--text-normal);font-variant-numeric:tabular-nums}
.gb-reply-context{font-size:13px;color:var(--text-normal)}
.gb-reply-content{min-width:0;color:var(--text-strong);font-size:14px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere}
.gb-reply-sticker{display:inline-flex;align-items:center;gap:4px;margin:0 2px;padding:2px 8px;border:1px solid rgba(244,114,182,.3);border-radius:999px;background:rgba(236,72,153,.12);color:#fbcfe8;font-size:12px;vertical-align:baseline}
.gb-reply-action{justify-self:start;min-width:44px;min-height:44px;padding:0 14px;border:1px solid rgba(255,255,255,.16);border-radius:12px;background:rgba(255,255,255,.06);color:var(--text-normal);font:inherit;font-size:13px;cursor:pointer}
.gb-reply-action:hover{background:rgba(255,255,255,.1);color:var(--text-strong)}
.gb-reply-action:focus-visible{outline:2px solid #fbbf24;outline-offset:2px}
@media(max-width:560px){.gb-reply-card{padding:14px}.gb-reply-heading{gap:6px}}
</style>
