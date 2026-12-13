<script setup lang="ts">
import { useId } from 'vue'
import { CAT_OUTFIT_OPTIONS, type CatOutfit } from '@/nest/cat-outfits'

const props = defineProps<{ selected: CatOutfit }>()
const id = useId()
const emit = defineEmits<{ select: [outfit: CatOutfit] }>()

function choose(outfit: CatOutfit): void {
  if (outfit !== props.selected) emit('select', outfit)
}

const icons: Record<CatOutfit, string> = {
  none: 'M5 5l14 14M19 5 5 19',
  bow: 'M12 12 5 7 4 13l8-1m0 0 7-5 1 6-8-1m0 0v3',
  scarf: 'M6 5c0 5 12 5 12 0M6 5v4l3 2v8l3-2 3 2v-8l3-2V5',
}
</script>

<template>
  <section class="cat-outfits" :aria-labelledby="`${id}-title`">
    <h2 :id="`${id}-title`">麦麦的小装扮</h2>
    <p class="intro">挑一件轻巧的小饰物，随时换回原来的样子。</p>
    <div class="options" role="group" aria-label="选择麦麦的装扮">
      <button
        v-for="option in CAT_OUTFIT_OPTIONS"
        :key="option.id"
        type="button"
        class="option"
        :class="{ selected: props.selected === option.id }"
        :aria-pressed="props.selected === option.id"
        :aria-label="`${option.label}：${option.description}`"
        @click="choose(option.id)"
      >
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
          <path :d="icons[option.id]" />
        </svg>
        <span>{{ option.label }}</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.cat-outfits { min-width: 0; color: #fff; font-size: 14px; line-height: 1.55; }
h2 { margin: 0 0 4px; font-size: 16px; font-weight: 550; }
.intro { margin: 0 0 10px; color: #e0e8df; }
.options { display: flex; flex-wrap: wrap; gap: 8px; }
.option { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-width: 88px; min-height: 44px; padding: 7px 12px; border: 1px solid #ffffff50; border-radius: 6px; background: transparent; color: #fff; font: inherit; cursor: pointer; touch-action: manipulation; }
.option:hover { background: #ffffff12; }
.option.selected { border-color: #ffffffbd; background: #ffffff17; box-shadow: inset 0 0 0 1px #ffffff30; }
.option:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
svg { flex: 0 0 22px; color: #fff; }
</style>
