<script setup lang="ts">
import { computed, inject, onUnmounted, ref } from 'vue'

import { fetchDeviceStatus, type DeviceStatus } from '@/lib/api'
import { PROFILE_KEY, useSiteConfig } from '@/composables/useSiteConfig'
import { usePausableInterval } from '@/composables/usePausableInterval'
import { useMinimal } from '@/composables/useMinimal'

const siteConfig = useSiteConfig()
const profileKey = inject(PROFILE_KEY, 'tangwz')
const { minimal } = useMinimal()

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

/** null 表示首次加载，空数组触发 config 静态兜底。 */
const liveDevices = ref<DeviceStatus[] | null>(null)
let disposed = false
const requestController = new AbortController()

async function poll(): Promise<void> {
  try {
    const devices = await fetchDeviceStatus(requestController.signal)
    if (!disposed) liveDevices.value = devices
  } catch {
    // 服务不可用：置空走 config 静态兜底（不能停在骨架屏）
    if (!disposed) liveDevices.value = []
  }
}

usePausableInterval(poll, 60_000, () => !minimal.value)
onUnmounted(() => {
  disposed = true
  requestController.abort()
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
  // 各实例只使用自己注入的配置兜底。
  return siteConfig.devices.map((device) => ({
    icon: device.icon,
    name: device.name,
    online: device.online,
    note: device.note,
  }))
})
</script>

<template>
  <!-- 有设备可显示时整卡渲染，加载中按当前主页的配置显示骨架。 -->
  <section
    v-if="displayDevices.length > 0 || (liveDevices === null && siteConfig.devices.length > 0)"
    class="devices glass"
    aria-labelledby="device-panel-title"
  >
    <h2 id="device-panel-title" class="panel-title">设备状态</h2>
    <!-- 首次拉取中的骨架占位 -->
    <ul v-if="liveDevices === null" class="device-list" aria-hidden="true">
      <li v-for="n in siteConfig.devices.length" :key="n" class="device is-ghost">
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
          <span class="dot-core" aria-hidden="true"></span>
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
  font-size: 13px;
  font-weight: 500;
  color: var(--text-normal);
  letter-spacing: 0;
}

.device-list {
  list-style: none;
  margin-top: 12px;
  display: grid;
}

.device {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 64px;
  padding: 14px 0;
}

.device + .device {
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}

@media (max-width: 540px) {
  .devices {
    padding: 20px 24px;
  }

  .device {
    gap: 12px;
    padding: 14px 0;
  }
}

/* 骨架占位行 */
.sk-icon {
  width: 24px;
  height: 24px;
  flex-shrink: 0;
}

.sk-name {
  width: min(110px, 100%);
  height: 13px;
}

.sk-note {
  width: min(150px, 100%);
  height: 11px;
  margin-top: 6px;
}

.device-icon {
  display: grid;
  place-items: center;
  width: 28px;
  flex-shrink: 0;
  color: rgba(255, 255, 255, 0.85);
}

.device-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.device-name {
  font-size: 14px;
  color: var(--text-strong);
  overflow-wrap: anywhere;
}

.device-note {
  font-size: 12px;
  color: var(--text-dim);
  overflow-wrap: anywhere;
}

.device-dot {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  white-space: nowrap;
}

.dot-core {
  width: 6px;
  height: 6px;
  flex-shrink: 0;
  border-radius: 50%;
  background: currentColor;
}

.is-online {
  color: #6ee7b7;
}

.is-offline {
  color: var(--text-dim);
}
</style>
