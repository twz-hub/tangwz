import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import { CAT_ROUTINE_WEEKDAYS, CAT_STATUS_UNKNOWN, sampleCatStatus } from '../src/nest/cat-status.ts'
import * as routine from '../src/nest/cat-routine.ts'
import { changeRoutineReminder, createRoutineReminderHistory, createRoutineReminderState, recordRoutineReminder, sampleRoutineReminder } from '../src/nest/routine-reminder.ts'

const componentFile = new URL('../src/components/NestCatStatus.vue', import.meta.url)
const componentSource = readFileSync(componentFile, 'utf8')
const { descriptor, errors } = parse(componentSource, { filename: componentFile.pathname })
assert.deepEqual(errors, [])
const compiled = ts.transpileModule(
  compileScript(descriptor, { id: 'cat-status-test', inlineTemplate: true }).content,
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText

class Click {
  constructor(isTrusted = true, type = 'click') { this.isTrusted = isTrusted; this.type = type }
}

function component(snapshot, reminder, history) {
  const node = (type, text = '') => ({ type, text, children: [], props: {}, parent: null })
  const root = node('root')
  const renderer = vue.createRenderer({
    createElement: type => node(type),
    createText: text => node('#text', text),
    createComment: text => node('#comment', text),
    setText(value, text) { value.text = text },
    setElementText(value, text) { value.text = text; value.children = [] },
    parentNode: value => value.parent,
    nextSibling(value) {
      const siblings = value.parent?.children ?? []
      return siblings[siblings.indexOf(value) + 1] ?? null
    },
    patchProp(value, key, previous, next) { value.props[key] = next },
    insert(value, parent, anchor = null) {
      if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1)
      value.parent = parent
      const index = anchor ? parent.children.indexOf(anchor) : -1
      if (index < 0) parent.children.push(value)
      else parent.children.splice(index, 0, value)
    },
    remove(value) {
      if (value.parent) value.parent.children.splice(value.parent.children.indexOf(value), 1)
      value.parent = null
    },
  })
  const module = { exports: {} }
  const document = { hidden: false }
  vm.runInNewContext(compiled, {
    module, document, MouseEvent: Click,
    exports: module.exports,
    require(id) {
      if (id === 'vue') return vue
      if (id === '@/nest/cat-routine') return routine
      if (id === '@/nest/routine-reminder') return { ROUTINE_REMINDER_ADVANCE_OPTIONS: Object.freeze([0, 5, 10]) }
      if (id === '@/nest/cat-status') return { CAT_ROUTINE_WEEKDAYS }
      throw new Error(`Unexpected dependency: ${id}`)
    },
  })
  const current = vue.shallowRef(snapshot)
  const preference = vue.shallowRef(reminder)
  const recent = vue.shallowRef(history)
  const events = []
  const app = renderer.createApp({ render: () => vue.h(module.exports.default, {
    snapshot: current.value, reminder: preference.value, history: recent.value, onReminder: (...args) => events.push(args),
  }) })
  app.mount(root)
  const all = (value = root) => [value, ...value.children.flatMap(child => all(child))]
  return { app, all, document, events, text: () => all().map(value => value.text).join(' '),
    update(next, model = preference.value, history = recent.value) { current.value = next; preference.value = model; recent.value = history; return vue.nextTick() } }
}

test('recent reminder history is a collapsed read-only list and follows the visit snapshot', async t => {
  const at = minute => new Date(2026, 11, 15, 0, minute)
  const status = sampleCatStatus({ available: true, routineDate: at(599) })
  const reminder = sampleRoutineReminder(createRoutineReminderState(), at(599), true)
  const empty = createRoutineReminderHistory()
  const mounted = component(status, reminder, empty)
  t.after(() => mounted.app.unmount())
  const list = () => mounted.all().find(value => 'data-routine-reminder-history' in value.props)
  assert.equal(list(), undefined)
  const first = recordRoutineReminder(empty, reminder, at(600))
  const secondPrevious = changeRoutineReminder(sampleRoutineReminder(reminder, at(940), true), 10)
  const history = recordRoutineReminder(first, secondPrevious, at(950))
  await mounted.update(status, reminder, history)
  const details = list()
  assert.equal(details.type, 'details')
  assert.equal(Object.hasOwn(details.props, 'open'), false)
  const nodes = mounted.all(details)
  assert.match(nodes.find(value => value.type === 'summary').text, /本次访问近期提醒 · 2 条/)
  const rows = () => mounted.all(list()).filter(value => value.type === 'li').map(value =>
    mounted.all(value).map(child => child.text).join(' ').trim())
  const early = '2026-12-15 · 16:00–18:00 · 醒来整理 提前 10 分钟'
  const onTime = '2026-12-15 · 10:00–16:00 · 午间小睡 准点'
  assert.deepEqual(rows(), [early, onTime])
  const filters = () => mounted.all(list()).filter(value => value.type === 'button')
  assert.deepEqual(filters().map(value => value.text), ['全部', '准点', '提前 5 分钟', '提前 10 分钟'])
  for (const [label, expected] of [['提前 10 分钟', [early]], ['提前 5 分钟', []], ['准点', [onTime]], ['全部', [early, onTime]]]) {
    filters().find(value => value.text === label).props.onClick()
    await vue.nextTick()
    assert.deepEqual(filters().filter(value => value.props['aria-pressed']).map(value => value.text), [label])
    assert.deepEqual(rows(), expected)
    assert.equal(mounted.all(list()).some(value => value.text === '当前筛选没有提醒。'), !expected.length)
  }
  assert.deepEqual(mounted.events, [])
  await mounted.update(sampleCatStatus({ available: false }), reminder, history)
  assert.ok(list(), 'past reminders are not a claim that the current scene is available')
  assert.equal(history.length, 2)
  await mounted.update(status, reminder, empty)
  assert.equal(list(), undefined)
})

test('samples only fixed labels, preserves state honesty and does not infer a missing routine', () => {
  const snapshot = sampleCatStatus({
    available: true,
    behavior: 'sleep',
    mood: 'sleepy',
    // Missing scene snapshots must stay unknown even if behavior suggests sleep.
    seasonalTitle: '给尾巴暖一暖',
    care: ['cat', 'feed', 'wand', 'yarn'],
  })
  assert.deepEqual(snapshot, {
    available: true,
    availabilityLabel: '场景可用',
    behaviorLabel: '睡觉',
    moodLabel: '困倦',
    routineLabel: CAT_STATUS_UNKNOWN,
    routineCalendar: null,
    seasonalLabel: '给尾巴暖一暖',
    careLabels: ['摸摸麦麦', '喂食体验', '逗猫棒', '毛线球'],
  })
  assert.ok(Object.isFrozen(snapshot))
  assert.ok(Object.isFrozen(snapshot.careLabels))
})

test('status renders an actual allowlisted sampled routine but never derives it from behavior', () => {
  const status = sampleCatStatus({ available: true, behavior: 'sleep', mood: 'sleepy', routine: 'feed' })
  assert.equal(status.behaviorLabel, '睡觉')
  assert.equal(status.moodLabel, '困倦')
  assert.equal(status.routineLabel, '进食姿态')
  assert.match(component(status).text(), /日常节律 进食姿态/)
})

test('routine calendar highlights the scene-local weekday and current fixed slot', () => {
  const routineDate = new Date(2026, 11, 15, 14, 5)
  const snapshot = sampleCatStatus({ available: true, routine: 'sleep', routineDate, care: [] })
  assert.equal(snapshot.routineCalendar?.weekday, 2)
  assert.equal(snapshot.routineCalendar?.minuteOfDay, 845)
  assert.equal(snapshot.routineCalendar?.minuteLabel, '14:05')
  assert.equal(snapshot.routineCalendar?.slot.startMinute, 600)
  assert.equal(snapshot.routineCalendar?.slot.label, '午间小睡')
  assert.equal(sampleCatStatus({ available: false, routineDate }).routineCalendar, null,
    'an unavailable scene must not expose a stale calendar highlight')
  assert.equal(sampleCatStatus({ available: true, routineDate: new Date(Number.NaN) }).routineCalendar, null)
})

test('calendar covers each boundary exactly once and accepts only a real local Date', () => {
  for (let minute = 0; minute < 1440; minute++) {
    const date = new Date(2026, 11, 15, Math.floor(minute / 60), minute % 60)
    const status = sampleCatStatus({ available: true, routineDate: date })
    const expected = routine.CAT_ROUTINE_SCHEDULE.find(slot => slot.startMinute <= minute && minute < slot.endMinute)
    assert.equal(status.routineCalendar.slot, expected)
    assert.equal(status.routineCalendar.weekday, 2)
    assert.equal(status.routineLabel, CAT_STATUS_UNKNOWN, 'calendar is a timetable, not proof of an actual pose')
  }
  const otherRealm = vm.runInNewContext('new Date(2026, 11, 15, 7, 20)')
  assert.equal(sampleCatStatus({ available: true, routineDate: otherRealm }).routineCalendar.slot.startMinute, 440)
  for (const value of [null, undefined, '2026-12-15', {}, { getTime: () => 0, getDay: () => 2 }]) {
    assert.equal(sampleCatStatus({ available: true, routineDate: value }).routineCalendar, null)
  }
})

test('calendar removes old highlights when unavailable and resumes on the next scene sample', async () => {
  const mounted = component(sampleCatStatus({ available: true, routineDate: new Date(2026, 11, 14, 23, 59) }))
  assert.deepEqual(mounted.all().filter(value => value.props['aria-current'] === 'date').map(value => value.props['data-routine-weekday']), [1])
  assert.deepEqual(mounted.all().filter(value => value.props['aria-current'] === 'time').map(value => value.props['data-routine-start']), [1320])
  await mounted.update(sampleCatStatus({ available: false, routineDate: new Date(2026, 11, 14, 23, 59) }))
  assert.equal(mounted.all().filter(value => value.props['aria-current']).length, 0)
  assert.match(mounted.text(), /当前时段未知/)
  assert.equal(mounted.all().filter(value => value.props['data-routine-weekday'] !== undefined).length, 7)
  await mounted.update(sampleCatStatus({ available: true, routineDate: new Date(2026, 11, 15, 0, 0) }))
  assert.deepEqual(mounted.all().filter(value => value.props['aria-current'] === 'date').map(value => value.props['data-routine-weekday']), [2])
  assert.deepEqual(mounted.all().filter(value => value.props['aria-current'] === 'time').map(value => value.props['data-routine-start']), [0])
  mounted.app.unmount()
})

test('unknown values and untrusted text fail closed without leaking into labels', () => {
  const secret = 'do-not-render-this'
  const snapshot = sampleCatStatus({
    available: false,
    behavior: secret,
    mood: secret,
    routine: secret,
    seasonalTitle: secret,
    care: [secret, '__proto__', 'constructor'],
  })
  assert.equal(snapshot.available, false)
  assert.equal(snapshot.availabilityLabel, '场景暂不可用')
  assert.equal(snapshot.behaviorLabel, CAT_STATUS_UNKNOWN)
  assert.equal(snapshot.moodLabel, CAT_STATUS_UNKNOWN)
  assert.equal(snapshot.routineLabel, CAT_STATUS_UNKNOWN)
  assert.equal(snapshot.seasonalLabel, CAT_STATUS_UNKNOWN)
  assert.deepEqual(snapshot.careLabels, [CAT_STATUS_UNKNOWN])
  assert.doesNotMatch(JSON.stringify(snapshot), /do-not-render-this|__proto__|constructor/)
})

test('care labels are fixed, deduplicated, and unavailable snapshots remain immutable', () => {
  const care = ['yarn', 'cat', 'yarn', 'unknown']
  const snapshot = sampleCatStatus({ available: false, care })
  care.push('feed')
  assert.deepEqual(snapshot.careLabels, ['毛线球', '摸摸麦麦'])
  assert.throws(() => snapshot.careLabels.push('secret'), TypeError)
  assert.deepEqual(sampleCatStatus({ available: true, behavior: 'idle', mood: 'calm', routine: 'wake', seasonalTitle: '安静待一会儿', care: [] }).careLabels, [CAT_STATUS_UNKNOWN])
})

test('weekly overview highlights only the current local day and routine slot', () => {
  const mounted = component(sampleCatStatus({
    available: true, routine: 'sleep', routineDate: new Date(2026, 11, 15, 14, 5), care: [],
  }))
  const weekDays = mounted.all().filter(value => value.props['data-routine-weekday'] !== undefined)
  assert.equal(weekDays.length, 7)
  assert.deepEqual(weekDays.filter(value => value.props['aria-current'] === 'date').map(value => value.props['data-routine-weekday']), [2])
  const activeSlots = mounted.all().filter(value => value.props['data-active-slot'] === 'true')
  assert.equal(activeSlots.length, 1)
  assert.equal(activeSlots[0].props['data-routine-start'], 600)
  assert.match(mounted.text(), /周概览/)
  assert.match(mounted.text(), /14:05\s*·\s*10:00–16:00\s*·\s*午间小睡/)
  mounted.app.unmount()
})

test('reminder controls only request changes to the matching sampled slot and preserve calendar accessibility', async t => {
  const date = new Date(2026, 11, 15, 7, 19)
  const status = sampleCatStatus({ available: true, routineDate: date })
  const reminder = sampleRoutineReminder(createRoutineReminderState(), date, true)
  const mounted = component(status, reminder)
  t.after(() => mounted.app.unmount())
  const buttons = () => mounted.all().filter(value => value.type === 'button')
  const region = mounted.all().find(value => value.props.role === 'status')
  const group = mounted.all().find(value => value.props.role === 'group')
  assert.equal(group.props['aria-describedby'], region.props.id)
  assert.equal(region.props['aria-live'], 'polite')
  assert.equal(region.props['aria-atomic'], 'true')
  assert.match(mounted.text(), /作息提醒.*07:00–07:20.*早餐姿态/)
  assert.match(mounted.text(), /日常节律\s*未知/, 'the timetable does not prove that the pose has begun')
  assert.equal(mounted.all().filter(value => value.props['aria-current'] === 'time').length, 1)
  assert.equal(buttons().length, 5)
  const button = label => buttons().find(value => value.text === label)
  const mute = button('静音作息提醒').props.onClick
  const snooze = button('暂缓至下个时段').props.onClick
  for (const event of [new Click(false), new Click(true, 'keydown'), { isTrusted: true, type: 'click' }]) mute(event)
  mounted.document.hidden = true
  snooze(new Click())
  mounted.document.hidden = false
  assert.deepEqual(mounted.events, [])
  const event = new Click()
  snooze(event)
  assert.deepEqual(mounted.events, [[event, 'snooze', reminder]])
  assert.equal(reminder.snoozed, false, 'the parent owns reminder state')
  const snoozed = changeRoutineReminder(reminder, 'snooze')
  await mounted.update(status, snoozed)
  assert.match(mounted.text(), /作息提醒已暂缓至下个时段/)
  mute(new Click())
  snooze(new Click())
  assert.equal(mounted.events.length, 1, 'detached controls cannot override a newer sample')
  button('取消暂缓').props.onClick(event)
  button('静音作息提醒').props.onClick(event)
  assert.deepEqual(mounted.events.slice(1), [[event, 'resume', snoozed], [event, 'mute', snoozed]])
  const muted = changeRoutineReminder(snoozed, 'mute')
  await mounted.update(status, muted)
  assert.match(mounted.text(), /作息提醒已静音/)
  assert.ok(button('暂缓至下个时段').props.disabled)
  button('取消静音').props.onClick(event)
  assert.deepEqual(mounted.events.at(-1), [event, 'unmute', muted])
})

test('advance choices are explicit, independent from mute, and detached controls cannot alter a newer preference', async t => {
  const date = new Date(2026, 11, 15, 9, 40)
  const status = sampleCatStatus({ available: true, routineDate: date })
  let reminder = sampleRoutineReminder(createRoutineReminderState(), date, true)
  const mounted = component(status, reminder)
  t.after(() => mounted.app.unmount())
  const choices = () => mounted.all().filter(value => value.type === 'button' && 'aria-pressed' in value.props)
  const buttons = choices()
  const stale = buttons[2].props.onClick
  assert.deepEqual(buttons.map(button => button.text), ['准点', '提前 5 分钟', '提前 10 分钟'])
  assert.deepEqual(buttons.map(button => button.props['aria-pressed']), [true, false, false])
  for (const event of [new Click(false), new Click(true, 'keydown'), { isTrusted: true, type: 'click' }]) buttons[1].props.onClick(event)
  mounted.document.hidden = true
  buttons[1].props.onClick(new Click())
  mounted.document.hidden = false
  assert.deepEqual(mounted.events, [])
  const event = new Click()
  buttons[1].props.onClick(event)
  assert.deepEqual(mounted.events, [[event, 5, reminder]])
  reminder = changeRoutineReminder(reminder, 5)
  await mounted.update(status, reminder)
  assert.deepEqual(choices().map(button => button.props['aria-pressed']), [false, true, false])
  stale(event)
  assert.equal(mounted.events.length, 1)
  reminder = changeRoutineReminder(reminder, 'mute')
  await mounted.update(status, reminder)
  assert.ok(choices().every(button => !button.props.disabled))
  choices()[2].props.onClick(event)
  assert.deepEqual(mounted.events.at(-1), [event, 10, reminder])
  assert.equal(reminder.muted, true, 'the child only requests a preference and never unmutes it')
  assert.equal(reminder.advanceMinutes, 5)
})

test('an unavailable, late or mismatched reminder cannot show an old label or submit an action', async t => {
  const date = new Date(2026, 11, 15, 7, 20)
  const status = sampleCatStatus({ available: true, routineDate: date })
  const reminder = sampleRoutineReminder(createRoutineReminderState(), date, true)
  const mounted = component(status, reminder)
  t.after(() => mounted.app.unmount())
  const regionText = () => mounted.all(mounted.all().find(value => value.props.role === 'status')).map(value => value.text).join(' ')
  const captured = mounted.all().find(value => value.type === 'button').props.onClick
  for (const [snapshot, model] of [
    [sampleCatStatus({ available: false, routineDate: date }), reminder],
    [sampleCatStatus({ available: true }), reminder],
    [sampleCatStatus({ available: true, routineDate: new Date(2026, 11, 15, 7, 19) }), reminder],
    [sampleCatStatus({ available: true, routineDate: new Date(2026, 11, 16, 7, 20) }), reminder],
    [status, sampleRoutineReminder(reminder, date, false)],
    [status, { ...reminder, slot: { ...reminder.slot, label: 'private-value' } }],
  ]) {
    await mounted.update(snapshot, model)
    assert.match(regionText(), /等待有效场景帧/)
    assert.doesNotMatch(regionText(), /晨间玩耍|private-value/)
    for (const button of mounted.all().filter(value => value.type === 'button')) {
      assert.ok(button.props.disabled)
      button.props.onClick(new Click())
    }
    captured(new Click())
  }
  assert.deepEqual(mounted.events, [])
  await mounted.update(status, reminder)
  assert.match(regionText(), /晨间玩耍/)
})

test('component renders a read-only text panel and never renders caller strings as markup', () => {
  const secret = 'private caller text'
  const snapshot = sampleCatStatus({ available: true, behavior: 'idle', mood: 'calm', seasonalTitle: secret, care: [secret] })
  const mounted = component(snapshot)
  const text = mounted.text()
  assert.match(text, /麦麦现在的状态/)
  assert.match(text, /日常节律\s*未知/)
  assert.match(text, /场景状态，不是真实动物健康监测。/)
  assert.match(text, /安静待着/)
  assert.match(text, /平静/)
  assert.match(text, /未知/)
  assert.doesNotMatch(text, /private caller text/)
  const slots = mounted.all().filter(value => value.props['data-routine-start'] !== undefined)
  assert.equal(slots.length, routine.CAT_ROUTINE_SCHEDULE.length)
  assert.deepEqual(slots.map(value => value.props['data-routine-start']), routine.CAT_ROUTINE_SCHEDULE.map(slot => slot.startMinute))
  for (const slot of routine.CAT_ROUTINE_SCHEDULE) {
    assert.ok(text.includes(slot.timeLabel) && text.includes(slot.label))
  }
  assert.equal(Object.hasOwn(mounted.all().find(value => value.type === 'details').props, 'open'), false)
  assert.match(text, /进食只是姿态/)
  assert.match(text, /不打断走动、跳跃或当前互动/)
  assert.equal(mounted.all().filter(value => value.type === 'button').length, 0)
  assert.equal(mounted.all().filter(value => value.type === 'input' || value.type === 'textarea').length, 0)
  assert.doesNotMatch(componentSource, /v-html|fetch\s*\(|localStorage|sessionStorage|setTimeout|setInterval|requestAnimationFrame|<progress\b/)
  mounted.app.unmount()
})
