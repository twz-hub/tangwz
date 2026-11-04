<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'

const props = defineProps<{
  backTo: string
  backLabel: string
}>()

const route = useRoute()
const links = [
  { label: '共同主页', to: '/', icon: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z' },
  { label: 'Blog', to: '/blog', icon: 'M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm1 2v14h14V5H5zm2 2h10v2H7V7zm0 4h10v2H7v-2zm0 4h6v2H7v-2z' },
  { label: '情侣空间', to: '/love', icon: 'M12 20.25C9.75 18 3 14.25 3 9c0-3.38 2.63-5.63 5.44-5.63 1.69 0 3 .94 3.56 2.25 0.56-1.31 1.88-2.25 3.56-2.25C18.37 3.37 21 5.62 21 9c0 5.25-6.75 9-9 11.25Z' },
]

const currentSection = computed(() => {
  if (route.path.startsWith('/blog')) return '/blog'
  if (route.path === '/love' || route.path === '/admin/love') return '/love'
  return route.path
})

const visibleLinks = computed(() => links.filter((link) =>
  link.to !== props.backTo && link.to !== currentSection.value,
))
</script>

<template>
  <header class="page-nav enter" style="--d: 0s">
    <RouterLink class="back-link" :to="backTo">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M20 12H4m0 0 7-7m-7 7 7 7" />
      </svg>
      <span>{{ backLabel }}</span>
    </RouterLink>
    <nav class="shortcuts" aria-label="站内导航">
      <RouterLink
        v-for="link in visibleLinks"
        :key="link.to"
        class="shortcut"
        :to="link.to"
        :aria-label="link.label"
        :aria-current="currentSection === link.to ? 'page' : undefined"
        :title="link.label"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
          <path :d="link.icon" />
        </svg>
      </RouterLink>
    </nav>
  </header>
</template>

<style scoped>
.page-nav {
  width: min(100%, 1180px);
  min-height: 44px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.back-link {
  min-height: 44px;
  min-width: 0;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 0 8px;
  border-radius: 8px;
  color: var(--text-dim);
  font-size: 13px;
  transition: color 0.2s, background 0.2s;
}

.back-link span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.back-link svg {
  flex: 0 0 18px;
}

.shortcuts {
  display: flex;
  align-items: center;
  gap: 6px;
}

.shortcut {
  width: 40px;
  height: 40px;
  flex: 0 0 40px;
  display: grid;
  place-items: center;
  border: 1px solid transparent;
  border-radius: 50%;
  color: var(--text-dim);
  transition: color 0.2s, background 0.2s, border-color 0.2s, transform 0.2s;
}

.shortcut[aria-current='page'] {
  color: var(--text-strong);
  border-color: rgba(255, 255, 255, 0.15);
  background: rgba(255, 255, 255, 0.07);
}

@media (hover: hover) and (pointer: fine) {
  .back-link:hover,
  .shortcut:hover {
    color: var(--text-strong);
    background: var(--glass-hover);
  }

  .shortcut:hover {
    transform: translateY(-1px);
  }
}

@media (max-width: 520px) {
  .page-nav {
    gap: 8px;
  }

  .back-link {
    padding: 0 4px;
  }

  .shortcuts {
    gap: 2px;
  }
}
</style>
