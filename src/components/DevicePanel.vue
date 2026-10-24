<script setup lang="ts">
import { siteConfig } from '@/config'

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
</script>

<template>
  <section class="devices glass">
    <h2 class="panel-title">设备状态</h2>
    <ul class="device-list">
      <li v-for="device in siteConfig.devices" :key="device.name" class="device">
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

.device:hover {
  background: rgba(255, 255, 255, 0.06);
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
  font-size: 12px;
  padding: 2px 10px;
  border-radius: 999px;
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
