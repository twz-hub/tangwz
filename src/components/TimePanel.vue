<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'

import { useSiteConfig } from '@/composables/useSiteConfig'
import { fetchJson } from '@/utils'

const siteConfig = useSiteConfig()

// ---------- 时钟 ----------
const now = ref(new Date())
let timer: number | undefined

onMounted(() => {
  timer = window.setInterval(() => {
    now.value = new Date()
  }, 1000)
})

onUnmounted(() => {
  window.clearInterval(timer)
})

const dateText = computed(
  () => `${now.value.getFullYear()}年${now.value.getMonth() + 1}月${now.value.getDate()}日`,
)
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'] as const
const weekText = computed(() => `星期${WEEKDAYS[now.value.getDay()]}`)
const timeText = computed(() => {
  const h = String(now.value.getHours()).padStart(2, '0')
  const m = String(now.value.getMinutes()).padStart(2, '0')
  const s = String(now.value.getSeconds()).padStart(2, '0')
  return `${h}:${m}:${s}`
})

// ---------- 天气（Open-Meteo，免 API key） ----------
interface WeatherInfo {
  emoji: string
  text: string
  temp: number
}

const WEATHER_CACHE_KEY = 'tangwz:weather'
const WEATHER_CACHE_MS = 30 * 60 * 1000

const WMO_CODES: Array<{ codes: number[]; emoji: string; text: string }> = [
  { codes: [0], emoji: '☀️', text: '晴' },
  { codes: [1], emoji: '🌤️', text: '基本晴' },
  { codes: [2], emoji: '⛅', text: '多云' },
  { codes: [3], emoji: '☁️', text: '阴' },
  { codes: [45, 48], emoji: '🌫️', text: '雾' },
  { codes: [51, 53, 55, 56, 57], emoji: '🌦️', text: '毛毛雨' },
  { codes: [61, 63, 65, 66, 67], emoji: '🌧️', text: '雨' },
  { codes: [71, 73, 75, 77], emoji: '🌨️', text: '雪' },
  { codes: [80, 81, 82], emoji: '🌧️', text: '阵雨' },
  { codes: [85, 86], emoji: '🌨️', text: '阵雪' },
  { codes: [95, 96, 99], emoji: '⛈️', text: '雷阵雨' },
]

function codeToInfo(code: number): { emoji: string; text: string } {
  return WMO_CODES.find((entry) => entry.codes.includes(code)) ?? { emoji: '🌍', text: '未知' }
}

function readCache(): WeatherInfo | null {
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw) as WeatherInfo & { ts: number }
    if (Date.now() - data.ts > WEATHER_CACHE_MS) return null
    return { emoji: data.emoji, text: data.text, temp: data.temp }
  } catch {
    return null
  }
}

const weather = ref<WeatherInfo | null>(null)
const weatherFailed = ref(false)

onMounted(async () => {
  const cached = readCache()
  if (cached) {
    weather.value = cached
    return
  }
  try {
    interface GeoResponse {
      results?: Array<{ latitude: number; longitude: number }>
    }
    const geo = await fetchJson<GeoResponse>(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(siteConfig.city)}&count=1&language=zh&format=json`,
    )
    const location = geo.results?.[0]
    if (!location) throw new Error('城市未找到')

    interface ForecastResponse {
      current_weather?: { temperature: number; weathercode: number }
    }
    const forecast = await fetchJson<ForecastResponse>(
      `https://api.open-meteo.com/v1/forecast?latitude=${location.latitude}&longitude=${location.longitude}&current_weather=true&timezone=auto`,
    )
    const current = forecast.current_weather
    if (!current) throw new Error('无天气数据')

    const info = codeToInfo(current.weathercode)
    weather.value = {
      emoji: info.emoji,
      text: info.text,
      temp: Math.round(current.temperature),
    }
    try {
      localStorage.setItem(
        WEATHER_CACHE_KEY,
        JSON.stringify({ ...weather.value, ts: Date.now() }),
      )
    } catch {
      /* 存不了缓存也无妨，下次直接现查 */
    }
  } catch {
    weatherFailed.value = true
  }
})
</script>

<template>
  <section class="time glass">
    <p class="date">{{ dateText }}</p>
    <p class="clock">{{ timeText }}</p>
    <p class="meta">
      <span>{{ weekText }}</span>
      <span class="divider" aria-hidden="true">·</span>
      <span v-if="weather" class="weather">
        {{ weather.emoji }} {{ siteConfig.city }} {{ weather.text }} {{ weather.temp }}°C
      </span>
      <span v-else-if="weatherFailed" class="weather-failed">天气查询失败</span>
      <span v-else class="weather">天气加载中…</span>
    </p>
  </section>
</template>

<style scoped>
.time {
  padding: 30px 32px;
  text-align: center;
}

.date {
  font-size: 14px;
  color: var(--text-dim);
  letter-spacing: 0.06em;
}

.clock {
  margin-top: 8px;
  font-size: 42px;
  font-weight: 700;
  color: var(--text-strong);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
}

.meta {
  margin-top: 10px;
  font-size: 14px;
  color: var(--text-normal);
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.divider {
  color: var(--text-dim);
}

.weather-failed {
  color: var(--text-dim);
}

@media (max-width: 540px) {
  .time {
    padding: 24px 20px;
  }

  .clock {
    font-size: clamp(32px, 11vw, 42px);
    letter-spacing: 0;
  }

  .meta {
    font-size: 13px;
    row-gap: 2px;
  }
}
</style>
