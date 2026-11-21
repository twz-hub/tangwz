<script setup lang="ts">
import { SHELF_BOOKS, type ShelfBookId } from '@/nest/bookshelf-catalog'

defineProps<{ selected: ShelfBookId; busy?: boolean }>()
const emit = defineEmits<{ choose: [id: ShelfBookId] }>()
</script>

<template>
  <nav class="shelf-picker" aria-label="书本">
    <button v-for="item in SHELF_BOOKS" :key="item.id" type="button" :style="{ '--spine-color': item.color }" :aria-pressed="selected === item.id" :disabled="busy" :data-shelf-book="item.id" @click="emit('choose', item.id)">
      <span class="picker-thread" aria-hidden="true"></span>
      <span class="picker-title">{{ item.title }}</span>
      <small>{{ item.kind === 'journal' ? '我们的记录' : item.kind === 'story' ? '睡前故事' : '四季诗笺' }}</small>
    </button>
  </nav>
</template>

<style scoped>
.shelf-picker { position: absolute; right: 4px; top: 52px; z-index: 12; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 17px 15px; width: min(660px, calc(100vw - 48px)); max-height: min(70dvh, 580px); overflow: auto; overscroll-behavior: contain; padding: 22px; border: 1px solid #d5ddcd29; border-radius: 3px; background: #19231f; box-shadow: 0 15px 45px #0007; }
.shelf-picker button { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 9px; min-width: 0; min-height: 135px; padding: 20px 12px 14px 16px; border: 1px solid #eee5cc33; border-radius: 1px 4px 4px 1px; background: color-mix(in srgb, var(--spine-color) 42%, #101b18); color: #f5ebcf; box-shadow: inset 5px 0 #0002, 3px 2px #d0d0be88; font: 14px/1.65 Georgia, 'Songti SC', SimSun, serif; cursor: pointer; letter-spacing: 0; }
.shelf-picker button:hover, .shelf-picker button[aria-pressed=true] { outline: 1px solid #eadcaa; outline-offset: 3px; }
.shelf-picker button:focus-visible { outline: 2px solid #c3e1cb; outline-offset: 3px; }
.shelf-picker button:disabled { cursor: default; opacity: .4; }
.picker-title { overflow-wrap: anywhere; text-align: center; }.shelf-picker small { font: 10px/1.5 system-ui, sans-serif; color: #eee6d3; }
.picker-thread { position: absolute; top: 0; right: 12px; width: 5px; height: 17px; background: #d1b07d; }
@media (max-width: 759px) { .shelf-picker { top: 45px; right: 0; width: min(420px, calc(100vw - 24px)); grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px 12px; padding: 18px; }.shelf-picker button { min-height: 122px; font-size: 12px; } }
@media (max-height: 539px) { .shelf-picker { max-height: calc(100dvh - 84px); }.shelf-picker button { min-height: 105px; } }
</style>
