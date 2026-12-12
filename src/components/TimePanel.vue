<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue'

import { useSiteConfig, PROFILE_KEY } from '@/composables/useSiteConfig'
import { loadSiteSettings, useSiteSettings } from '@/composables/useSiteSettings'
import { usePausableInterval } from '@/composables/usePausableInterval'
import { fetchIpGeo } from '@/lib/api'
import { fetchJson } from '@/utils'

const siteConfig = useSiteConfig()
const profileKey = inject(PROFILE_KEY, 'tangwz')
const siteSettings = useSiteSettings()

/** 天气城市：系统设置里显式保存的优先；没保存时走 IP 自动定位，失败回落 config 默认 */
const explicitCity = computed(
  () => (siteSettings.value?.[profileKey === 'lixq' ? 'lixq_city' : 'tangwz_city'] || '') as string,
)

// ---------- IP 自动定位（Cloudflare 边缘数据，无授权弹窗；失败静默回落手动城市） ----------
interface IpGeoRecord {
  name: string
  latitude: number
  longitude: number
  ts: number
}
const IP_GEO_CACHE_MS = 6 * 60 * 60 * 1000
const IP_GEO_KEY = 'tangwz:geo-ip'

function readIpGeoCache(): IpGeoRecord | null {
  try {
    const raw = localStorage.getItem(IP_GEO_KEY)
    if (!raw) return null
    const data = JSON.parse(raw) as Partial<IpGeoRecord>
    const age = Date.now() - (data.ts ?? 0)
    if (
      !data.name || !Number.isFinite(data.latitude) || Math.abs(data.latitude!) > 90 ||
      !Number.isFinite(data.longitude) || Math.abs(data.longitude!) > 180 ||
      !Number.isFinite(data.ts) || age < 0 || age >= IP_GEO_CACHE_MS
    ) return null
    return { name: data.name, latitude: data.latitude!, longitude: data.longitude!, ts: data.ts! }
  } catch {
    return null
  }
}

const ipGeo = ref<IpGeoRecord | null>(readIpGeoCache())
const city = computed(() => explicitCity.value || ipGeo.value?.name || (siteConfig.city as string))
let ipGeoController: AbortController | undefined
let ipLookupFinished = false
let settingsChecked = false

// ---------- 时钟 ----------
const now = ref(new Date())
// 页面隐藏时自动暂停秒级时钟（后台标签页无需每秒重渲染），回前台立即补一次
usePausableInterval(() => {
  now.value = new Date()
}, 1000)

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
  code: number
  text: string
  temp: number
}

const WEATHER_CACHE_MS = 30 * 60 * 1000
const WEATHER_STALE_MS = 24 * 60 * 60 * 1000

const WEATHER_ICONS = {
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM11 1h2v3h-2zm0 19h2v3h-2zM1 11h3v2H1zm19 0h3v2h-3zM3.51 4.93l1.42-1.42 2.12 2.12-1.42 1.42zm13.44 13.44 1.42-1.42 2.12 2.12-1.42 1.42zM3.51 19.07l2.12-2.12 1.42 1.42-2.12 2.12zM16.95 5.63l2.12-2.12 1.42 1.42-2.12 2.12z',
  cloud: 'M19.35 10.04A7.49 7.49 0 0 0 5.26 8C2.27 8.32 0 10.85 0 13.92A6.08 6.08 0 0 0 6.08 20H19a5 5 0 0 0 .35-9.96zM19 18H6.08A4.08 4.08 0 0 1 2 13.92a4.1 4.1 0 0 1 3.89-4.08l.82-.05.32-.76a5.5 5.5 0 0 1 10.48 1.54l.16 1.34 1.35.09A3 3 0 0 1 19 18z',
  rain: 'M7 18h2l-2 4H5zm5 0h2l-2 4h-2zm5 0h2l-2 4h-2zM19 8h-.5a6.5 6.5 0 0 0-12.2-2A5 5 0 0 0 6 16h13a4 4 0 0 0 0-8z',
  snow: 'm20 9.5-1-1.73-2.5 1.44V6.5h-2v3.87L13 11.23V7.5L16.35 5.57l-1-1.73L13 5.19V2h-2v3.19L8.65 3.84l-1 1.73L11 7.5v3.73l-1.5-.86V6.5h-2v2.71L5 7.77 4 9.5l2.76 1.59L3.5 13l1 1.73L7.5 13v1.73L4.15 16.66l1 1.73L7.5 17.04V20h2v-4.12l1.5-.87v3.74l-3.35 1.93 1 1.73L11 21.06V24h2v-2.94l2.35 1.35 1-1.73L13 18.75v-3.74l1.5.87V20h2v-2.96l2.35 1.35 1-1.73L16.5 14.73V13l3 1.73 1-1.73-3.26-1.91z',
  fog: 'M3 14h18v2H3zm2 4h14v2H5zm-2 4h18v2H3zM19 6h-.5a6.5 6.5 0 0 0-12.2-2A5 5 0 0 0 6 14h13a4 4 0 0 0 0-8z',
  storm: 'M19 7h-.5a6.5 6.5 0 0 0-12.2-2A5 5 0 0 0 6 15h3l-1 5h4l-1 4 7-10h-5l2-4H9l-1 5h11a4 4 0 0 0 0-8z',
} as const

const WMO_CODES: Array<{ codes: number[]; icon: keyof typeof WEATHER_ICONS; text: string }> = [
  { codes: [0], icon: 'sun', text: '晴' },
  { codes: [1], icon: 'sun', text: '基本晴' },
  { codes: [2], icon: 'cloud', text: '多云' },
  { codes: [3], icon: 'cloud', text: '阴' },
  { codes: [45, 48], icon: 'fog', text: '雾' },
  { codes: [51, 53, 55, 56, 57], icon: 'rain', text: '毛毛雨' },
  { codes: [61, 63, 65, 66, 67], icon: 'rain', text: '雨' },
  { codes: [71, 73, 75, 77], icon: 'snow', text: '雪' },
  { codes: [80, 81, 82], icon: 'rain', text: '阵雨' },
  { codes: [85, 86], icon: 'snow', text: '阵雪' },
  { codes: [95, 96, 99], icon: 'storm', text: '雷阵雨' },
]

function codeToInfo(code: number): { icon: keyof typeof WEATHER_ICONS; text: string } {
  return WMO_CODES.find((entry) => entry.codes.includes(code)) ?? { icon: 'cloud', text: '未知' }
}

function readCache(city: string): (WeatherInfo & { ts: number }) | null {
  try {
    const raw = localStorage.getItem(`tangwz:weather:${city}`)
    if (!raw) return null
    const data = JSON.parse(raw) as Partial<WeatherInfo> & { ts: number }
    const age = Date.now() - data.ts
    if (
      !Number.isFinite(data.ts) || age < 0 || age >= WEATHER_STALE_MS ||
      typeof data.temp !== 'number' || !Number.isFinite(data.temp) ||
      typeof data.text !== 'string'
    ) return null
    const code = typeof data.code === 'number' && Number.isFinite(data.code)
      ? data.code
      : WMO_CODES.find((entry) => entry.text === data.text)?.codes[0] ?? -1
    return { code, temp: data.temp, text: codeToInfo(code).text, ts: data.ts }
  } catch {
    return null
  }
}

const weather = ref<WeatherInfo | null>(null)
const weatherFailed = ref(false)
const weatherIcon = computed(() => WEATHER_ICONS[codeToInfo(weather.value?.code ?? -1).icon])
let weatherRequestId = 0
let weatherUpdatedAt = 0
let weatherExpiresAt = 0
let weatherRetryAt = 0
let weatherLoading = false
let disposed = false
let weatherController: AbortController | undefined

function discardExpiredWeather(): void {
  const age = Date.now() - weatherUpdatedAt
  if (weather.value && (age < 0 || age >= WEATHER_STALE_MS)) {
    weather.value = null
    weatherUpdatedAt = 0
  }
}

/** 城市坐标缓存：曾是无过期永久缓存，同名地名匹配错时错误坐标会被固化——加 30 天过期留纠错入口 */
const GEO_CACHE_MS = 30 * 24 * 60 * 60 * 1000

function readGeo(city: string): { latitude: number; longitude: number } | null {
  try {
    const raw = localStorage.getItem(`tangwz:geo:${city}`)
    if (!raw) return null
    const data = JSON.parse(raw) as { latitude: number; longitude: number; ts?: number }
    const expired = !Number.isFinite(data.ts) || Date.now() - (data.ts ?? 0) >= GEO_CACHE_MS
    if (expired) return null
    return Number.isFinite(data.latitude) && Math.abs(data.latitude) <= 90 &&
      Number.isFinite(data.longitude) && Math.abs(data.longitude) <= 180 ? data : null
  } catch {
    return null
  }
}

/** IP 定位：拿边缘城市坐标查天气；cf.city 是英文名，用 geocoding 换中文显示，失败保留英文 */
async function ensureIpGeo(): Promise<void> {
  const controller = new AbortController()
  ipGeoController = controller
  const releaseController = (): void => {
    if (ipGeoController === controller) {
      ipGeoController = undefined
      ipLookupFinished = true
    }
  }
  let data: Awaited<ReturnType<typeof fetchIpGeo>>
  try {
    data = await fetchIpGeo(controller.signal)
  } catch {
    releaseController()
    return
  }
  if (
    disposed || controller.signal.aborted || data.latitude === null || data.longitude === null ||
    !Number.isFinite(data.latitude) || Math.abs(data.latitude) > 90 ||
    !Number.isFinite(data.longitude) || Math.abs(data.longitude) > 180
  ) {
    releaseController()
    return
  }
  let name = data.city.trim()
  if (name) {
    try {
      interface GeoResponse { results?: Array<{ name: string; latitude: number; longitude: number }> }
      const geo = await fetchJson<GeoResponse>(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=5&language=zh&format=json`,
        5000,
        { signal: controller.signal },
      )
      // 同名地名可能相距千里：按离边缘坐标的距离选最近的，偏得太远宁可显示英文名
      const near = (geo.results ?? [])
        .filter((r) => Number.isFinite(r.latitude) && Number.isFinite(r.longitude))
        .sort((a, b) =>
          Math.hypot(a.latitude - data.latitude!, a.longitude - data.longitude!) -
          Math.hypot(b.latitude - data.latitude!, b.longitude - data.longitude!),
        )[0]
      if (near && Math.hypot(near.latitude - data.latitude!, near.longitude - data.longitude!) < 0.6) {
        name = near.name
      }
    } catch {
      /* 换不到中文名就显示英文城市名 */
    }
  }
  releaseController()
  if (disposed || controller.signal.aborted || !name) return
  const record: IpGeoRecord = { name, latitude: data.latitude, longitude: data.longitude, ts: Date.now() }
  ipGeo.value = record
  try {
    localStorage.setItem(IP_GEO_KEY, JSON.stringify(record))
  } catch {
    /* 存不了也无妨 */
  }
}

/** 按城市拉天气：天气缓存 30 分钟（键按城市隔离，改城市立查新城）；coords 由 IP 定位给出时跳过 geocoding */
async function loadWeather(target: string, coords?: { latitude: number; longitude: number }): Promise<void> {
  const requestId = ++weatherRequestId
  const cached = readCache(target)
  if (cached) {
    weather.value = cached
    weatherUpdatedAt = cached.ts
    weatherExpiresAt = cached.ts + WEATHER_CACHE_MS
    if (Date.now() < weatherExpiresAt) {
      weatherFailed.value = false
      return
    }
  }
  weatherLoading = true
  const controller = new AbortController()
  weatherController = controller
  try {
    let location = coords ?? readGeo(target)
    if (!location) {
      interface GeoResponse {
        results?: Array<{ latitude: number; longitude: number }>
      }
      const geo = await fetchJson<GeoResponse>(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(target)}&count=1&language=zh&format=json`,
        5000,
        { signal: controller.signal },
      )
      if (disposed || requestId !== weatherRequestId) return
      const found = geo.results?.[0]
      if (
        !found || !Number.isFinite(found.latitude) || Math.abs(found.latitude) > 90 ||
        !Number.isFinite(found.longitude) || Math.abs(found.longitude) > 180
      ) throw new Error('城市未找到')
      location = { latitude: found.latitude, longitude: found.longitude }
      try {
        localStorage.setItem(`tangwz:geo:${target}`, JSON.stringify({ ...location, ts: Date.now() }))
      } catch {
        /* 存不了也无妨 */
      }
    }

    interface ForecastResponse {
      current_weather?: { temperature: number; weathercode: number }
    }
    const forecast = await fetchJson<ForecastResponse>(
      `https://api.open-meteo.com/v1/forecast?latitude=${location.latitude}&longitude=${location.longitude}&current_weather=true&timezone=auto`,
      5000,
      { signal: controller.signal },
    )
    const current = forecast.current_weather
    if (
      !current || !Number.isFinite(current.temperature) ||
      !Number.isFinite(current.weathercode)
    ) throw new Error('无天气数据')

    if (disposed || requestId !== weatherRequestId) return
    const info = codeToInfo(current.weathercode)
    weather.value = {
      code: current.weathercode,
      text: info.text,
      temp: Math.round(current.temperature),
    }
    weatherUpdatedAt = Date.now()
    weatherExpiresAt = weatherUpdatedAt + WEATHER_CACHE_MS
    weatherFailed.value = false
    try {
      localStorage.setItem(
        `tangwz:weather:${target}`,
        JSON.stringify({ ...weather.value, ts: weatherUpdatedAt }),
      )
    } catch {
      /* 存不了缓存也无妨，下次直接现查 */
    }
  } catch {
    if (!disposed && requestId === weatherRequestId) {
      discardExpiredWeather()
      weatherFailed.value = true
      weatherRetryAt = Date.now() + 60_000
    }
  } finally {
    if (requestId === weatherRequestId) {
      weatherLoading = false
      weatherController = undefined
    }
  }
}

async function refreshWeather(): Promise<void> {
  if (!settingsChecked || disposed || document.hidden) return
  if (!explicitCity.value && !ipGeo.value && !ipLookupFinished) {
    if (ipGeoController) return
    await ensureIpGeo()
    if (ipGeoController) return
  }
  if (disposed || document.hidden || weatherLoading || !city.value) return
  discardExpiredWeather()
  const time = Date.now()
  if (time < weatherExpiresAt || time < weatherRetryAt) return
  // IP 定位模式直接用边缘坐标查天气；显式设置的城市才走 geocoding
  const coords = !explicitCity.value && ipGeo.value
    ? { latitude: ipGeo.value.latitude, longitude: ipGeo.value.longitude }
    : undefined
  await loadWeather(city.value, coords)
}

// 长期开着页面也刷新过期天气，后台暂停，回前台重新检查有效期。
usePausableInterval(refreshWeather, 60_000)

onMounted(async () => {
  // 等待个人主页共享的设置请求；失败时也继续定位或使用默认城市。
  await loadSiteSettings()
  settingsChecked = true
  void refreshWeather()
})

watch(
  [explicitCity, ipGeo],
  () => {
    if (explicitCity.value && ipGeoController) {
      ipGeoController.abort()
      ipGeoController = undefined
    }
    weatherRequestId += 1
    weatherController?.abort()
    weatherController = undefined
    weatherLoading = false
    weatherUpdatedAt = 0
    weatherExpiresAt = 0
    weatherRetryAt = 0
    weather.value = null
    weatherFailed.value = false
    void refreshWeather()
  },
)

onUnmounted(() => {
  disposed = true
  weatherRequestId += 1
  weatherController?.abort()
  ipGeoController?.abort()
})
</script>

<template>
  <section class="time glass" aria-label="当前时间与天气">
    <p class="date">
      <span>{{ dateText }}</span>
      <span class="weekday">{{ weekText }}</span>
    </p>
    <time class="clock" :datetime="timeText" aria-live="off"><span class="clock-main">{{ timeText.slice(0, 5) }}</span><span class="clock-seconds">{{ timeText.slice(5) }}</span></time>
    <p class="meta" role="status" aria-live="polite" aria-atomic="true">
      <span
        v-if="weather"
        class="weather"
        :title="weatherFailed ? '天气更新暂时失败，显示上次结果' : undefined"
      >
        <svg class="weather-icon" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
          <path :d="weatherIcon" />
        </svg>
        <span>
          {{ city }} {{ weather.text }} {{ weather.temp }}°C
          <span v-if="weatherFailed" class="weather-stale">（上次）</span>
        </span>
      </span>
      <span v-else-if="weatherFailed" class="weather-failed">天气查询失败</span>
      <span v-else-if="city" class="weather">天气加载中…</span>
    </p>
  </section>
</template>

<style scoped>
.time {
  padding: 28px 32px;
  text-align: center;
}

.date {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 10px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--text-normal);
  letter-spacing: 0;
}

.weekday {
  padding-left: 10px;
  border-left: 1px solid rgba(255, 255, 255, 0.15);
  color: var(--text-dim);
}

.clock {
  display: flex;
  align-items: baseline;
  justify-content: center;
  height: 62px;
  margin-top: 8px;
  font-size: 56px;
  font-weight: 500;
  color: var(--text-strong);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0;
  line-height: 1.1;
  white-space: nowrap;
}

.clock-main {
  width: 5ch;
  flex: 0 0 auto;
}

.clock-seconds {
  width: 3ch;
  flex: 0 0 auto;
  font-size: 24px;
  font-weight: 400;
  text-align: left;
  color: var(--text-normal);
}

.meta {
  margin-top: 10px;
  padding-top: 10px;
  min-height: 29px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 13px;
  line-height: 1.5;
  color: var(--text-normal);
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.weather-failed {
  color: var(--text-dim);
}

.weather-stale {
  color: var(--text-dim);
  white-space: nowrap;
}

.weather {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  gap: 6px;
  overflow-wrap: anywhere;
}

.weather-icon {
  flex: 0 0 16px;
  color: var(--text-strong);
}

@media (max-width: 540px) {
  .time {
    padding: 24px;
  }

  .clock {
    height: 56px;
    font-size: 50px;
  }

  .clock-seconds {
    font-size: 22px;
  }

  .meta {
    row-gap: 2px;
  }
}

@media (max-width: 359px) {
  .clock {
    height: 52px;
    font-size: 46px;
  }

  .clock-seconds {
    font-size: 20px;
  }
}
</style>
