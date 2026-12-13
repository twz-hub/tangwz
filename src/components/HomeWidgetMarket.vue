<script setup lang="ts">
import { ref, useId, watch } from 'vue'
import { DEFAULT_HOME_WIDGETS, saveHomeWidgetPreferences, type HomeWidgetKey } from '@/lib/home-widget-market'

const props = defineProps<{ enabled: readonly HomeWidgetKey[]; profileKey: string }>()
const emit = defineEmits<{ 'update:enabled': [enabled: readonly HomeWidgetKey[]] }>()
const titleId = useId()
const message = ref('')
const catalog = {
  music: { name: '音乐与状态', description: '查看公开的音乐与状态。' },
  podcast: { name: '播客', description: '打开播客后可手动播放。' },
  countdown: { name: '倒计时', description: '查看已设置的公开倒计时。' },
} satisfies Record<HomeWidgetKey, { name: string; description: string }>

watch(() => props.profileKey, () => { message.value = '' })

function apply(enabled: readonly HomeWidgetKey[], reset = false): void {
  const saved = saveHomeWidgetPreferences(props.profileKey, enabled)
  message.value = saved
    ? (reset ? '已恢复默认显示。' : '')
    : '无法保存到此浏览器；更改仅对当前页面有效。'
  emit('update:enabled', enabled)
}

function toggle(key: HomeWidgetKey): void {
  apply(DEFAULT_HOME_WIDGETS.filter(widget => widget === key
    ? !props.enabled.includes(widget)
    : props.enabled.includes(widget)))
}
</script>

<template>
  <section class="widget-market" :aria-labelledby="titleId">
    <h2 :id="titleId">工具目录</h2>
    <p>选择在这个主页显示哪些内置工具。设置只保存在此浏览器，两个主页分别保存。显示工具不会自动播放媒体。</p>
    <ul>
      <li v-for="key in DEFAULT_HOME_WIDGETS" :key="key">
        <button
          type="button"
          class="widget-toggle"
          :aria-label="`显示${catalog[key].name}`"
          :aria-pressed="enabled.includes(key)"
          :aria-describedby="`${titleId}-${key}`"
          @click="toggle(key)"
        >
          <span>{{ catalog[key].name }}</span>
          <span class="widget-state" aria-hidden="true">{{ enabled.includes(key) ? '已显示' : '已隐藏' }}</span>
        </button>
        <p :id="`${titleId}-${key}`">{{ catalog[key].description }}</p>
      </li>
    </ul>
    <button type="button" @click="apply(DEFAULT_HOME_WIDGETS, true)">恢复默认显示</button>
    <p class="widget-message" role="status">{{ message }}</p>
  </section>
</template>

<style scoped>
.widget-market {
  min-width: 0;
  color: var(--home-ink);
  overflow-wrap: anywhere;
}
h2 { margin: 0 0 var(--home-space-2); color: var(--home-ink-strong); font-size: var(--home-size-title); font-weight: 500; }
p { margin: var(--home-space-1) 0 0; color: var(--home-ink-muted); font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
ul {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
  gap: var(--home-space-3);
  margin: var(--home-space-3) 0;
  padding: 0;
  list-style: none;
}
li { min-width: 0; }
button {
  min-width: 44px;
  min-height: 44px;
  max-width: 100%;
  padding: var(--home-space-2) var(--home-space-3);
  border: 1px solid var(--home-ink-line);
  border-radius: 6px;
  background: transparent;
  color: var(--home-ink-strong);
  font: inherit;
  overflow-wrap: anywhere;
  cursor: pointer;
}
.widget-toggle { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: var(--home-space-1) var(--home-space-2); width: 100%; text-align: start; }
.widget-state { color: var(--home-ink-muted); font-size: var(--home-size-meta); }
button[aria-pressed='true'] .widget-state, button:active { color: var(--home-accent-soft); }
button:focus-visible { outline: 2px solid var(--home-accent-focus); outline-offset: 3px; }
.widget-message:empty { margin: 0; }
@media (hover: hover) and (pointer: fine) {
  button:hover { color: var(--home-accent-soft); }
}
@media print {
  .widget-market { display: none; }
}
</style>
