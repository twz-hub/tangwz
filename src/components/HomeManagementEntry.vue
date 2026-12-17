<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, useId, watch, type Component } from 'vue'
import { useRoute } from 'vue-router'
import ProfileScope from '@/components/ProfileScope.vue'

const props = defineProps<{ author: 'tangwz' | 'lixq' | 'all' }>()
const route = useRoute()
const id = useId()
const selectedProfile = ref<'tangwz' | 'lixq'>('tangwz')
const profileKey = computed(() => props.author === 'all' ? selectedProfile.value : props.author)
const viewHash = computed(() => {
  const queryView = route.query.view
  const candidate = typeof queryView === 'string' ? queryView : route.hash
  return candidate.startsWith('#wall-') ? candidate : ''
})
const opened = ref(false)
const loading = ref(false)
const failed = ref(false)
const hidden = ref(typeof document !== 'undefined' && document.hidden)
const panel = shallowRef<Component>()
const button = ref<HTMLButtonElement>()
const panelTitle = ref<HTMLElement>()
let revision = 0
let disposed = false

// This is a local preference context, not an authentication selector. The route
// hint cannot select another person's profile when using an author credential.
watch(() => [props.author, route.query.profile], () => {
  close()
  selectedProfile.value = route.query.profile === 'lixq' ? 'lixq' : 'tangwz'
}, { immediate: true, flush: 'sync' })
watch(profileKey, () => close(), { flush: 'sync' })

function close(): void {
  revision++
  opened.value = false
  loading.value = false
  failed.value = false
  panel.value = undefined
}

async function open(): Promise<void> {
  if (disposed || hidden.value || loading.value || !['tangwz', 'lixq', 'all'].includes(props.author)) return
  const current = ++revision
  const author = props.author
  const profile = profileKey.value
  opened.value = true
  loading.value = true
  failed.value = false
  try {
    const { default: component } = await import('@/components/HomeManagementPanel.vue')
    if (disposed || hidden.value || current !== revision || !opened.value || author !== props.author || profile !== profileKey.value) return
    panel.value = component
    // Do not steal focus from a user who has moved on while code was loading.
    if (button.value?.matches(':focus')) panelTitle.value?.focus({ preventScroll: true })
  } catch {
    if (!disposed && current === revision) failed.value = true
  } finally {
    if (!disposed && current === revision) loading.value = false
  }
}

function visibilityChanged(): void {
  hidden.value = document.hidden
  if (hidden.value) close()
}
onMounted(() => document.addEventListener('visibilitychange', visibilityChanged))
onUnmounted(() => {
  disposed = true
  close()
  document.removeEventListener('visibilitychange', visibilityChanged)
})
</script>

<template>
  <section class="home-management-entry glass" :aria-labelledby="`${id}-title`">
    <h2 :id="`${id}-title`" ref="panelTitle" tabindex="-1">主页工具管理</h2>
    <p :id="`${id}-scope`">已迁入原主页附加工具。仅在本机使用，不修改公开内容；打开后读取最多三篇公开文章摘要。公开动态与媒体仍需另外点击。</p>
    <label v-if="author === 'all'" class="management-profile">
      <span>本机个人配置</span>
      <select v-model="selectedProfile">
        <option value="tangwz">Tangwz</option>
        <option value="lixq">Lixq</option>
      </select>
    </label>
    <p v-else>当前个人配置：{{ author === 'lixq' ? 'Lixq' : 'Tangwz' }}</p>
    <button ref="button" type="button" class="btn ghost" :aria-expanded="opened"
      :aria-controls="`${id}-panel`" :aria-describedby="`${id}-scope`"
      @click="opened && !failed ? close() : open()">
      {{ failed ? '重试打开主页工具' : opened ? '收起主页工具' : '打开主页工具' }}
    </button>
    <div v-if="opened" :id="`${id}-panel`" :aria-busy="loading">
      <p v-if="loading" role="status">正在打开主页工具，尚未读取文章或动态…</p>
      <p v-else-if="failed" role="status">主页工具代码暂时无法打开，请重试；文章编辑与系统设置仍可使用。</p>
      <ProfileScope v-else-if="panel" :key="profileKey" :profile="profileKey">
        <component :is="panel" :profile-key="profileKey" :active="!hidden" :view-hash="viewHash" />
      </ProfileScope>
    </div>
  </section>
</template>

<style scoped>
.home-management-entry { min-width: 0; margin: 24px 0; padding: 24px; }
h2 { font-size: 1rem; color: var(--text-strong); }
p { margin: 12px 0; overflow-wrap: anywhere; }
.management-profile { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin: 12px 0; }
select { max-width: 100%; min-height: 44px; padding: 8px; border-radius: 8px; border: 1px solid var(--glass-border); background: var(--surface-0); }
button { margin-bottom: 16px; max-width: 100%; overflow-wrap: anywhere; }
:is(select, button, h2):focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 4px; }
@media (max-width: 540px) { .home-management-entry { padding: 20px 16px; } }
</style>
