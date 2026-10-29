<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref } from 'vue'

import { fetchDeviceStatus, type DeviceStatus } from '@/lib/api'
import { PROFILE_KEY, useSiteConfig } from '@/composables/useSiteConfig'

const siteConfig = useSiteConfig()
const profileKey = inject(PROFILE_KEY, 'tangwz')

/**
 * 图标注册表：设备配置的 icon 字段对应这里的 key。
 * 用 Material Design 单色线性图标，和全站白色图标风格一致，别用 emoji。
 */
const DESKTOP_PATH =
  'M21 2H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h7v2H8v2h8v-2h-2v-2h7c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H3V4h18v12z'
const PHONE_PATH =
  'M17 1.01L7 1c-1.1 0-2 .9-2 2v18c0 1.1.9 2 2 2h10c1.1 0 2-.9 2-2V3c0-1.1-.9-1.99-2-1.99zM17 19H7V5h10v14z'

const iconMap: Record<string, string> = {
  desktop: DESKTOP_PATH,
  phone: PHONE_PATH,
}

interface DisplayDevice {
  icon: string
  name: string
  online: boolean
  note: string
}

/** 后端拉到的实时设备；null 表示 API 不可用，回退到 config 静态数据 */
const liveDevices = ref<DeviceStatus[] | null>(null)
let timer: number | undefined

async function poll(): Promise<void> {
  try {
    liveDevices.value = await fetchDeviceStatus()
  } catch {
    // 服务不可用：置空走 config 静态兜底（不能停在骨架屏）
    liveDevices.value = []
  }
}

function onVisibility(): void {
  // 后台标签页跳过 60s 轮询，回到前台立即补一次
  if (document.hidden) return
  void poll()
}

onMounted(() => {
  void poll()
  document.addEventListener('visibilitychange', onVisibility)
  timer = window.setInterval(() => {
    if (!document.hidden) void poll()
  }, 60_000)
})

onUnmounted(() => {
  window.clearInterval(timer)
  document.removeEventListener('visibilitychange', onVisibility)
})

function lastSeenText(lastSeen: number): string {
  const minutes = Math.max(0, Math.floor((Date.now() - lastSeen) / 60_000))
  if (minutes < 1) return '刚刚在线'
  if (minutes < 60) return `${minutes} 分钟前在线`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前在线`
  return `${Math.floor(hours / 24)} 天前在线`
}

const displayDevices = computed<DisplayDevice[]>(() => {
  // 只显示属于这个主页主人的设备
  const mine = liveDevices.value?.filter((d) => d.author === profileKey)
  if (mine && mine.length > 0) {
    return mine.map((device) => ({
      icon: device.type === 'phone' ? 'phone' : 'desktop',
      name: device.name,
      online: device.online,
      note: device.online
        ? device.battery != null
          ? `在线${device.charging ? ' · 充电中' : ''} · 电量 ${device.battery}%`
          : '在线'
        : `离线 · ${lastSeenText(device.lastSeen)}`,
    }))
  }
  // 静态兜底：只在自己主页显示，别人的主页不显示兜底数据
  if (profileKey === 'lixq') return []
  return siteConfig.devices.map((device) => ({
    icon: device.icon,
    name: device.name,
    online: device.online,
    note: device.note,
  }))
})
</script>

<template>
  <!-- 有设备可显示时整卡渲染：加载中（有兜底配置的主页）先出骨架，Lixq 无兜底则等数据 -->
  <section
    v-if="displayDevices.length > 0 || (liveDevices === null && siteConfig.devices.length > 0)"
    class="devices glass"
  >
    <h2 class="panel-title">设备状态</h2>
    <!-- 首次拉取中的骨架占位 -->
    <ul v-if="liveDevices === null" class="device-list" aria-hidden="true">
      <li v-for="n in 2" :key="n" class="device is-ghost">
        <span class="skeleton sk-icon"></span>
        <span class="device-info">
          <span class="skeleton sk-name"></span>
          <span class="skeleton sk-note"></span>
        </span>
      </li>
    </ul>
    <ul v-else class="device-list">
      <li v-for="device in displayDevices" :key="device.name" class="device">
        <span class="device-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
            <path :d="iconMap[device.icon] ?? ''" />
          </svg>
        </span>
        <span class="device-info">
          <span class="device-name">{{ device.name }}</span>
          <span class="device-note">{{ device.note }}</span>
        </span>
        <span class="device-dot" :class="device.online ? 'is-online' : 'is-offline'">
          <span class="dot-core" :class="{ 'is-pulsing': device.online }"></span>
          {{ device.online ? '在线' : '离线' }}
        </span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.devices {
  padding: 28px 32px;
}

.panel-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-dim);
  letter-spacing: 0.08em;
}

.device-list {
  list-style: none;
  margin-top: 18px;
  display: grid;
  gap: 16px;
}

.device {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 18px;
  border-radius: var(--radius-chip);
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.07);
  box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.05);
  transition: background 0.25s var(--ease-spring);
}

@media (max-width: 540px) {
  .devices {
    padding: 20px 16px;
  }

  .device {
    padding: 12px 14px;
  }
}

.device:hover {
  background: rgba(255, 255, 255, 0.06);
}

/* 骨架占位行 */
.sk-icon {
  width: 24px;
  height: 24px;
  flex-shrink: 0;
}

.sk-name {
  width: 110px;
  height: 13px;
}

.sk-note {
  width: 150px;
  height: 11px;
  margin-top: 6px;
}

.device-icon {
  display: grid;
  place-items: center;
  width: 28px;
  color: rgba(255, 255, 255, 0.85);
}

.device-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.device-name {
  font-size: 14px;
  color: var(--text-strong);
}

.device-note {
  font-size: 12px;
  color: var(--text-dim);
}

.device-dot {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  padding: 2px 10px;
  border-radius: 999px;
}

.dot-core {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.is-pulsing {
  animation: dot-pulse 2s ease-in-out infinite;
}

@keyframes dot-pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.35;
  }
}

.is-online {
  color: #6ee7b7;
  background: rgba(16, 185, 129, 0.15);
  border: 1px solid rgba(16, 185, 129, 0.3);
}

.is-offline {
  color: var(--text-dim);
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.1);
}
</style>
