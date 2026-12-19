<script lang="ts">
import { createHomeFootprintStore, isPublicFootprintPath, type HomeFootprint, type HomeFootprintStorage } from '@/lib/home-footprints'

const publicPages: Record<string, string> = {
  '/': '共同主页', '/tangwz': 'Tangwz 主页', '/lixq': 'Lixq 主页',
  '/blog': '博客', '/love': '情侣空间', '/guestbook': '留言板', '/about': '关于',
}
// 只在本模块内存中兜底；不使用访客标识，不在其他页面安装常驻记录器。
let session: ReturnType<typeof createHomeFootprintStore> | undefined
function getSession(): ReturnType<typeof createHomeFootprintStore> {
  if (session) return session
  let storage: HomeFootprintStorage | undefined
  try { storage = window.sessionStorage } catch { /* private/blocked storage stays memory-only */ }
  session = createHomeFootprintStore(storage)
  return session
}
</script>

<script setup lang="ts">
import { onMounted, onUnmounted, ref, useId, watch } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps<{ active: boolean; profileKey: string; initialHomePath?: string }>()
const router = useRouter()
const titleId = useId()
const scopeId = useId()
const enabled = ref(false)
const visits = ref<HomeFootprint[]>([])
const volatile = ref(false)
const eraseFailed = ref(false)
let mounted = false
let disposed = false
let removeHook: (() => void) | undefined

function publish(): void {
  const state = getSession().snapshot()
  enabled.value = state.enabled
  visits.value = state.visits
  volatile.value = state.volatile
  eraseFailed.value = state.eraseFailed
}
function restore(): void {
  const store = getSession()
  if (!store.loaded) store.restore()
  publish()
}
function record(path: unknown): void {
  if (disposed || !mounted || !props.active || !isPublicFootprintPath(path)) return
  const store = getSession()
  const before = store.snapshot().visits[0]?.path
  if (before === path) return
  store.record(path)
  publish()
}
function stop(): void {
  removeHook?.()
  removeHook = undefined
}
function syncActive(): void {
  stop()
  if (!mounted || disposed || !props.active) return
  restore()
  publish()
  if (!getSession().snapshot().enabled) return
  // afterEach 仅接收已完成的导航；失败/取消不留下足迹。离开主页后由卸载清理。
  removeHook = router.afterEach((to, _from, failure) => {
    if (!failure && to.name !== 'not-found') record(to.path)
  })
  if (router.currentRoute.value.meta.profile === props.profileKey) record(router.currentRoute.value.path)
}
function enable(): void {
  if (disposed || !mounted || !props.active || getSession().snapshot().enabled) return
  getSession().enable()
  const origin = props.initialHomePath === `/${props.profileKey}` ? props.initialHomePath : ''
  if (origin) record(origin)
  syncActive()
}
function deleteAndDisable(): void {
  if (disposed || !mounted) return
  stop()
  getSession().deleteAndDisable()
  publish()
}
watch(() => [props.active, props.profileKey], syncActive, { flush: 'sync' })
onMounted(() => { mounted = true; syncActive() })
onUnmounted(() => {
  disposed = true
  stop()
  // 仅保留用户明确启用的有界会话副本；组件自身不再持有可显示的历史。
  visits.value = []
})
function label(path: string): string {
  return publicPages[path] ?? `文章 · ${path.slice('/blog/'.length)}`
}
function dateLabel(at: number): string {
  return new Date(at).toLocaleString('zh-CN', { hour12: false })
}
</script>

<template>
  <section class="home-footprints" :aria-labelledby="titleId">
    <h2 :id="titleId">本机足迹 · 从主页出发</h2>
    <p :id="scopeId" class="footprints-scope">
      默认关闭。开启后，仅在此管理工具打开时记录从入口个人主页开始的足迹，以及管理工具触发的下一次公开页面导航；不会监控其他后续浏览，也不补记开启之前或管理工具离开后的页面。
      最多保存 12 个不同的公开地址（文章仅保存合法 slug）和最后一次不同页面访问时间，不保存查询词、锚点、正文、身份或设备信息，不生成指纹，不上传或请求历史数据。
      数据与开启状态仅存当前标签页的 sessionStorage，两人主页共用；浏览器恢复标签页时可能恢复这些数据。小窝、待办、旅行、回忆册和管理页不记录。
    </p>
    <div class="footprints-actions">
      <button v-if="!enabled" type="button" :disabled="!active" :aria-describedby="scopeId" @click="enable">同意并开启本标签页记录</button>
      <button type="button" @click="deleteAndDisable">删除全部足迹并关闭记录</button>
    </div>
    <p class="footprints-state" role="status">
      {{ enabled ? `已开启 · ${visits.length} / 12 个公开地址` : '记录已关闭，不会写入新的足迹。' }}
      <template v-if="volatile">浏览器存储不可用或数据损坏，仅在本次页面会话内存中保留；刷新后可能丢失。</template>
      <template v-if="eraseFailed">浏览器拒绝删除存储，内存已清空并停止记录，但旧副本可能在刷新后恢复。请在浏览器中清除此站点的数据。</template>
    </p>
    <ol v-if="enabled && visits.length" class="footprints-list">
      <li v-for="visit in visits" :key="visit.path">
        <RouterLink :to="visit.path">{{ label(visit.path) }}</RouterLink>
        <time :datetime="new Date(visit.at).toISOString()">{{ dateLabel(visit.at) }}</time>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.home-footprints { min-width: 0; color: var(--home-ink); }
h2 { color: var(--home-ink-strong); font-size: var(--home-size-title); font-weight: 500; }
.footprints-scope,.footprints-state,time { color: var(--home-ink-muted); font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
.footprints-scope,.footprints-state,.footprints-list { margin-top: var(--home-space-3); }
.footprints-actions { display: flex; flex-wrap: wrap; gap: var(--home-space-3); margin-top: var(--home-space-3); }
button { min-height: 44px; max-width: 100%; padding: 8px 14px; border: 1px solid var(--home-ink-line); border-radius: 6px; background: transparent; color: var(--home-ink); font: inherit; cursor: pointer; }
button:disabled { cursor: default; }
.footprints-list { padding: 0; list-style: none; }
li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px var(--home-space-3); align-items: center; }
a { display: inline-flex; align-items: center; min-height: 44px; color: var(--home-ink-strong); border-radius: 4px; }
time { font-family: var(--home-font-mono); font-variant-numeric: tabular-nums; }
.home-footprints :is(p, h2, a, time, button) { min-width: 0; overflow-wrap: anywhere; }
button:focus-visible,a:focus-visible { outline: 2px solid var(--home-accent-focus); outline-offset: 4px; }
button:active,a:active { color: var(--home-accent-soft); }
@media (hover: hover) and (pointer: fine) { button:not(:disabled):hover,a:hover { color: var(--home-accent-soft); } }
</style>
