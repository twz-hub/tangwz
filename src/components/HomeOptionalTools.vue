<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef, useId, watch, type Component } from 'vue'
import { loadHomeWidgetPreferences, type HomeWidgetKey } from '@/lib/home-widget-market'

const props = defineProps<{ profileKey: string; active: boolean; managementMode?: boolean }>()
const profileKey = computed(() => props.profileKey)
let homeDisposed = false
const footprintsId = useId()
const initialHomePath = computed(() => props.profileKey === 'lixq' ? '/lixq' : props.profileKey === 'tangwz' ? '/tangwz' : '')
const footprintsOpen = ref(false)
const footprintsLoading = ref(false)
const footprintsError = ref(false)
const footprintsComponent = shallowRef<Component>()
// 足迹代码仅由显式打开加载；不进入 Home 的冷启动静态依赖闭包。
async function toggleFootprints(): Promise<void> {
  footprintsOpen.value = !footprintsOpen.value
  if (footprintsOpen.value) await loadFootprints()
}
async function loadFootprints(): Promise<void> {
  if (homeDisposed || !props.active || !footprintsOpen.value || footprintsComponent.value || footprintsLoading.value) return
  footprintsLoading.value = true
  footprintsError.value = false
  try {
    const component = await import('@/components/HomeFootprints.vue')
    if (!homeDisposed) footprintsComponent.value = component.default
  } catch {
    if (!homeDisposed) footprintsError.value = true
  } finally {
    if (!homeDisposed) footprintsLoading.value = false
  }
}
watch(() => props.active, value => { if (!value) footprintsOpen.value = false }, { flush: 'sync' })
// 三项可选工具共用一行入口；模块只在点击后导入，不预取音频或挂载隐藏播放器。
const homeTools = [
  { key: 'music', label: '音乐与状态' },
  { key: 'podcast', label: '播客' },
  { key: 'countdown', label: '倒计时' },
  { key: 'market', label: '小组件市场' },
] as const
const enabledWidgets = ref<readonly HomeWidgetKey[]>(loadHomeWidgetPreferences(profileKey.value))
const visibleHomeTools = computed(() => homeTools.filter(tool => tool.key === 'market' || enabledWidgets.value.includes(tool.key)))
function updateWidgets(enabled: readonly HomeWidgetKey[]): void {
  enabledWidgets.value = enabled
}
watch(profileKey, key => { enabledWidgets.value = loadHomeWidgetPreferences(key) }, { flush: 'sync' })
type HomeToolKey = typeof homeTools[number]['key']
const loadMediaTools = () => import('@/lib/home-media-tools')
const homeToolsId = useId()
const selectedHomeTool = ref<HomeToolKey>()
const homeToolComponent = shallowRef<Component>()
const homeToolLoading = ref(false)
const homeToolError = ref(false)
let homeToolRevision = 0
const homeToolsActive = computed(() => !homeDisposed && props.active)
const homeToolBindings = computed(() => ({
  active: homeToolsActive.value,
  profileKey: profileKey.value,
  enabled: enabledWidgets.value,
  'onUpdate:enabled': updateWidgets,
  ...(selectedHomeTool.value === 'music' && props.managementMode ? { managementMode: true } : {}),
}))

function closeHomeTool(): void {
  homeToolRevision += 1
  selectedHomeTool.value = undefined
  homeToolComponent.value = undefined
  homeToolLoading.value = false
  homeToolError.value = false
}

async function loadHomeTool(key: HomeToolKey): Promise<void> {
  if (homeDisposed || !homeToolsActive.value || selectedHomeTool.value !== key || homeToolLoading.value) return
  const revision = ++homeToolRevision
  const requestProfile = profileKey.value
  const isCurrent = (): boolean => !homeDisposed && homeToolsActive.value
    && revision === homeToolRevision && requestProfile === profileKey.value && selectedHomeTool.value === key
  homeToolLoading.value = true
  homeToolError.value = false
  try {
    const component = (await loadMediaTools())[key]
    if (isCurrent()) homeToolComponent.value = component
  } catch {
    if (isCurrent()) homeToolError.value = true
  } finally {
    if (isCurrent()) homeToolLoading.value = false
  }
}

function toggleHomeTool(key: HomeToolKey): void {
  if (homeDisposed || !homeToolsActive.value || (key !== 'market' && !enabledWidgets.value.includes(key))) return
  const closing = selectedHomeTool.value === key
  closeHomeTool()
  if (closing) return
  selectedHomeTool.value = key
  void loadHomeTool(key)
}


watch(() => [props.profileKey, props.active], () => {
  closeHomeTool()
  footprintsOpen.value = false
}, { flush: 'sync' })
onUnmounted(() => { homeDisposed = true; closeHomeTool() })
</script>

<template>
  <div class="optional-tools">
          <section class="home-tools enter" style="--d: 0.16s" aria-label="可选主页工具">
            <div class="home-tools-row" role="group" aria-label="音乐与状态、播客和倒计时">
              <button
                v-for="tool in visibleHomeTools"
                :key="tool.key"
                type="button"
                class="home-tool-button"
                :aria-expanded="selectedHomeTool === tool.key"
                :aria-controls="`${homeToolsId}-${tool.key}`"
                @click="toggleHomeTool(tool.key)"
              >{{ tool.label }}</button>
            </div>
            <div
              v-if="selectedHomeTool"
              :id="`${homeToolsId}-${selectedHomeTool}`"
              class="home-tool-content"
              :aria-busy="homeToolLoading"
            >
              <p v-if="homeToolLoading" class="home-tool-state" role="status">正在打开工具…</p>
              <div v-else-if="homeToolError" class="home-tool-state">
                <p role="alert">工具代码暂时无法加载，请检查网络后重试；尚未打开播放器或读取媒体。</p>
                <button type="button" class="home-tool-button" @click="loadHomeTool(selectedHomeTool)">重试加载</button>
              </div>
              <component
                :is="homeToolComponent"
                v-else-if="homeToolComponent"
                :key="`${profileKey}-${selectedHomeTool}`"
              v-bind="homeToolBindings"
              />
            </div>
          </section>
          <section class="home-footprints-host enter" style="--d: 0.16s" aria-live="polite">
            <button
              type="button"
              class="footprints-open"
              :aria-expanded="footprintsOpen"
              :aria-controls="footprintsId"
              @click="toggleFootprints"
            >{{ footprintsOpen ? '隐藏本机足迹' : '查看本机足迹（可选）' }}</button>
            <div v-if="footprintsOpen" :id="footprintsId">
            <p v-if="footprintsLoading" class="footprints-loader" role="status">正在打开本机足迹说明…</p>
            <div v-else-if="footprintsError" class="footprints-loader"><p role="status">本机足迹暂时无法打开；没有读取或写入任何数据。</p><button type="button" class="home-tool-button" @click="loadFootprints">重试打开足迹</button></div>
            <component
              :is="footprintsComponent"
              v-else-if="footprintsOpen && footprintsComponent"
              :active="active"
              :profile-key="profileKey"
              :initial-home-path="initialHomePath"
            />
            </div>
          </section>
  </div>
</template>

<style scoped>
.optional-tools { min-width: 0; overflow-wrap: anywhere; }
.home-tools,.home-footprints-host { min-width: 0; padding-top: var(--home-space-5); border-top: 1px solid var(--home-ink-line); color: var(--home-ink); text-shadow: 0 2px 12px var(--home-ink-shadow); }
.home-footprints-host { margin-top: var(--home-space-4); }
.home-tools-row { display: flex; flex-wrap: wrap; gap: var(--home-space-2); }
.home-tool-button,.footprints-open { min-height: 44px; max-width: 100%; padding: 8px 12px; border: 1px solid var(--home-ink-line); border-radius: 6px; background: transparent; color: var(--home-ink); font: inherit; font-size: var(--home-size-meta); overflow-wrap: anywhere; cursor: pointer; }
.footprints-loader,.home-tool-state { color: var(--home-ink-muted); font-size: var(--home-size-meta); line-height: var(--home-leading-body); }
.home-tool-content { margin-top: var(--home-space-3); min-width: 0; }
.home-tool-state > .home-tool-button,.footprints-loader > .home-tool-button { margin-top: var(--home-space-2); }
:is(.home-tool-button,.footprints-open):focus-visible { outline: 2px solid var(--home-accent-focus); outline-offset: 4px; }
.home-tool-button[aria-expanded='true'],.home-tool-button:active,.footprints-open:active { color: var(--home-accent-soft); }
@media (hover: hover) and (pointer: fine) { .home-tool-button:hover,.footprints-open:hover { color: var(--home-accent-soft); } }
@media (prefers-reduced-motion: reduce) { .home-tools :deep(*) { scroll-behavior: auto; } }
</style>
