<script setup lang="ts">
import { siteConfig } from '@/config'
</script>

<template>
  <section class="devices glass">
    <h2 class="panel-title">设备状态</h2>
    <ul class="device-list">
      <li v-for="device in siteConfig.devices" :key="device.name" class="device">
        <span class="device-icon" aria-hidden="true">{{ device.icon }}</span>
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
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
}

.panel-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-dim);
  letter-spacing: 0.08em;
}

.device-list {
  list-style: none;
  margin-top: 12px;
  flex: 1;
  align-content: center;
  display: grid;
  gap: 12px;
}

.device {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-radius: var(--radius-chip);
  background: rgba(255, 255, 255, 0.035);
  border: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.06);
  transition: background 0.25s var(--ease-spring);
}

.device:hover {
  background: rgba(255, 255, 255, 0.065);
}

.device-icon {
  font-size: 20px;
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
