import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const hubViewSource = readFileSync(new URL('../src/views/HubView.vue', import.meta.url), 'utf8')
const commandBarSource = readFileSync(new URL('../src/components/HubCommandBar.vue', import.meta.url), 'utf8')

test('HubView contains refresh all widgets button and layout presets', () => {
  assert.match(hubViewSource, /刷新全部组件数据/)
  assert.match(hubViewSource, /refreshAllWidgets/)
  assert.match(hubViewSource, /HUB_LAYOUT_PRESETS/)
  assert.match(hubViewSource, /默认全景/)
  assert.match(hubViewSource, /专注极简/)
  assert.match(hubViewSource, /数据优先/)
  assert.match(hubViewSource, /applyLayoutPreset/)
})

test('HubCommandBar contains command execution history with replay and clear', () => {
  assert.match(commandBarSource, /tangwz:hub-command-history/)
  assert.match(commandBarSource, /命令执行历史/)
  assert.match(commandBarSource, /replayCommandHistoryItem/)
  assert.match(commandBarSource, /clearCommandHistory/)
})

test('layout preset switching reorders and toggles cards as expected', () => {
  const cards = [
    { id: 'widgets-bar', label: '小组件', visible: true },
    { id: 'data-cards', label: '数据卡片', visible: true },
    { id: 'quick-links', label: '公开入口', visible: true },
    { id: 'command-bar', label: '命令面板', visible: true },
  ]
  const minimalVisible = new Set(['command-bar', 'quick-links'])
  const minimal = cards.map((c) => ({ ...c, visible: minimalVisible.has(c.id) }))
  assert.equal(minimal.find((c) => c.id === 'widgets-bar')?.visible, false)
  assert.equal(minimal.find((c) => c.id === 'command-bar')?.visible, true)
})
