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
  border-radius: 10px;
  border: 1px solid var(--glass-border);
  background:
    linear-gradient(45deg, transparent 50%, var(--text-dim) 50%) calc(100% - 14px) 55% / 5px 5px no-repeat,
    linear-gradient(-45deg, transparent 50%, var(--text-dim) 50%) calc(100% - 9px) 55% / 5px 5px no-repeat,
    rgba(255, 255, 255, 0.06);
  color: var(--text-normal);
  cursor: pointer;
  flex-shrink: 0;
}

.engine:focus-visible {
  outline: 2px solid var(--accent);
}

.keyword {
  flex: 1;
  min-width: 0;
  padding: 9px 12px;
  border: none;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.06);
  color: var(--text-strong);
}

.keyword::placeholder {
  color: var(--text-dim);
}

.keyword:focus-visible {
  outline: 2px solid var(--accent);
}

.keyword::-webkit-search-cancel-button {
  -webkit-appearance: none;
}

.go {
  padding: 9px 18px;
  border: none;
  border-radius: 10px;
  background: linear-gradient(135deg, #6366f1, #ec4899);
  color: #fff;
  font-weight: 600;
  cursor: pointer;
  flex-shrink: 0;
  transition: opacity 0.2s;
}

.go:hover {
  opacity: 0.88;
}
</style>
