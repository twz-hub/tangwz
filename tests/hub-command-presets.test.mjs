import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const hubViewSource = readFileSync(new URL('../src/views/HubView.vue', import.meta.url), 'utf8')
const adminToolsSource = readFileSync(new URL('../src/components/AdminHubTools.vue', import.meta.url), 'utf8')
const adminViewSource = readFileSync(new URL('../src/views/AdminView.vue', import.meta.url), 'utf8')
const commandBarSource = readFileSync(new URL('../src/components/HubCommandBar.vue', import.meta.url), 'utf8')

test('public Hub is the paired-card portal and does not mount dashboard controls', () => {
  // User-approved production source at 73d7501, not a new screenshot baseline.
  assert.equal(createHash('sha256').update(hubViewSource).digest('hex'), '2babd1c6b030540640a973bc57ed86c3b173a66564af7b5c6dd40d0fbf1e7107')
  assert.match(hubViewSource, /\/tangwz/)
  assert.match(hubViewSource, /\/lixq/)
  assert.match(hubViewSource, /to="\/love"/)
  assert.doesNotMatch(hubViewSource, /HubCommandBar|HubWidgetsBar|HubDataCards|布局预设|自定义小组件|撰写\/管理/)
  assert.doesNotMatch(hubViewSource, /在一起第|公开入口|快捷入口|widget|preset/i)
})

test('Hub management widgets, refresh, and layout presets are behind authenticated AdminView disclosure', () => {
  assert.match(adminToolsSource, /刷新全部组件数据/)
  assert.match(adminToolsSource, /refreshAllWidgets/)
  assert.match(adminToolsSource, /HUB_LAYOUT_PRESETS/)
  assert.match(adminToolsSource, /默认全景/)
  assert.match(adminToolsSource, /专注极简/)
  assert.match(adminToolsSource, /数据优先/)
  assert.match(adminToolsSource, /applyLayoutPreset/)
  assert.match(adminViewSource, /<template v-else>[\s\S]*?<details class="admin-hub-tools-section glass enter"/)
  assert.match(adminViewSource, /<AdminHubTools v-if="loggedIn && adminToolsOpen"/)
  assert.doesNotMatch(adminToolsSource, /watch\(\(\) => props\.active/)
  assert.match(adminToolsSource, /onMounted\(loadToolPreferences\)/)
  assert.match(adminViewSource, /onAdminToolsToggle/)
})

test('HubCommandBar contains command execution history with replay and clear', () => {
  assert.match(commandBarSource, /tangwz:hub-command-history/)
  assert.match(commandBarSource, /命令执行历史/)
  assert.match(commandBarSource, /replayCommandHistoryItem/)
  assert.match(commandBarSource, /clearCommandHistory/)
})

test('the authenticated tools keep the existing persistent layout and card actions', () => {
  assert.match(adminToolsSource, /toggleHubWidgetCard\(widgetCards\.value, id\)/)
  assert.match(adminToolsSource, /moveHubWidgetCard\(widgetCards\.value, id, direction\)/)
  assert.match(adminToolsSource, /safeStorage\.set\(HUB_WIDGET_CARDS_STORAGE_KEY/)
  assert.match(adminToolsSource, /safeStorage\.set\(HUB_FAVORITE_ENTRIES_STORAGE_KEY/)
})
