<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue'

import { useSiteConfig, PROFILE_KEY } from '@/composables/useSiteConfig'
import { useSiteSettings } from '@/composables/useSiteSettings'
import { fetchJson } from '@/utils'

const siteConfig = useSiteConfig()
const profileKey = inject(PROFILE_KEY, 'tangwz')
const siteSettings = useSiteSettings()

/** 天气城市：系统设置里各自保存的优先，没保存用 config 默认 */
const city = computed(
  () =>
    (siteSettings.value?.[profileKey === 'lixq' ? 'lixq_city' : 'tangwz_city'] ||
      siteConfig.city) as string,
)

// ---------- 时钟 ----------
const now = ref(new Date())
let timer: number | undefined

// 页面隐藏时暂停秒级时钟（后台标签页没必要每秒重渲染），回到前台立即补一次
function startClock(): void {
  window.clearInterval(timer)
  now.value = new Date()
  timer = window.setInterval(() => {
    now.value = new Date()
  }, 1000)
}

onMounted(() => {
  startClock()
  document.addEventListener('visibilitychange', onVisibility)
})

function onVisibility(): void {
  if (document.hidden) window.clearInterval(timer)
  else startClock()
}

onUnmounted(() => {
  window.clearInterval(timer)
  window.clearTimeout(weatherRetryTimer)
  document.removeEventListener('visibilitychange', onVisibility)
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

function readCache(city: string): WeatherInfo | null {
  try {
    const raw = localStorage.getItem(`tangwz:weather:${city}`)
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
let weatherRequestId = 0
let weatherRetryTimer: number | undefined

/** 城市坐标缓存（永久）：城市很少变，缓存后每次只要一次 forecast 请求 */
function readGeo(city: string): { latitude: number; longitude: number } | null {
  try {
    const raw = localStorage.getItem(`tangwz:geo:${city}`)
    if (!raw) return null
    const data = JSON.parse(raw) as { latitude: number; longitude: number }
    return typeof data.latitude === 'number' && typeof data.longitude === 'number' ? data : null
  } catch {
    return null
  }
}

/** 按城市拉天气：天气缓存 30 分钟（键按城市隔离，改城市立查新城）；坐标缓存永久省一次 geocoding */
async function loadWeather(target: string): Promise<void> {
  const requestId = ++weatherRequestId
  window.clearTimeout(weatherRetryTimer)
  weather.value = null
  weatherFailed.value = false
  const cached = readCache(target)
  if (cached) {
    weather.value = cached
    return
  }
  try {
    let location = readGeo(target)
    if (!location) {
      interface GeoResponse {
        results?: Array<{ latitude: number; longitude: number }>
      }
      const geo = await fetchJson<GeoResponse>(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(target)}&count=1&language=zh&format=json`,
      )
      const found = geo.results?.[0]
      if (!found) throw new Error('城市未找到')
      location = { latitude: found.latitude, longitude: found.longitude }
      try {
        localStorage.setItem(`tangwz:geo:${target}`, JSON.stringify(location))
      } catch {
        /* 存不了也无妨 */
      }
    }

    interface ForecastResponse {
      current_weather?: { temperature: number; weathercode: number }
    }
    const forecast = await fetchJson<ForecastResponse>(
      `https://api.open-meteo.com/v1/forecast?latitude=${location.latitude}&longitude=${location.longitude}&current_weather=true&timezone=auto`,
    )
    const current = forecast.current_weather
    if (!current) throw new Error('无天气数据')

    if (requestId !== weatherRequestId) return
    const info = codeToInfo(current.weathercode)
    weather.value = {
      emoji: info.emoji,
      text: info.text,
      temp: Math.round(current.temperature),
    }
    try {
      localStorage.setItem(
        `tangwz:weather:${target}`,
        JSON.stringify({ ...weather.value, ts: Date.now() }),
      )
    } catch {
      /* 存不了缓存也无妨，下次直接现查 */
    }
  } catch {
    if (requestId === weatherRequestId) {
      weatherFailed.value = true
      // 60 秒后自动重试一次（网络抖动恢复即自愈；换城/新请求会使 requestId 失效）
      weatherRetryTimer = window.setTimeout(() => void loadWeather(target), 60_000)
    }
  }
}

// 城市变化（含首次）自动重拉天气
watch(
  city,
  (target) => {
    if (target) void loadWeather(target)
  },
  { immediate: true },
)
</script>

<template>
  <section class="time glass">
    <p class="date">{{ dateText }}</p>
    <p class="clock">{{ timeText }}</p>
    <p class="meta">
      <span>{{ weekText }}</span>
      <span class="divider" aria-hidden="true">·</span>
      <span v-if="weather" class="weather">
        {{ weather.emoji }} {{ city }} {{ weather.text }} {{ weather.temp }}°C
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
