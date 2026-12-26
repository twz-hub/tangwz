import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'

const vueSource = readFileSync(new URL('../src/components/travel/TripPlannerPanel.vue', import.meta.url), 'utf8')

const planKey = 'tangwz:travel-planner'
const itineraryKey = 'tangwz:trip-itinerary'

function plannerFixture(t, storage = new Map(), { create = true } = {}) {
  const { descriptor } = parse(vueSource)
  const source = ts.transpileModule(compileScript(descriptor, { id: 'planner-schedule-test' }).content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const blockedWrites = new Set()
  const copied = []
  const module = { exports: {} }
  vm.runInNewContext(source, {
    module, exports: module.exports, crypto,
    navigator: { clipboard: { writeText: async (text) => copied.push(text) } },
    require(name) {
      if (name === 'vue') return { ...vue, onMounted: callback => callback() }
      if (name === '@/components/DatePicker.vue') return {}
      if (name === '@/utils') return { safeStorage: {
        get: key => storage.get(key) ?? null,
        set: (key, value) => {
          if (blockedWrites.has(key)) return false
          storage.set(key, value)
          return true
        },
      } }
      assert.fail(`Unexpected dependency: ${name}`)
    },
  })
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const planner = scope.run(() => module.exports.default.setup({}, { expose() {} }))
  if (create) planner.createPlan()
  return { planner, storage, blockedWrites, copied }
}

test('planner fills the actual leap day and crosses from 0099 into 0100', (t) => {
  const { planner, storage } = plannerFixture(t)
  const plan = planner.activePlan.value
  plan.startDate = '0004-02-28'
  plan.endDate = '0004-03-01'
  planner.generateDays()
  assert.deepEqual(Array.from(plan.days, day => day.date), ['0004-02-28', '0004-02-29', '0004-03-01'])

  plan.startDate = '0099-12-31'
  plan.endDate = '0100-01-01'
  planner.generateDays()
  assert.deepEqual(JSON.parse(storage.get(planKey))[0].days.map(day => day.date), [
    '0004-02-28', '0004-02-29', '0004-03-01', '0099-12-31', '0100-01-01',
  ])
})

test('planner rejects an impossible date without rolling it into March', (t) => {
  const { planner } = plannerFixture(t)
  planner.activePlan.value.startDate = '0001-02-29'
  planner.activePlan.value.endDate = '0001-03-02'
  planner.generateDays()
  assert.equal(planner.activePlan.value.days.length, 0)
  assert.equal(planner.statusMsg.value, '请先选择有效的出发与返程日期')
})

test('planner reports failed draft saves and keeps edits until storage works', async (t) => {
  const { planner, storage, blockedWrites } = plannerFixture(t, new Map(), { create: false })
  blockedWrites.add(planKey)
  planner.createPlan()
  assert.match(planner.statusMsg.value, /草稿未能保存/)
  assert.equal(storage.has(planKey), false)
  const plan = planner.activePlan.value
  plan.title = '保留在本页'
  await vue.nextTick()
  assert.match(planner.statusMsg.value, /草稿未能保存/)

  blockedWrites.delete(planKey)
  plan.notes = '继续编辑'
  await vue.nextTick()
  assert.equal(JSON.parse(storage.get(planKey))[0].title, plan.title)
  assert.match(planner.statusMsg.value, /草稿已保存/)

  blockedWrites.add(planKey)
  planner.deletePlan(plan.id)
  assert.match(planner.statusMsg.value, /草稿未能保存/)
  assert.equal(planner.activePlan.value.id, plan.id)
  assert.equal(JSON.parse(storage.get(planKey))[0].id, plan.id)

  blockedWrites.delete(planKey)
  planner.deletePlan(plan.id)
  assert.equal(planner.activePlan.value, null)
  assert.deepEqual(JSON.parse(storage.get(planKey)), [])
})

test('planner refuses stale draft and itinerary snapshots without dropping local edits', async (t) => {
  const first = plannerFixture(t)
  const second = plannerFixture(t, first.storage, { create: false })
  first.planner.activePlan.value.notes = '另一标签已保存'
  await vue.nextTick()
  second.planner.activePlan.value.title = '仍保留此输入'
  await vue.nextTick()
  assert.equal(JSON.parse(first.storage.get(planKey))[0].notes, '另一标签已保存')
  assert.equal(second.planner.activePlan.value.title, '仍保留此输入')
  assert.match(second.planner.statusMsg.value, /另一标签已更新规划草稿/)

  first.planner.newScheduleTitle.value = '保留已存日程'
  first.planner.addScheduleItem()
  second.planner.newScheduleTitle.value = '保留未存日程'
  second.planner.addScheduleItem()
  assert.equal(JSON.parse(first.storage.get(itineraryKey))[0].title, '保留已存日程')
  assert.equal(second.planner.newScheduleTitle.value, '保留未存日程')
  assert.match(second.planner.statusMsg.value, /另一标签已更新日程明细.*手动备份输入/)
})

test('schedule operations persist before changing the list or clearing input; share uses real totals', async (t) => {
  const { planner, storage, blockedWrites, copied } = plannerFixture(t)
  Object.assign(planner.activePlan.value, { title: '杭州周末', budget: '¥3,000' })
  await vue.nextTick()

  planner.newScheduleTitle.value = '西湖游船'
  planner.newScheduleCost.value = '120'
  blockedWrites.add(itineraryKey)
  planner.addScheduleItem()
  assert.equal(planner.scheduleItems.value.length, 0)
  assert.equal(planner.newScheduleTitle.value, '西湖游船')
  assert.equal(planner.newScheduleCost.value, '120')
  assert.match(planner.statusMsg.value, /日程明细未能保存/)

  blockedWrites.delete(itineraryKey)
  planner.addScheduleItem()
  assert.equal(planner.newScheduleTitle.value, '')
  assert.equal(planner.newScheduleCost.value, '')
  planner.newScheduleTitle.value = '灵隐寺'
  planner.newScheduleCost.value = '80'
  planner.newScheduleDay.value = 2
  planner.addScheduleItem()
  assert.equal(planner.totalScheduledCost.value, 200)
  assert.equal(planner.remainingBudget.value, 2800)
  await planner.exportShareCard()
  assert.equal(planner.statusMsg.value, '已复制分享卡')
  assert.match(copied[0], /【杭州周末】/)
  assert.match(copied[0], /已排日程：¥200 \| 剩余：¥2800/)
  assert.match(copied[0], /第2天 灵隐寺 \(¥80\)/)

  planner.onScheduleDragStart(0)
  planner.onScheduleDrop(1)
  assert.deepEqual(JSON.parse(storage.get(itineraryKey)).map(item => item.title), ['灵隐寺', '西湖游船'])
  const firstItem = planner.scheduleItems.value[0]
  blockedWrites.add(itineraryKey)
  planner.removeScheduleItem(firstItem.id)
  assert.equal(planner.scheduleItems.value.length, 2)
  assert.match(planner.statusMsg.value, /日程明细未能保存/)
  blockedWrites.delete(itineraryKey)
  planner.removeScheduleItem(firstItem.id)
  assert.deepEqual(JSON.parse(storage.get(itineraryKey)).map(item => item.title), ['西湖游船'])
  assert.equal(planner.remainingBudget.value, 2880)
})
