<script lang="ts">
import { lixqName, tangwzName } from '@/config/site-names'

const entrances = [
  { name: 'Home 主页', url: '/', keywords: '主页 首页 home 入口' },
  { name: 'Blog 博客', url: '/blog', keywords: '博客 文章 随笔 技术 blog' },
  { name: 'Hub 关于', url: '/about', keywords: '关于 档案 简历 about' },
  { name: 'Guestbook 留言板', url: '/guestbook', keywords: '留言 评论 guestbook' },
  { name: `${tangwzName} 的主页`, url: '/tangwz', keywords: '个人 主页 tangwz' },
  { name: `${lixqName} 的主页`, url: '/lixq', keywords: '个人 主页 lixq' },
  { name: '情侣空间', url: '/love', keywords: '情侣 纪念日 相册 love couple' },
  { name: '我们的小窝', url: '/nest', keywords: '小窝 3d 小猫 庭院 nest' },
]

const STAR_GRID_SIZE = 6

export default {
  data() {
    return {
      STAR_GRID_SIZE,
      entrances,
      searchQuery: '',
      starTargetIndex: Math.floor(Math.random() * STAR_GRID_SIZE),
      foundStarsCount: 0,
      starAttempts: 0,
      starGameMessage: '点一点星格，帮迷路的小星星回家',
    }
  },
  computed: {
    searchSuggestions() {
      const q = this.searchQuery.trim().toLowerCase()
      if (!q) return this.entrances.slice(0, 4)
      return this.entrances.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.url.toLowerCase().includes(q) ||
          item.keywords.toLowerCase().includes(q),
      )
    },
  },
  methods: {
    findStar(index: number): void {
      this.starAttempts += 1
      if (index === this.starTargetIndex) {
        this.foundStarsCount += 1
        this.starGameMessage = `找到第 ${this.foundStarsCount} 颗星星啦！`
        this.starTargetIndex = (this.starTargetIndex + 1 + Math.floor(Math.random() * (STAR_GRID_SIZE - 1))) % STAR_GRID_SIZE
      } else {
        this.starGameMessage = '这颗星云里没有，再换一格试试'
      }
    },
    resetStarGame(): void {
      this.foundStarsCount = 0
      this.starAttempts = 0
      this.starTargetIndex = Math.floor(Math.random() * STAR_GRID_SIZE)
      this.starGameMessage = '已重置星空，继续寻找丢失的星星吧'
    },
    goRandomEntrance(): void {
      const target = this.entrances[Math.floor(Math.random() * this.entrances.length)] ?? this.entrances[0]
      if (target) window.location.assign(target.url)
    },
    goBack(): void {
      const previousRoute = window.history.state?.back
      if (typeof previousRoute === 'string' && previousRoute.length > 0) window.history.back()
      else window.location.assign('/')
    },
    goHome(): void {
      window.location.assign('/')
    },
  },
}
</script>

<template>
  <div class="notfound-page">
    <main class="card glass liquid-glass enter">
      <div class="code-wrap enter-blur" style="--d: 0.1s">
        <svg class="orbit" viewBox="0 0 240 120" fill="none" aria-hidden="true">
          <ellipse cx="120" cy="60" rx="108" ry="34" transform="rotate(-11 120 60)" stroke="rgba(165,180,252,0.28)" stroke-width="1.2" stroke-dasharray="4 5" />
          <ellipse cx="120" cy="60" rx="82" ry="24" transform="rotate(9 120 60)" stroke="rgba(244,114,182,0.24)" stroke-width="1" />
          <circle cx="28" cy="48" r="2.5" fill="#c7d2fe" opacity="0.85" />
          <circle cx="206" cy="44" r="2" fill="#f472b6" opacity="0.85" />
          <circle cx="182" cy="86" r="1.5" fill="#e9d5ff" opacity="0.7" />
        </svg>
        <h1 class="code">404</h1>
      </div>
      <p class="line enter-blur" style="--d: 0.22s">这一页飘去了别的星空</p>
      <p class="sub enter-blur" style="--d: 0.3s">地址可能敲错了，或者页面还在路上</p>
      <div class="recovery-actions enter" style="--d: 0.36s" aria-label="恢复建议">
        <button class="link back-btn" type="button" aria-label="返回上一页" @click="goBack">
          <span aria-hidden="true">←</span> 返回上一页
        </button>
        <button class="link home-btn" type="button" aria-label="回到首页" @click="goHome">
          回到首页
        </button>
        <button class="link random-btn" type="button" aria-label="随机推荐入口" @click="goRandomEntrance">
          随机逛逛
        </button>
      </div>

      <section class="nf-search enter" style="--d: 0.38s" aria-label="站内搜索建议">
        <label class="nf-search-label" for="nf-search-input">站内直达搜索</label>
        <input
          id="nf-search-input"
          :value="searchQuery"
          @input="searchQuery = ($event.target as HTMLInputElement).value"
          class="nf-search-input"
          type="search"
          placeholder="输入关键词，如：博客、小窝、留言…"
          autocomplete="off"
        />
        <div v-if="searchSuggestions.length > 0" class="nf-suggestions" role="list">
          <RouterLink
            v-for="item in searchSuggestions"
            :key="`sug-${item.url}`"
            class="nf-suggestion-item"
            :to="item.url"
            role="listitem"
          >
            <span>{{ item.name }}</span>
            <span class="nf-suggestion-url">{{ item.url }}</span>
          </RouterLink>
        </div>
        <p v-else class="nf-search-empty">没有匹配的页面，试试“博客”或“小窝”</p>
      </section>

      <section class="nf-game enter" style="--d: 0.39s" aria-label="寻找丢失的星星小游戏">
        <div class="nf-game-head">
          <span class="nf-game-title">寻找丢失的星星</span>
          <span class="nf-game-score">已找到 {{ foundStarsCount }} 颗 · 尝试 {{ starAttempts }} 次</span>
        </div>
        <p class="nf-game-msg">{{ starGameMessage }}</p>
        <div class="nf-star-grid">
          <button
            v-for="idx in STAR_GRID_SIZE"
            :key="idx"
            type="button"
            class="nf-star-cell"
            :aria-label="`探索第 ${idx} 号星格`"
            @click="findStar(idx - 1)"
          >
            ✦
          </button>
        </div>
        <button type="button" class="nf-game-reset" @click="resetStarGame">重置计数</button>
      </section>
      <nav class="links enter" style="--d: 0.4s" aria-label="快捷导航">
        <RouterLink v-for="item in entrances" :key="item.url" class="link" :to="item.url">
          {{ item.name }}
        </RouterLink>
      </nav>
    </main>
  </div>
</template>

<style scoped>
.notfound-page {
  min-height: 100vh;
  min-height: 100dvh;
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  padding: 40px 16px;
}

.card {
  width: min(500px, 100%);
  padding: 44px 32px 38px;
  display: grid;
  justify-items: center;
  gap: 8px;
  text-align: center;
}

.liquid-glass {
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  border-radius: 22px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(18, 22, 36, 0.54);
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.28);
}

.recovery-actions {
  margin-top: 14px;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
}

.code-wrap {
  position: relative;
  display: grid;
  place-items: center;
  padding: 6px 22px;
}

.orbit {
  position: absolute;
  inset: -6px -14px;
  width: calc(100% + 28px);
  height: calc(100% + 12px);
  pointer-events: none;
}

.code {
  position: relative;
  font-family: 'Pacifico', 'Segoe Script', cursive;
  font-size: 84px;
  font-weight: 400;
  line-height: 1.1;
  background: linear-gradient(115deg, #c7d2fe, #818cf8 40%, #e879f9 75%, #f5f3ff);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 2px 18px rgba(167, 139, 250, 0.4));
}

.line {
  margin-top: 8px;
  font-size: 17px;
  color: var(--text-strong);
}

.sub {
  font-size: 13.5px;
  color: rgba(255, 255, 255, 0.68);
}

.links {
  margin-top: 20px;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
}

.link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 18px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.05);
  font-size: 13.5px;
  color: var(--text-strong);
  cursor: pointer;
  touch-action: manipulation;
  transition:
    background 0.25s var(--ease-spring),
    border-color 0.25s,
    transform 0.25s var(--ease-spring);
}

.link:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

@media (max-width: 480px) {
  .card {
    padding: 32px 20px 28px;
  }

  .code {
    font-size: 68px;
  }
}

.back-btn {
  border-color: rgba(165, 180, 252, 0.38);
  background: rgba(129, 140, 248, 0.16);
}

.link:hover {
  background: rgba(255, 255, 255, 0.12);
  border-color: rgba(255, 255, 255, 0.28);
  transform: translateY(-2px);
}

.link:focus-visible {
  outline: 2px solid rgba(199, 210, 254, 0.9);
  outline-offset: 2px;
}

@media (max-width: 420px) {
  .card { padding: 34px 18px 30px; }
  .code { font-size: 70px; }
  .links { gap: 8px; }
  .link { padding: 0 14px; font-size: 13px; }
}

@media (prefers-reduced-motion: reduce) {
  .link, .link:hover { transform: none; transition: none; }
}

.nf-search,
.nf-game {
  width: 100%;
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
  text-align: left;
  display: grid;
  gap: 8px;
}

.nf-search-label,
.nf-game-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-strong);
}

.nf-search-input {
  width: 100%;
  min-height: 38px;
  padding: 6px 12px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(15, 23, 42, 0.5);
  color: var(--text-strong);
  font-size: 13.5px;
}

.nf-suggestions {
  display: grid;
  gap: 6px;
}

.nf-suggestion-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 7px 10px;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.05);
  color: var(--text-strong);
  font-size: 13px;
  text-decoration: none;
}

.nf-suggestion-item:hover {
  background: rgba(129, 140, 248, 0.18);
}

.nf-suggestion-url {
  font-size: 12px;
  opacity: 0.65;
}

.nf-search-empty,
.nf-game-msg {
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.72);
  margin: 0;
}

.nf-game-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.nf-game-score {
  font-size: 12px;
  color: rgba(199, 210, 254, 0.85);
}

.nf-star-grid {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 6px;
}

.nf-star-cell {
  min-height: 36px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06);
  color: #fde68a;
  cursor: pointer;
}

.nf-game-reset {
  justify-self: end;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.72);
  background: transparent;
  border: none;
  cursor: pointer;
  text-decoration: underline;
}
</style>
