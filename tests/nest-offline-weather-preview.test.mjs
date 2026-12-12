import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  OFFLINE_WEATHER_PREVIEW_MODES,
  OFFLINE_WEATHER_PREVIEW_GUIDE,
  offlineWeatherPreviewCatalog,
  offlineWeatherPreviewApplication,
  offlineWeatherPreviewComparison,
  createOfflineWeatherPreviewController,
  sampleOfflineWeatherPreview,
} from '../src/nest/offline-weather-preview.ts'

const at = (month, hour = 12, minute = 0) => new Date(2026, month - 1, 15, hour, minute)

const globals = ['Date', 'setTimeout', 'setInterval', 'requestAnimationFrame', 'fetch',
  'navigator', 'location', 'localStorage', 'sessionStorage']

function forbidGlobals(t) {
  const restore = []
  const forbid = () => { throw new Error('unexpected offline-preview side effect') }
  for (const key of globals) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, get: forbid })
    restore.push(() => old
      ? Object.defineProperty(globalThis, key, old)
      : delete globalThis[key])
  }
  const oldRandom = Math.random
  Math.random = forbid
  restore.push(() => { Math.random = oldRandom })
  t.after(() => restore.reverse().forEach((restoreOne) => restoreOne()))
}

test('preview modes are finite visual choices and expose no rendering resources', () => {
  assert.deepEqual(OFFLINE_WEATHER_PREVIEW_MODES, ['auto', 'rain', 'cloud', 'snow'])
  const sample = sampleOfflineWeatherPreview(at(3), 'cloud')
  assert.deepEqual(Object.keys(sample).sort(), ['cycle', 'kind', 'label', 'previewMode', 'season'])
  assert.equal(sample.previewMode, 'cloud')
  assert.equal(sample.kind, 'cloud')
  assert.equal(sample.season, 'spring')
  assert.equal(sample.label.includes('非实时天气'), true)
})

test('manual mode overrides only the illustration kind and auto follows local month again', () => {
  const date = at(1, 12)
  const auto = sampleOfflineWeatherPreview(date)
  const cycle = auto.cycle
  assert.deepEqual([auto.season, auto.kind, auto.previewMode], ['winter', 'snow', 'auto'])

  const manual = sampleOfflineWeatherPreview(date, 'rain', auto)
  assert.equal(manual, auto)
  assert.deepEqual([manual.season, manual.kind, manual.previewMode], ['winter', 'rain', 'rain'])
  assert.equal(manual.cycle, cycle)
  assert.equal(manual.cycle.daylight, 1)
  assert.equal(date.getHours(), 12)

  sampleOfflineWeatherPreview(date, 'auto', manual)
  assert.deepEqual([manual.season, manual.kind, manual.previewMode], ['winter', 'snow', 'auto'])
})

test('application checklist is a frozen pure description of conditions and bounded effects', () => {
  const autoToRain = offlineWeatherPreviewApplication('auto', 'rain', true)
  assert.deepEqual(autoToRain.conditions.map(({ key, satisfied }) => [key, satisfied]), [
    ['valid-modes', true], ['different-choice', true], ['panel-eligible', true], ['available', true],
  ])
  assert.deepEqual(autoToRain.effects.map(({ key }) => key), [
    'illustration', 'local-time', 'cat-routine', 'garden-cycle', 'weather-link',
  ])
  assert.match(autoToRain.effects[0].text, /细雨/)
  assert.match(autoToRain.effects[1].text, /不改变.*日期或时钟/)
  assert.match(autoToRain.effects[2].text, /不改变猫作息/)
  assert.match(autoToRain.effects[3].text, /不改变庭院昼夜时段/)
  assert.match(autoToRain.effects[4].text, /天气周期采样.*不是实时天气/)
  assert.equal(autoToRain.canApply, true)

  const rainToAuto = offlineWeatherPreviewApplication('rain', 'auto', true)
  assert.match(rainToAuto.effects[0].text, /访客本地月份/)
  assert.match(rainToAuto.effects[0].text, /不读取实时天气或天气预报/)
  assert.equal(offlineWeatherPreviewApplication('auto', 'auto', true).canApply, false)
  assert.equal(offlineWeatherPreviewApplication('auto', 'rain', false).canApply, false)
  const ineligible = offlineWeatherPreviewApplication('auto', 'rain', false, {
    available: false, unavailableReason: '输入法组合中',
  })
  assert.deepEqual(ineligible.conditions.map(({ key, satisfied }) => [key, satisfied]), [
    ['valid-modes', true], ['different-choice', true], ['panel-eligible', false], ['available', false],
  ])
  assert.match(ineligible.conditions.find(condition => condition.key === 'panel-eligible').text, /输入法组合中/)
  assert.equal(offlineWeatherPreviewApplication('invalid', 'rain', true), null)
  assert.ok(Object.isFrozen(autoToRain))
  assert.ok(Object.isFrozen(autoToRain.conditions))
  assert.ok(Object.isFrozen(autoToRain.conditions[0]))
  assert.ok(Object.isFrozen(autoToRain.effects))
  assert.ok(Object.isFrozen(autoToRain.effects[0]))
})

test('all 16 preselection pairs derive frozen status, effects and unavailable conditions from the existing models without side effects', t => {
  const controller = createOfflineWeatherPreviewController('snow')
  forbidGlobals(t)
  let pairs = 0
  for (const [index, mode] of OFFLINE_WEATHER_PREVIEW_MODES.entries()) {
    const catalog = offlineWeatherPreviewCatalog(mode)
    assert.ok(Object.isFrozen(catalog))
    assert.deepEqual(Object.keys(catalog), ['current', 'options'])
    assert.equal(catalog.current, OFFLINE_WEATHER_PREVIEW_GUIDE[index])
    assert.ok(Object.isFrozen(catalog.options))
    assert.deepEqual(catalog.options.map(option => option.mode), ['auto', 'rain', 'cloud', 'snow'])
    for (const [candidateIndex, option] of catalog.options.entries()) {
      pairs++
      const guide = OFFLINE_WEATHER_PREVIEW_GUIDE[candidateIndex]
      const comparison = offlineWeatherPreviewComparison(mode, option.mode)
      const application = offlineWeatherPreviewApplication(mode, option.mode, false, {
        available: true, unavailableReason: '',
      })
      assert.ok(Object.isFrozen(option))
      assert.equal(option.label, guide.label)
      assert.equal(option.description, guide.description)
      assert.equal(option.changed, comparison.changed)
      assert.equal(option.changed, mode !== option.mode)
      assert.deepEqual(option.effects, application.effects)
      assert.deepEqual(option.conditions, application.conditions)
      assert.equal(option.conditions.find(condition => condition.key === 'panel-eligible').satisfied, true)
      assert.equal(option.conditions.find(condition => condition.key === 'available').satisfied, false)
      assert.deepEqual(option.unmetConditions.map(condition => condition.key),
        option.conditions.filter(condition => !condition.satisfied).map(condition => condition.key))
      assert.deepEqual(option.unmetConditions.map(condition => condition.key),
        option.changed ? ['available'] : ['different-choice', 'available'])
      assert.equal(option.summary, option.changed
        ? '候选与当前不同且面板具备资格；目录尚未创建预演，也未确认或应用。'
        : '候选与当前相同；无需预演或应用。')
      assert.ok(Object.isFrozen(option.unmetConditions) && option.unmetConditions.every(Object.isFrozen))
      assert.ok(Object.isFrozen(option.effects) && option.effects.every(Object.isFrozen))
      assert.ok(Object.isFrozen(option.conditions) && option.conditions.every(Object.isFrozen))
      assert.equal(Object.hasOwn(option, 'canApply'), false, 'catalog is not an application controller')
    }
  }
  assert.equal(pairs, 16)
  assert.equal(controller.getMode(), 'snow', 'catalog cannot change an existing controller')
})

test('catalog unmet-condition matrix distinguishes same choice, eligible candidates, and ineligible panels', t => {
  forbidGlobals(t)
  let pairs = 0
  for (const current of OFFLINE_WEATHER_PREVIEW_MODES) {
    for (const [eligible, reason] of [[true, ''], [false, '隐藏、禁用、输入法组合或页面后台']]) {
      const catalog = offlineWeatherPreviewCatalog(current, eligible, reason)
      assert.ok(catalog)
      for (const option of catalog.options) {
        pairs++
        const sourceConditions = offlineWeatherPreviewApplication(current, option.mode, false, {
          available: eligible, unavailableReason: reason,
        }).conditions
        assert.deepEqual(option.conditions, sourceConditions, 'catalog retains original application conditions')
        assert.deepEqual(option.unmetConditions, sourceConditions.filter(condition => !condition.satisfied),
          'unmet list is filtered from the original truth mapping')
        assert.equal(option.panelEligible, eligible)
        if (option.mode === current) {
          assert.equal(option.summary, '候选与当前相同；无需预演或应用。')
          assert.deepEqual(option.unmetConditions.map(condition => condition.key), eligible
            ? ['different-choice', 'available'] : ['different-choice', 'panel-eligible', 'available'])
        } else if (eligible) {
          assert.equal(option.summary, '候选与当前不同且面板具备资格；目录尚未创建预演，也未确认或应用。')
          assert.deepEqual(option.unmetConditions.map(condition => condition.key), ['available'])
        } else {
          assert.equal(option.summary, '候选与当前不同，但面板当前不具备选择与确认资格。')
          assert.deepEqual(option.unmetConditions.map(condition => condition.key), ['panel-eligible', 'available'])
          assert.match(option.unmetConditions[0].text, /隐藏、禁用、输入法组合或页面后台/)
        }
      }
    }
  }
  assert.equal(pairs, 32)
})

test('preselection catalog fails closed for invalid values without coercion or auto fallback', t => {
  const uncoercible = { toString() { throw new Error('must not coerce input') } }
  forbidGlobals(t)
  for (const invalid of ['storm', '', 'AUTO', '__proto__', null, undefined, 0, false, [], {}, Symbol('auto'), uncoercible]) {
    assert.equal(offlineWeatherPreviewCatalog(invalid), null)
  }
})

test('controller stores only a visit-local mode and samples reusable output', () => {
  const controller = createOfflineWeatherPreviewController('rain')
  assert.equal(controller.getMode(), 'rain')
  assert.equal(controller.setMode('rain'), false)
  assert.equal(controller.setMode('cloud'), true)
  assert.equal(controller.getMode(), 'cloud')

  const out = controller.sample(at(3))
  assert.equal(out.kind, 'cloud')
  assert.equal(out.season, 'spring')
  assert.equal(out.previewMode, 'cloud')
  assert.equal(controller.sample(at(1), out), out)
  assert.deepEqual([out.kind, out.season, out.previewMode], ['cloud', 'winter', 'cloud'])

  assert.equal(controller.reset(), true)
  assert.equal(controller.reset(), false)
  assert.equal(controller.getMode(), 'auto')
  assert.equal(controller.sample(at(1), out).kind, 'snow')
})

test('invalid runtime mode safely falls back to auto without changing the date-derived sample', () => {
  const controller = createOfflineWeatherPreviewController('not-a-mode')
  assert.equal(controller.getMode(), 'auto')
  assert.equal(controller.setMode('not-a-mode'), false)
  assert.equal(controller.sample(at(3)).kind, 'rain')
  assert.equal(sampleOfflineWeatherPreview(at(6), 'not-a-mode').kind, 'cloud')
})

test('sampling is offline and has no hidden clock, timer, network, location, randomness or storage access', (t) => {
  const date = at(3, 18, 30)
  forbidGlobals(t)
  const controller = createOfflineWeatherPreviewController('snow')
  const first = controller.sample(date)
  const second = controller.sample(date)
  assert.equal(first.kind, 'snow')
  assert.equal(second.kind, 'snow')
  assert.equal(second.cycle.daylight, first.cycle.daylight)
})
