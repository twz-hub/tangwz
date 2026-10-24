<script setup lang="ts">
import { ref } from 'vue'

import { siteConfig } from '@/config'

const keyword = ref('')
const engineIndex = ref(0)

function go() {
  const query = keyword.value.trim()
  if (!query) return
  const engine = siteConfig.searchEngines[engineIndex.value]
  if (!engine) return
  window.open(engine.url + encodeURIComponent(query), '_blank', 'noopener')
}
</script>

<template>
  <section class="search glass">
    <select v-model.number="engineIndex" class="engine" aria-label="选择搜索引擎">
      <option v-for="(engine, index) in siteConfig.searchEngines" :key="engine.name" :value="index">
        {{ engine.name }}
      </option>
    </select>
    <input
      v-model="keyword"
      class="keyword"
      type="search"
      placeholder="搜索内容..."
      aria-label="搜索内容"
      @keyup.enter="go"
    />
    <button class="go" type="button" @click="go">搜索</button>
  </section>
</template>

<style scoped>
.search {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px;
}

.engine {
  appearance: none;
  padding: 8px 26px 8px 12px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  background:
    linear-gradient(45deg, transparent 50%, var(--text-dim) 50%) calc(100% - 14px) 55% / 5px 5px no-repeat,
    linear-gradient(-45deg, transparent 50%, var(--text-dim) 50%) calc(100% - 9px) 55% / 5px 5px no-repeat,
    linear-gradient(145deg, rgba(255, 255, 255, 0.09), rgba(255, 255, 255, 0.03));
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.25),
    0 4px 12px rgba(2, 6, 23, 0.25);
  color: var(--text-normal);
  cursor: pointer;
  flex-shrink: 0;
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
}

.engine:hover {
  background:
    linear-gradient(45deg, transparent 50%, var(--text-dim) 50%) calc(100% - 14px) 55% / 5px 5px no-repeat,
    linear-gradient(-45deg, transparent 50%, var(--text-dim) 50%) calc(100% - 9px) 55% / 5px 5px no-repeat,
    linear-gradient(145deg, rgba(255, 255, 255, 0.13), rgba(255, 255, 255, 0.05));
}

.engine:focus-visible {
  outline: none;
  border-color: var(--accent);
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.25),
    0 0 0 3px rgba(129, 140, 248, 0.25);
}

.keyword {
  flex: 1;
  min-width: 0;
  padding: 9px 14px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 12px;
  background: rgba(2, 6, 23, 0.25);
  /* 内凹：上暗下亮的反向内阴影，玻璃"凹陷"手感 */
  box-shadow:
    inset 0 2px 5px rgba(2, 6, 23, 0.35),
    inset 0 -1px 1px rgba(255, 255, 255, 0.08);
  color: var(--text-strong);
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
}

.keyword::placeholder {
  color: var(--text-dim);
}

.keyword:focus-visible {
  outline: none;
  border-color: var(--accent);
  box-shadow:
    inset 0 2px 5px rgba(2, 6, 23, 0.35),
    inset 0 -1px 1px rgba(255, 255, 255, 0.08),
    0 0 0 3px rgba(129, 140, 248, 0.25);
}

.keyword::-webkit-search-cancel-button {
  -webkit-appearance: none;
}

.go {
  padding: 9px 18px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 12px;
  background: linear-gradient(145deg, #818cf8, #6366f1 55%, #d946ef);
  color: #fff;
  font-weight: 600;
  cursor: pointer;
  flex-shrink: 0;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.4),
    inset 0 -2px 4px rgba(0, 0, 0, 0.15),
    0 6px 18px rgba(99, 102, 241, 0.4);
  transition:
    transform 0.25s var(--ease-spring),
    box-shadow 0.25s,
    filter 0.2s;
}

.go:hover {
  filter: brightness(1.08);
  transform: translateY(-1px);
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.4),
    inset 0 -2px 4px rgba(0, 0, 0, 0.15),
    0 10px 26px rgba(99, 102, 241, 0.5);
}

.go:active {
  transform: translateY(0) scale(0.97);
}
</style>
