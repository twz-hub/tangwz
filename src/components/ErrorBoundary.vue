<script setup lang="ts">
import { onErrorCaptured, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { reportCapturedError } from '@/lib/telemetry'

/** 捕获子树渲染错误，给出兜底 UI 而不是整页白屏 */
const error = ref(false)
const route = useRoute()
watch(() => route.fullPath, () => { error.value = false })

onErrorCaptured((err: unknown) => {
  reportCapturedError(err)
  console.error('[view error]', err)
  error.value = true
  return false
})

function reload(): void {
  error.value = false
  window.location.reload()
}
</script>

<template>
  <div v-if="error" class="crash glass" role="alert">
    <p class="crash-title">这一页出了点小问题</p>
    <p class="crash-sub">页面暂时无法正常显示，请刷新后重试。</p>
    <div class="crash-actions">
      <button class="crash-btn" type="button" @click="reload">刷新页面</button>
      <RouterLink class="crash-btn" to="/">回主页</RouterLink>
    </div>
  </div>
  <slot v-else />
</template>

<style scoped>
.crash {
  width: min(420px, 100%);
  margin: 16vh auto 0;
  padding: 34px 30px;
  display: grid;
  justify-items: center;
  gap: 10px;
  text-align: center;
}

.crash-title {
  font-size: 18px;
  color: var(--text-strong);
}

.crash-sub {
  font-size: 13px;
  color: var(--text-dim);
  word-break: break-all;
}

.crash-actions {
  margin-top: 12px;
  display: flex;
  gap: 12px;
}

.crash-btn {
  display: inline-flex;
  align-items: center;
  min-width: 44px;
  min-height: 44px;
  padding: 9px 20px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: linear-gradient(145deg, rgba(255, 255, 255, 0.1), rgba(255, 255, 255, 0.04));
  color: var(--text-normal);
  font-size: 13.5px;
  cursor: pointer;
  transition:
    background 0.2s,
    transform 0.25s var(--ease-spring);
}

.crash-btn:focus-visible {
  outline: 2px solid var(--accent-soft);
  outline-offset: 2px;
}

.crash-btn:hover {
  background: var(--glass-hover);
  color: var(--text-strong);
  transform: translateY(-1px);
}
</style>
