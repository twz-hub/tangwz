<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  parseYearbookSearchQuery,
  yearbookSourceLabels,
  type YearbookSortMode,
  type YearbookSource,
} from '@/lib/yearbook'

const props = withDefaults(
  defineProps<{
    modelValue: string
    sortMode?: YearbookSortMode
    totalCount: number
    matchedCount: number
    suggestions?: {
      tags: string[]
      authors: string[]
      months: string[]
    }
  }>(),
  {
    sortMode: 'date-desc',
    suggestions: () => ({ tags: [], authors: [], months: [] }),
  },
)

const emit = defineEmits<{
  'update:modelValue': [val: string]
  'update:sortMode': [val: YearbookSortMode]
}>()

const showSyntaxHelp = ref(false)

const sortOptions: ReadonlyArray<{ key: YearbookSortMode; label: string }> = [
  { key: 'date-desc', label: '最新优先' },
  { key: 'date-asc', label: '最早优先' },
  { key: 'relevance', label: '相关度' },
  { key: 'photos-desc', label: '照片最多' },
]

const parsed = computed(() => parseYearbookSearchQuery(props.modelValue))
const hasQuery = computed(() => props.modelValue.trim().length > 0)

function updateQuery(next: string): void {
  emit('update:modelValue', next)
}

function handleInput(event: Event): void {
  updateQuery((event.target as HTMLInputElement).value)
}

function clearQuery(): void {
  updateQuery('')
}

function selectSort(mode: YearbookSortMode): void {
  emit('update:sortMode', mode)
}

function isTokenActive(token: string): boolean {
  const lower = token.toLowerCase()
  const p = parsed.value
  if (lower === 'has:photo' || lower === 'has:photos') {
    return p.hasPhotos === true
  }
  if (lower.startsWith('#')) {
    const tag = lower.slice(1)
    return p.tags.includes(tag)
  }
  if (lower.startsWith('tag:')) {
    const tag = lower.slice(4)
    return p.tags.includes(tag)
  }
  if (lower.startsWith('author:') || lower.startsWith('by:')) {
    const val = lower.split(':')[1] ?? ''
    return p.author === val
  }
  if (lower.startsWith('source:')) {
    const val = lower.slice(7) as YearbookSource
    return p.source === val
  }
  if (lower.startsWith('month:')) {
    const rawM = lower.slice(6).replace(/月$/, '')
    const norm = rawM.padStart(2, '0')
    return p.month === norm
  }
  return p.keywords.includes(lower)
}

function toggleSyntaxToken(token: string): void {
  const rawTokens = props.modelValue.trim().split(/\s+/).filter(Boolean)
  const lowerToken = token.toLowerCase()

  const isSameCategory = (existing: string): boolean => {
    const ex = existing.toLowerCase()
    if (ex === lowerToken) return true
    if (
      (lowerToken === 'has:photo' || lowerToken === 'has:photos') &&
      (ex === 'has:photo' || ex === 'has:photos')
    ) {
      return true
    }
    if (lowerToken.startsWith('#') && ex === `tag:${lowerToken.slice(1)}`) return true
    if (lowerToken.startsWith('tag:') && ex === `#${lowerToken.slice(4)}`) return true
    if (
      (lowerToken.startsWith('author:') || lowerToken.startsWith('by:')) &&
      (ex.startsWith('author:') || ex.startsWith('by:'))
    ) {
      return true
    }
    if (lowerToken.startsWith('source:') && ex.startsWith('source:')) return true
    if (lowerToken.startsWith('month:') && ex.startsWith('month:')) return true
    return false
  }

  const active = isTokenActive(token)
  if (active) {
    const nextTokens = rawTokens.filter((t) => !isSameCategory(t))
    updateQuery(nextTokens.join(' '))
  } else {
    const filtered = rawTokens.filter((t) => {
      if (lowerToken.startsWith('author:') || lowerToken.startsWith('by:')) {
        const ex = t.toLowerCase()
        return !ex.startsWith('author:') && !ex.startsWith('by:')
      }
      if (lowerToken.startsWith('source:')) {
        return !t.toLowerCase().startsWith('source:')
      }
      if (lowerToken.startsWith('month:')) {
        return !t.toLowerCase().startsWith('month:')
      }
      return true
    })
    filtered.push(token)
    updateQuery(filtered.join(' '))
  }
}

const activeFilterPills = computed(() => {
  const p = parsed.value
  const pills: Array<{ key: string; label: string; token: string }> = []
  if (p.hasPhotos) {
    pills.push({ key: 'photo', label: '含照片', token: 'has:photo' })
  }
  if (p.author) {
    pills.push({ key: `author:${p.author}`, label: `作者: ${p.author}`, token: `author:${p.author}` })
  }
  if (p.source) {
    pills.push({
      key: `source:${p.source}`,
      label: `来源: ${yearbookSourceLabels[p.source] ?? p.source}`,
      token: `source:${p.source}`,
    })
  }
  if (p.month) {
    pills.push({
      key: `month:${p.month}`,
      label: `${Number(p.month)}月`,
      token: `month:${p.month}`,
    })
  }
  for (const tag of p.tags) {
    pills.push({ key: `tag:${tag}`, label: `#${tag}`, token: `#${tag}` })
  }
  return pills
})
</script>

<template>
  <section class="yb-search-bar glass" aria-label="年鉴高级搜索与排序">
    <div class="yb-sb-main">
      <div class="yb-sb-input-wrap">
        <svg class="yb-sb-icon" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          :value="modelValue"
          type="search"
          class="yb-sb-input"
          placeholder="搜索标题、正文、#标签，或输入 has:photo author:tangwz month:08…"
          aria-label="搜索年鉴记录"
          @input="handleInput"
        />
        <span class="yb-sb-count" role="status" aria-live="polite">
          <template v-if="hasQuery">匹配 {{ matchedCount }} / {{ totalCount }} 条</template>
          <template v-else>共 {{ totalCount }} 条</template>
        </span>
        <button
          v-if="hasQuery"
          type="button"
          class="yb-sb-clear"
          aria-label="清空搜索"
          @click="clearQuery"
        >
          清空
        </button>
        <button
          type="button"
          class="yb-sb-help-btn"
          :class="{ active: showSyntaxHelp }"
          :aria-expanded="showSyntaxHelp"
          aria-label="搜索语法提示"
          title="查看高级搜索语法"
          @click="showSyntaxHelp = !showSyntaxHelp"
        >
          语法
        </button>
      </div>

      <div class="yb-sb-sort" role="group" aria-label="排序方式">
        <span class="yb-sb-sort-label">排序</span>
        <button
          v-for="opt in sortOptions"
          :key="opt.key"
          type="button"
          class="yb-sb-sort-btn glass-chip"
          :class="{ active: sortMode === opt.key }"
          :aria-pressed="sortMode === opt.key"
          @click="selectSort(opt.key)"
        >
          {{ opt.label }}
        </button>
      </div>
    </div>

    <div v-if="activeFilterPills.length" class="yb-sb-active-row" aria-label="已生效的结构化筛选">
      <span class="yb-sb-row-label">已选条件</span>
      <button
        v-for="pill in activeFilterPills"
        :key="pill.key"
        type="button"
        class="yb-sb-active-pill"
        :title="`点击移除 ${pill.label}`"
        @click="toggleSyntaxToken(pill.token)"
      >
        <span>{{ pill.label }}</span>
        <span aria-hidden="true" class="yb-sb-pill-x">×</span>
      </button>
    </div>

    <div class="yb-sb-quick-row" role="group" aria-label="快捷筛选标签">
      <span class="yb-sb-row-label">快捷筛选</span>
      <button
        type="button"
        class="yb-sb-chip glass-chip"
        :class="{ active: isTokenActive('has:photo') }"
        :aria-pressed="isTokenActive('has:photo')"
        @click="toggleSyntaxToken('has:photo')"
      >
        📷 有照片
      </button>

      <button
        v-for="author in suggestions?.authors ?? []"
        :key="`author-${author}`"
        type="button"
        class="yb-sb-chip glass-chip"
        :class="{ active: isTokenActive(`author:${author}`) }"
        :aria-pressed="isTokenActive(`author:${author}`)"
        @click="toggleSyntaxToken(`author:${author}`)"
      >
        @{{ author }}
      </button>

      <button
        v-for="tag in suggestions?.tags ?? []"
        :key="`tag-${tag}`"
        type="button"
        class="yb-sb-chip glass-chip"
        :class="{ active: isTokenActive(`#${tag}`) }"
        :aria-pressed="isTokenActive(`#${tag}`)"
        @click="toggleSyntaxToken(`#${tag}`)"
      >
        #{{ tag }}
      </button>

      <button
        v-for="m in (suggestions?.months ?? []).slice(0, 4)"
        :key="`month-${m}`"
        type="button"
        class="yb-sb-chip glass-chip"
        :class="{ active: isTokenActive(`month:${m}`) }"
        :aria-pressed="isTokenActive(`month:${m}`)"
        @click="toggleSyntaxToken(`month:${m}`)"
      >
        {{ Number(m) }}月
      </button>
    </div>

    <div v-if="showSyntaxHelp" class="yb-sb-syntax-help" role="region" aria-label="搜索语法说明">
      <span class="yb-sb-syntax-item"><code>#旅行</code> 或 <code>tag:旅行</code> 按标签</span>
      <span class="yb-sb-syntax-item"><code>author:tangwz</code> 按作者</span>
      <span class="yb-sb-syntax-item"><code>source:diary|daily|album|moment</code> 按来源</span>
      <span class="yb-sb-syntax-item"><code>month:08</code> 按月份</span>
      <span class="yb-sb-syntax-item"><code>has:photo</code> 仅看含图记录</span>
      <span class="yb-sb-syntax-item">多关键词空格分隔（同时命中）</span>
    </div>
  </section>
</template>

<style scoped>
.yb-search-bar {
  display: grid;
  gap: 0.55rem;
  padding: 0.75rem 0.9rem;
  border-radius: 14px;
}

.yb-sb-main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
}

.yb-sb-input-wrap {
  flex: 1 1 320px;
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.35rem 0.65rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(8, 11, 24, 0.38);
  box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.35);
}

.yb-sb-input-wrap:focus-within {
  border-color: rgba(129, 140, 248, 0.65);
  box-shadow:
    inset 0 1px 3px rgba(0, 0, 0, 0.35),
    0 0 0 2px rgba(129, 140, 248, 0.2);
}

.yb-sb-icon {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  opacity: 0.65;
}

.yb-sb-input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font-size: 0.86rem;
  outline: none;
}

.yb-sb-input::placeholder {
  color: rgba(255, 255, 255, 0.45);
}

.yb-sb-count {
  flex-shrink: 0;
  font-size: 0.75rem;
  opacity: 0.75;
  font-variant-numeric: tabular-nums;
}

.yb-sb-clear,
.yb-sb-help-btn {
  flex-shrink: 0;
  padding: 0.18rem 0.52rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.15);
  background: rgba(255, 255, 255, 0.06);
  color: inherit;
  font-size: 0.74rem;
  cursor: pointer;
  transition: background-color 0.18s ease, border-color 0.18s ease;
}

.yb-sb-clear:hover,
.yb-sb-help-btn:hover,
.yb-sb-help-btn.active {
  background: rgba(255, 255, 255, 0.16);
  border-color: rgba(129, 140, 248, 0.5);
}

.yb-sb-sort {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem;
}

.yb-sb-sort-label,
.yb-sb-row-label {
  font-size: 0.74rem;
  opacity: 0.68;
  margin-right: 0.15rem;
}

.yb-sb-sort-btn,
.yb-sb-chip {
  padding: 0.22rem 0.62rem;
  border-radius: 999px;
  font-size: 0.76rem;
  color: inherit;
  cursor: pointer;
  transition: background-color 0.18s ease, border-color 0.18s ease, transform 0.18s ease;
}

.yb-sb-sort-btn.active,
.yb-sb-chip.active {
  background: rgba(129, 140, 248, 0.24);
  border-color: rgba(244, 114, 182, 0.55);
  font-weight: 600;
}

.yb-sb-active-row,
.yb-sb-quick-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
}

.yb-sb-active-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  padding: 0.16rem 0.55rem;
  border-radius: 999px;
  border: 1px solid rgba(244, 114, 182, 0.45);
  background: rgba(244, 114, 182, 0.16);
  color: inherit;
  font-size: 0.74rem;
  cursor: pointer;
}

.yb-sb-pill-x {
  opacity: 0.75;
  font-weight: 700;
}

.yb-sb-syntax-help {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 0.75rem;
  padding-top: 0.35rem;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 0.74rem;
  opacity: 0.82;
}

.yb-sb-syntax-item code {
  padding: 0.08rem 0.32rem;
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.09);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 0.72rem;
}
</style>
