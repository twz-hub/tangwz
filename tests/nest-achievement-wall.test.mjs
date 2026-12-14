import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { compileScript, compileStyle, parse } from '@vue/compiler-sfc'
import { renderToString } from '@vue/server-renderer'
import ts from 'typescript'
import * as vue from 'vue'
import * as achievements from '../src/nest/visitor-achievements.ts'
import * as achievementGuide from '../src/nest/visitor-achievement-guide.ts'

const { createVisitorAchievementState: empty, applyVisitorAchievementEvent: apply, visitorAchievementBadges: badges, VISITOR_ACHIEVEMENT_OBJECTS: OBJECTS } = achievements
const interact = object => ({ type: 'interaction', object })
const all = () => [...OBJECTS.map(interact), { type: 'game-won', game: 'memory' }, { type: 'photo-captured' }].reduce(apply, empty())

const filename = new URL('../src/components/NestAchievementWall.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor, errors } = parse(source)
assert.deepEqual(errors, [])
const script = compileScript(descriptor, { id: 'achievement-wall-test', inlineTemplate: true })
const compiled = ts.transpileModule(script.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const module = { exports: {} }
const forbiddenCalls = []
const forbidden = name => () => { forbiddenCalls.push(name); assert.fail(`Unexpected read-only wall side effect: ${name}`) }
vm.runInNewContext(compiled, {
  fetch: forbidden('fetch'),
  localStorage: { getItem: forbidden('storage read'), setItem: forbidden('storage write'), removeItem: forbidden('storage delete') },
  sessionStorage: { getItem: forbidden('session read'), setItem: forbidden('session write') },
  navigator: { sendBeacon: forbidden('beacon') },
  setTimeout: forbidden('timer'),
  setInterval: forbidden('interval'),
  module,
  exports: module.exports,
  require(id) {
    if (id === 'vue') return vue
    if (id === '@/nest/visitor-achievements') return achievements
    if (id === '@/nest/visitor-achievement-guide') return achievementGuide
    assert.fail(`Unexpected achievement wall dependency ${id}`)
  },
})
const CompiledWall = module.exports.default

function categoryButton(wall, label) {
  return wall.findAll('button').find(node => wall.text(node) === label || node.props['aria-label']?.startsWith(`${label}，`))
}

function mountWall(initial = empty(), storageAvailable = true) {
  const element = (type, text = '') => ({ type, text, children: [], props: {}, parent: null })
  const renderer = vue.createRenderer({
    createElement: element,
    createText: text => element('#text', text),
    createComment: text => element('#comment', text),
    setText(node, text) { node.text = text },
    setElementText(node, text) { node.text = text; node.children = [] },
    patchProp(node, key, _previous, next) { node.props[key] = next },
    parentNode: node => node.parent,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    insert(node, parent, anchor = null) {
      if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, node)
      node.parent = parent
    },
    remove(node) {
      if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
      node.parent = null
    },
  })
  const state = vue.shallowRef(initial)
  const available = vue.ref(storageAvailable)
  const root = element('root')
  const app = renderer.createApp({ render: () => vue.h(CompiledWall, { state: state.value, storageAvailable: available.value }) })
  app.mount(root)
  function findAll(type, node = root) {
    return [...(node.type === type ? [node] : []), ...node.children.flatMap(child => findAll(type, child))]
  }
  function text(node = root) {
    return node.text + node.children.map(text).join('')
  }
  function click(label) {
    const button = findAll('button').find(node => text(node) === label || node.props['aria-label']?.startsWith(`${label}，`))
    assert.ok(button, `Missing button ${label}`)
    button.props.onClick()
  }
  return { app, state, available, findAll, text, click }
}

test('pinned badge survives filters and updates only from canonical parent records', async () => {
  const wall = mountWall()
  try {
    const select = wall.findAll('select')[0]
    select.props.onChange({ target: { value: 'room-explorer' } })
    await vue.nextTick()
    assert.match(wall.text(wall.findAll('section').find(node => 'data-achievement-pin' in node.props)), /还需任选 4 种/)
    wall.click('待完成建议')
    await vue.nextTick()
    wall.click('游戏与拍照')
    await vue.nextTick()
    assert.equal(select.props.value, 'room-explorer')
    wall.state.value = ['cat', 'tea', 'fire', 'art'].map(interact).reduce(apply, empty())
    await vue.nextTick()
    assert.match(wall.text(wall.findAll('section').find(node => 'data-achievement-pin' in node.props)), /已获得；无需重复体验/)
    wall.state.value = empty()
    await vue.nextTick()
    assert.equal(select.props.value, '')
    assert.deepEqual(forbiddenCalls, [])
  } finally { wall.app.unmount() }
})

test('eleventh-phase cards merge canonical summaries into closed read-only disclosure triggers across all v1 signals', async () => {
  const catalog = badges(empty())
  const wall = mountWall(empty(), false)
  try {
    for (let mask = 0; mask < 256; mask++) {
      const state = Object.freeze({
        version: 1,
        interactions: Object.freeze(OBJECTS.filter((_object, index) => mask & (1 << index))),
        memoryWon: Boolean(mask & 64),
        photoCaptured: Boolean(mask & 128),
      })
      wall.state.value = state
      await vue.nextTick()
      for (const earned of [true, false]) {
        wall.click(earned ? '已获得' : '待完成建议')
        await vue.nextTick()
        const entries = earned
          ? achievementGuide.visitorAchievementSnapshots(state).filter(item => item.unlocked)
          : achievementGuide.visitorAchievementGoals(state)
        const cards = wall.findAll('li')
        assert.equal(cards.length, entries.length)
        for (const entry of entries) {
          const card = cards.find(node => wall.findAll('h3', node).some(title => wall.text(title) === entry.title))
          assert.ok(card)
          const heading = wall.findAll('h3', card)[0]
          assert.ok(heading.props.id)
          assert.equal(wall.findAll('h3').filter(node => node.props.id === heading.props.id).length, 1)
          assert.ok(heading.props.id.endsWith(`-${earned ? 'earned' : 'goal'}-${entry.id}`))
          const lists = wall.findAll('dl', card)
          const records = lists.filter(node => node.props['aria-labelledby'] === heading.props.id)
          assert.equal(records.length, 1, 'each full condition list is named by its own badge heading')
          const remaining = lists.filter(node => node.props['aria-label'] === '尚需条件')
          assert.equal(remaining.length, entry.remainingConditions.length ? 1 : 0)
          if (remaining.length) {
            const summaryId = `${heading.props.id}-remaining`
            const targets = wall.findAll('span').filter(node => node.props.id === summaryId)
            assert.equal(targets.length, 1)
            assert.ok(wall.findAll('span', card).includes(targets[0]))
            assert.equal(wall.text(targets[0]), entry.remainingSummary)
            assert.equal(remaining[0].props['aria-describedby'], `${heading.props.id} ${summaryId}`)
          }
          const body = earned ? card.children.find(node => node.props.class === 'badge-copy') : card
          const directParagraphs = body.children.filter(node => node.type === 'p')
          assert.deepEqual(directParagraphs, [])
          const details = wall.findAll('details', body)[0]
          const trigger = details.children[0]
          const summaries = wall.findAll('span', trigger).filter(node => node.props.class === 'condition-summary')
          assert.equal(summaries.length, 1)
          assert.equal(wall.text(summaries[0]), `${entry.conditionSummary} ${earned ? '徽章已获得' : entry.remainingSummary}`)
          assert.equal(summaries[0].parent, trigger)
          assert.equal(trigger.props.onClick, undefined)
          assert.equal(wall.findAll('button', trigger).length, 0)
          assert.equal(wall.findAll('a', trigger).length, 0)
          assert.equal(wall.findAll('input', trigger).length, 0)
          assert.equal(details.props.open, undefined)
          assert.equal(details.props.onToggle, undefined)
          assert.equal(details.children[0].type, 'summary')
          const description = earned ? catalog.find(item => item.id === entry.id).description : entry.guidance
          assert.ok(wall.findAll('p', details).some(node => wall.text(node) === description))
          const requirement = wall.findAll('p', details).find(node => wall.text(node) === entry.requirement)
          assert.ok(requirement)
          assert.equal(requirement.props.id, `${heading.props.id}-requirement`)
          assert.equal(records[0].props['aria-describedby'], requirement.props.id)
          assert.equal(wall.findAll('p').filter(node => node.props.id === requirement.props.id).length, 1)
          assert.equal(wall.findAll('button', details).length, 0)
          // The custom renderer only models disclosure state; this is not native-browser acceptance.
          details.props.open = true
          details.props.open = false
          assert.equal(wall.state.value, state)
        }
      }
    }
    assert.deepEqual(forbiddenCalls, [])
    assert.deepEqual(Object.keys(CompiledWall.emits ?? {}), [])
  } finally {
    wall.app.unmount()
  }
})

test('wall renders earned-only empty state and lets a new visitor view all suggestions', async () => {
  const wall = mountWall()
  try {
    assert.equal(wall.findAll('li').length, 0)
    assert.equal(wall.findAll('svg').length, 0)
    assert.match(wall.text(), /本机探访徽章/)
    assert.match(wall.text(), /已获得 0 枚徽章/)
    const earnedCount = wall.findAll('p').find(node => node.props.class === 'earned-count')
    assert.ok(earnedCount)
    assert.equal(earnedCount.props.role, 'status')
    assert.equal(earnedCount.props['aria-live'], 'polite')
    assert.equal(earnedCount.props['aria-atomic'], 'true')
    assert.equal(wall.text(earnedCount), '已获得 0 枚徽章。')
    assert.match(wall.text(), /进度保留在此浏览器本机/)
    assert.match(wall.text(), /还没有获得徽章/)
    assert.equal(wall.findAll('button').filter(button => button.props['aria-pressed'] === true).length, 2)
    wall.state.value = all()
    await vue.nextTick()
    assert.equal(wall.text(earnedCount), '已获得 6 枚徽章。')
    assert.equal(earnedCount.props.role, 'status')
    assert.equal(earnedCount.props['aria-live'], 'polite')
    assert.equal(earnedCount.props['aria-atomic'], 'true')
    wall.state.value = empty()
    await vue.nextTick()
    wall.click('待完成建议')
    await vue.nextTick()
    assert.equal(wall.findAll('li').length, 6)
    assert.equal(wall.findAll('h3').length, 6)
    assert.match(wall.text(), /只根据现有本机进度生成/)
    assert.match(wall.text(), /当前显示 6 条待完成建议/)
    assert.doesNotMatch(wall.text(), /未获得/)
  } finally {
    wall.app.unmount()
  }
})

test('pending and earned headings share the same six visible badge designs outside the disclosures', async t => {
  const wall = mountWall()
  t.after(() => wall.app.unmount())
  function designs() {
    return wall.findAll('li').map(card => {
      const heading = wall.findAll('h3', card)[0]
      const icons = wall.findAll('svg', card).filter(node => node.props.class === 'badge-emblem')
      assert.equal(icons.length, 1)
      const icon = icons[0]
      assert.equal(icon.parent, heading.parent)
      assert.equal(wall.findAll('svg', wall.findAll('details', card)[0]).length, 0)
      assert.equal(icon.props['aria-hidden'], 'true')
      assert.equal(icon.props.focusable, 'false')
      assert.equal(icon.props.fill, 'currentColor')
      assert.equal(icon.props.width, '72')
      assert.equal(icon.props.height, '84')
      assert.equal(icon.props.viewBox, '0 0 64 76')
      const path = wall.findAll('path', icon)[0].props.d
      assert.ok(path)
      return [wall.text(heading), path]
    })
  }
  wall.click('待完成建议')
  await vue.nextTick()
  const pending = designs()
  assert.equal(new Set(pending.map(([, path]) => path)).size, 6)
  wall.state.value = all()
  await vue.nextTick()
  wall.click('已获得')
  await vue.nextTick()
  assert.deepEqual(designs(), pending)
})

test('engraved catalog plates visibly map one distinct monochrome design to each canonical badge in both filtered views', async t => {
  const wall = mountWall()
  t.after(() => wall.app.unmount())
  const renderPlateMap = () => new Map(wall.findAll('li').map(card => {
    const title = wall.findAll('h3', card)[0]
    const plate = wall.findAll('div', card).find(node => String(node.props.class).split(' ').includes('badge-plate'))
    assert.ok(plate, `Missing engraved plate for ${wall.text(title)}`)
    assert.equal(plate.props['aria-hidden'], 'true')
    const number = wall.findAll('span', plate).find(node => node.props.class === 'plate-number')
    const caption = wall.findAll('span', plate).find(node => node.props.class === 'plate-caption')
    const engraving = wall.findAll('svg', plate)[0]
    assert.ok(number && caption && engraving)
    assert.equal(engraving.props.viewBox, '0 0 144 112')
    assert.equal(engraving.props.fill, 'none')
    assert.equal(engraving.props.stroke, 'currentColor')
    const path = wall.findAll('path', engraving)[0]
    assert.ok(path?.props.d)
    return [wall.text(title), { plateClass: plate.props.class, number: wall.text(number), caption: wall.text(caption), path: path.props.d }]
  }))
  const badgeCatalog = badges(empty())
  const goals = achievementGuide.visitorAchievementGoals(empty())
  const expectedTitles = badgeCatalog.map(badge => badge.title)
  const click = async label => { wall.click(label); await vue.nextTick() }

  await click('待完成建议')
  const pending = renderPlateMap()
  assert.deepEqual([...pending.keys()], expectedTitles)
  assert.equal(new Set([...pending.values()].map(plate => plate.path)).size, 6)
  for (const goal of goals) {
    assert.ok(pending.has(goal.title))
    assert.match(pending.get(goal.title).plateClass, new RegExp(`plate-${goal.id}$`))
    assert.match(pending.get(goal.title).number, /^0[1-6]$/)
    assert.ok(pending.get(goal.title).caption.length > 0)
  }
  await click('游戏与拍照')
  assert.deepEqual([...renderPlateMap().keys()], goals.filter(goal => goal.category === 'activities').map(goal => goal.title))

  wall.state.value = all()
  await vue.nextTick()
  await click('已获得')
  const earned = renderPlateMap()
  assert.deepEqual([...earned.keys()], expectedTitles)
  assert.deepEqual([...earned.values()], [...pending.values()], 'earned and suggestion states retain identical fixed catalog art')
  await click('物件互动')
  assert.deepEqual([...renderPlateMap().keys()], badgeCatalog.filter(badge => badge.category === 'objects').map(badge => badge.title))
  assert.deepEqual(wall.state.value, all(), 'viewing/filtering artwork never changes canonical progress')
})

test('raised exhibit geometry rasterizes as six bounded distinct silhouettes and survives keyed view changes', async t => {
  const wall = mountWall()
  t.after(() => wall.app.unmount())
  const click = async label => { wall.click(label); await vue.nextTick() }
  const reliefs = () => new Map(wall.findAll('li').map(card => {
    const heading = wall.findAll('h3', card)[0]
    const plate = wall.findAll('div', card).find(node => String(node.props.class).split(' ').includes('badge-plate'))
    const relief = wall.findAll('svg', plate).find(node => node.props.class === 'plate-relief')
    assert.ok(relief)
    assert.equal(relief.props.viewBox, '0 0 144 112')
    assert.equal(relief.props.focusable, 'false')
    assert.equal(relief.props.stroke, 'currentColor')
    const paths = wall.findAll('path', relief)
    assert.deepEqual(paths.map(path => path.props.class), ['relief-mount', 'relief-tooling'])
    assert.equal(paths[0].props['fill-rule'], 'evenodd')
    assert.equal(paths[0].props.fill, 'currentColor')
    assert.equal(paths[1].props.fill, undefined, 'tool marks inherit the unfilled SVG, not the mount fill')
    assert.equal(wall.findAll('svg', wall.findAll('details', card)[0]).length, 0)
    assert.ok([relief, ...paths].every(node => !Object.keys(node.props).some(key => key.startsWith('on'))))
    return [wall.text(heading), paths.map(path => path.props.d)]
  }))
  await click('待完成建议')
  const pending = reliefs()
  const silhouettes = new Set()
  const engravings = new Set()
  for (const [title, paths] of pending) {
    for (const [index, path] of paths.entries()) {
      // Rasterize the actual rendered path data, not a string-length proxy. The
      // solid mount pass tests physical geometry independently of low-alpha styling.
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 112" width="288" height="224"><path d="${path}" fill="${index ? 'none' : 'white'}" fill-rule="evenodd" stroke="white" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"/></svg>`
      const { data, info } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
      let pixels = 0
      let minX = info.width, minY = info.height, maxX = -1, maxY = -1
      for (let y = 0; y < info.height; y++) {
        for (let x = 0; x < info.width; x++) {
          const offset = (y * info.width + x) * 4
          if (data[offset + 3] < 64) continue
          assert.equal(data[offset], data[offset + 1], `${title} remains monochrome`)
          assert.equal(data[offset + 1], data[offset + 2])
          pixels++
          minX = Math.min(minX, x); maxX = Math.max(maxX, x)
          minY = Math.min(minY, y); maxY = Math.max(maxY, y)
        }
      }
      assert.ok(pixels > (index ? 300 : 1800), `${title} has substantial ${index ? 'etched' : 'mount'} geometry`)
      assert.ok(minX > 0 && minY > 0 && maxX < info.width - 1 && maxY < info.height - 1, `${title} geometry is not clipped`)
      assert.ok(maxX - minX > 100 && maxY - minY > 100, `${title} is more than a tiny incidental mark`)
      const hash = createHash('sha256').update(data).digest('hex')
      const renderedDesigns = index ? engravings : silhouettes
      renderedDesigns.add(hash)
    }
  }
  assert.equal(silhouettes.size, 6)
  assert.equal(engravings.size, 6)
  await click('剩余条件少的优先')
  assert.deepEqual([...reliefs()].sort(), [...pending].sort())
  await click('物件互动')
  assert.equal(reliefs().size, 3)
  for (const [title, art] of reliefs()) assert.deepEqual(art, pending.get(title))
  wall.state.value = all()
  await vue.nextTick()
  await click('已获得')
  assert.deepEqual(reliefs(), pending, 'earned plates retain their fixed artwork; CSS and status alone change state treatment')
  assert.deepEqual(wall.state.value, all())
  wall.state.value = empty()
  await vue.nextTick()
  assert.equal(wall.findAll('svg').length, 0, 'reset does not leave obsolete mounts behind')
  await click('待完成建议')
  assert.deepEqual(reliefs(), pending)
  assert.deepEqual(forbiddenCalls, [])
})

test('wall medallions keep six fixed glyphs, decorative rings and honest earned or pending captions', async t => {
  const wall = mountWall()
  t.after(() => wall.app.unmount())
  const glyphs = new Map()
  for (const [view, state, caption] of [
    ['待完成建议', empty(), '待完成 · 自选建议'],
    ['已获得', all(), '已获得 · 本机记录'],
    ['待完成建议', empty(), '待完成 · 自选建议'],
  ]) {
    wall.state.value = state
    await vue.nextTick()
    wall.click(view)
    await vue.nextTick()
    for (const label of [view === '已获得' ? '全部已获得' : '全部建议', '物件互动', '游戏与拍照']) {
      wall.click(label)
      await vue.nextTick()
      const cards = wall.findAll('li')
      assert.equal(cards.length, label.startsWith('全部') ? 6 : 3)
      for (const card of cards) {
        assert.equal(card.props.class, view === '已获得' ? 'badge' : 'goal')
        const heading = wall.findAll('h3', card)[0]
        const emblem = wall.findAll('svg', card).find(node => node.props.class === 'badge-emblem')
        const status = wall.findAll('span', card).filter(node => node.props.class === 'badge-state')
        assert.equal(status.length, 1)
        assert.equal(wall.text(status[0]), caption)
        assert.equal(status[0].parent, heading.parent)
        assert.equal(emblem.parent, heading.parent)
        assert.equal(emblem.props.class, 'badge-emblem')
        assert.equal(emblem.props['aria-hidden'], 'true')
        assert.equal(emblem.props.focusable, 'false')
        assert.equal(emblem.props.fill, 'currentColor')
        assert.equal(emblem.props.onClick, undefined)
        const paths = wall.findAll('path', emblem)
        assert.equal(paths.length, 3)
        assert.equal(paths[0].props.class, 'badge-glyph')
        assert.equal(paths[0].props.transform, 'translate(17 15) scale(1.25)')
        assert.equal(paths[1].props.class, 'badge-frame')
        assert.ok(paths[1].props.d.length > 20)
        assert.equal(paths[1].props.fill, 'none')
        assert.equal(paths[1].props.stroke, 'currentColor')
        assert.equal(paths[2].props.class, 'badge-ribbon')
        assert.equal(paths[2].props.fill, 'none')
        assert.equal(paths[2].props.stroke, 'currentColor')
        const circles = wall.findAll('circle', emblem)
        assert.deepEqual(circles.map(node => node.props.class), ['badge-ring', 'badge-inset'])
        assert.deepEqual(circles.map(node => Number(node.props.r)), [27, 23])
        assert.ok(circles.every(node => node.props.cx === '32' && node.props.cy === '30' && node.props.stroke === 'currentColor' && node.props.fill === 'none'))
        if (glyphs.has(wall.text(heading))) assert.equal(paths[0].props.d, glyphs.get(wall.text(heading)))
        else glyphs.set(wall.text(heading), paths[0].props.d)
        assert.equal(wall.findAll('svg', wall.findAll('details', card)[0]).length, 0)
        assert.equal(wall.findAll('button', card).length, 0)
      }
      assert.equal(wall.state.value, state)
    }
  }
  assert.equal(new Set(glyphs.values()).size, 6)
  assert.deepEqual(forbiddenCalls, [])
})

test('six die-cut frames keep their identity through both views, sorting and category changes', async t => {
  const wall = mountWall()
  t.after(() => wall.app.unmount())
  const frames = new Map()
  for (const [view, state] of [['待完成建议', empty()], ['已获得', all()], ['待完成建议', empty()]]) {
    wall.state.value = state
    await vue.nextTick()
    wall.click(view)
    await vue.nextTick()
    for (const category of [view === '已获得' ? '全部已获得' : '全部建议', '物件互动', '游戏与拍照']) {
      wall.click(category)
      await vue.nextTick()
      for (const card of wall.findAll('li')) {
        const title = wall.text(wall.findAll('h3', card)[0])
        const frame = wall.findAll('path', card).find(node => node.props.class === 'badge-frame')
        assert.ok(frame)
        assert.equal(frame.props.fill, 'none')
        assert.equal(frame.props.stroke, 'currentColor')
        assert.equal(frame.parent.props['aria-hidden'], 'true')
        if (frames.has(title)) assert.equal(frame.props.d, frames.get(title))
        else frames.set(title, frame.props.d)
      }
      assert.equal(wall.state.value, state)
    }
  }
  assert.equal(new Set(frames.values()).size, 6)
  assert.deepEqual(forbiddenCalls, [])
})

test('scoped wall CSS compiles with responsive shelves, distinct medallions and no introduced motion or assets', () => {
  const style = descriptor.styles[0]
  assert.equal(style.scoped, true)
  const result = compileStyle({ source: style.content, filename: filename.pathname, id: 'achievement-wall-test', scoped: true })
  assert.deepEqual(result.errors, [])
  const rules = result.rawResult.root.nodes
  const declarations = selector => {
    const matching = rules.filter(node => node.type === 'rule' && node.selector.replaceAll('[data-v-achievement-wall-test]', '') === selector)
    assert.ok(matching.length, `Missing scoped style ${selector}`)
    return Object.fromEntries(matching.flatMap(rule => rule.nodes.filter(node => node.type === 'decl').map(node => [node.prop, node.value])))
  }
  const shelf = declarations('.badges, .goals')
  assert.equal(shelf.display, 'grid')
  assert.equal(shelf['grid-template-columns'], 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))')
  assert.equal(shelf['align-items'], 'start', 'opening one disclosure does not stretch neighboring medallions')
  assert.equal(declarations('.badge, .goal')['min-width'], '0')
  assert.equal(declarations('.badge, .goal')['border-radius'], '16px 16px 6px 6px')
  assert.equal(declarations('.badge')['background'], 'linear-gradient(160deg, #ffffff10, transparent 65%)')
  assert.equal(declarations('.achievement-wall .badges, .achievement-wall .goals').position, 'relative')
  assert.equal(declarations('.badge-plate').position, 'relative')
  assert.equal(declarations('.plate-engraving, .plate-relief').position, 'absolute')
  assert.equal(declarations('.badge-plate')['grid-area'], 'exhibit')
  assert.equal(declarations('.badge-plate')['min-height'], '148px')
  assert.equal(declarations('.badge-heading')['grid-template-areas'], "'exhibit' 'title' 'state'")
  assert.equal(declarations('.badge-heading')['grid-template-columns'], 'minmax(0, 1fr)')
  assert.equal(declarations('.badge-heading .badge-emblem')['grid-area'], 'exhibit')
  assert.equal(declarations('.badge-heading h3')['grid-area'], 'title')
  assert.equal(declarations('.badge-heading .badge-state')['grid-area'], 'state')
  assert.equal(declarations('.goal .relief-mount')['stroke-dasharray'], '3 2')
  assert.equal(declarations('.goal .relief-mount')['fill-opacity'], '0')
  const forcedColors = rules.find(node => node.type === 'atrule' && node.params === '(forced-colors: active)')
  assert.ok(forcedColors)
  assert.ok(forcedColors.nodes.some(node => node.selector?.includes('.badge-plate') && node.nodes.some(decl => decl.prop === 'color' && decl.value === 'CanvasText')))
  assert.ok(forcedColors.nodes.some(node => node.selector?.replaceAll('[data-v-achievement-wall-test]', '') === '.relief-mount, .badge .badge-ring' && node.nodes.some(decl => decl.prop === 'fill' && decl.value === 'none')))
  assert.equal(declarations('.goal')['border-style'], 'dashed')
  assert.equal(declarations('.goal .badge-ring')['stroke-dasharray'], '3 4')
  assert.equal(declarations('.badge .badge-ring').fill, '#ffffff0d')
  assert.equal(declarations('.badge-heading')['justify-items'], 'center')
  const emblem = declarations('.badge-heading .badge-emblem')
  assert.equal(emblem.width, '72px')
  assert.equal(emblem.height, '84px')
  assert.equal(emblem['max-width'], '100%')
  assert.equal(emblem.color, '#fff')
  assert.equal(declarations('.conditions summary')['min-height'], '44px')
  assert.equal(declarations('.conditions summary:focus-visible').outline, '2px solid #fff')
  assert.ok(rules.some(node => node.type === 'atrule' && node.name === 'media' && node.params === '(max-width: 380px)'))
  assert.doesNotMatch(style.content, /animation\s*:|transition\s*:|@keyframes|url\(/, 'static medallions need no reduced-motion animation override or asset request')
  assert.doesNotMatch(source, /<img|<canvas|<progress|<meter|<animate|<image|<use\s|linearGradient|radialGradient/)
})

test('goal order follows filters and next suggestion without changing earned order or writing progress', async t => {
  const state = Object.freeze({ ...empty(), interactions: Object.freeze(['cat', 'tea']), memoryWon: true })
  const wall = mountWall(state, false)
  t.after(() => wall.app.unmount())
  const titles = () => wall.findAll('h3').map(node => wall.text(node))
  const click = async label => { wall.click(label); await vue.nextTick() }
  const catalog = ['小窝探访者', '留住一帧', '小窝六景', '一趟满载而归']
  const closest = ['留住一帧', '一趟满载而归', '小窝探访者', '小窝六景']
  await click('待完成建议')
  assert.equal(categoryButton(wall, '图鉴顺序').props['aria-pressed'], true)
  assert.deepEqual(titles(), catalog)
  const explorer = wall.findAll('details')[0]
  await click('剩余条件少的优先')
  assert.deepEqual(titles(), closest)
  assert.equal(wall.findAll('details')[2], explorer, 'sorting keeps the original disclosure with its badge')
  assert.equal(categoryButton(wall, '剩余条件少的优先').props['aria-pressed'], true)
  assert.equal(categoryButton(wall, '图鉴顺序').props['aria-pressed'], false)
  await click('游戏与拍照')
  assert.deepEqual(titles(), closest.slice(0, 2))
  await click('已获得')
  assert.deepEqual(titles(), ['初次摸摸', '记忆搭档'])
  assert.match(wall.text(), /下一步建议：留住一帧/)
  await click('待完成建议')
  assert.deepEqual(titles(), closest)
  await click('图鉴顺序')
  assert.deepEqual(titles(), catalog)
  assert.equal(wall.state.value, state)
  await click('剩余条件少的优先')
  wall.state.value = { ...state, interactions: ['cat', 'tea', 'art', 'unknown', 'tea'] }
  await vue.nextTick()
  assert.deepEqual(titles(), ['小窝探访者', '留住一帧', '一趟满载而归', '小窝六景'])
  wall.state.value = empty()
  await vue.nextTick()
  await click('待完成建议')
  assert.equal(categoryButton(wall, '图鉴顺序').props['aria-pressed'], true)
  assert.deepEqual(forbiddenCalls, [])
})

test('pending-goal disclosures show read-only completion for each relevant v1 condition', async () => {
  const state = [interact('cat'), interact('tea'), { type: 'game-won', game: 'memory' }].reduce(apply, empty())
  const before = structuredClone(state)
  const wall = mountWall(state)
  try {
    wall.click('待完成建议')
    await vue.nextTick()
    assert.equal(wall.findAll('details').length, 4)
    assert.equal(wall.findAll('summary').length, 4)
    assert.match(wall.text(), /以下六种物件任选四种，不必全部完成/)
    for (const label of ['与麦麦实际互动', '与茶杯实际互动', '与窗帘实际互动', '与壁炉实际互动', '与挂画实际互动', '与毛线球实际互动']) {
      assert.match(wall.text(), new RegExp(label))
    }
    assert.match(wall.text(), /完整赢得一局记忆配对/)
    assert.match(wall.text(), /成功生成一张非空场景照片/)
    assert.equal(wall.text().match(/已有完成记录/g)?.length, 6)
    assert.equal(wall.text().match(/尚无完成记录/g)?.length, 10)
    assert.doesNotMatch(wall.text(), /完成进度|获得奖励|解锁奖励/)
    assert.deepEqual(state, before)
  } finally {
    wall.app.unmount()
  }
})

test('wall derives earned monochrome cards only from existing achievement badges', async () => {
  const wall = mountWall()
  try {
    wall.state.value = all()
    await vue.nextTick()
    assert.equal(wall.findAll('li').length, badges(all()).filter(badge => badge.unlocked).length)
    assert.equal(wall.findAll('li').length, 6)
    assert.equal(wall.findAll('svg').filter(svg => svg.props.class === 'badge-emblem').length, 6)
    assert.match(wall.text(), /当前显示 6 枚已获得徽章/)
    assert.ok(wall.findAll('svg').filter(svg => svg.props.class === 'badge-emblem').every(svg => svg.props['aria-hidden'] === 'true' && svg.props.focusable === 'false' && svg.props.fill === 'currentColor'))
    assert.doesNotMatch(wall.text(), /未获得/)
    assert.match(wall.text(), /初次摸摸/)
    assert.match(wall.text(), /一趟满载而归/)
  } finally {
    wall.app.unmount()
  }
})

test('category filters stay within earned badges and expose one pressed native button', async () => {
  const wall = mountWall(all())
  try {
    assert.equal(wall.findAll('div').find(node => node.props.role === 'group' && node.props['aria-label'] === '选择徽章列表').children.filter(button => button.props['aria-pressed'] === true).length, 1)
    assert.equal(wall.findAll('div').find(node => node.props.role === 'group' && node.props['aria-label'] === '筛选已获得的徽章').children.filter(button => button.props['aria-pressed'] === true).length, 1)
    assert.equal(wall.findAll('li').length, 6)
    wall.click('物件互动')
    await vue.nextTick()
    assert.equal(wall.findAll('li').length, 3)
    assert.ok(wall.findAll('li').every(node => /初次摸摸|小窝探访者|小窝六景/.test(wall.text(node))))
    assert.equal(wall.findAll('div').find(node => node.props.role === 'group' && node.props['aria-label'] === '筛选已获得的徽章').children.filter(button => button.props['aria-pressed'] === true).length, 1)
    wall.click('游戏与拍照')
    await vue.nextTick()
    assert.equal(wall.findAll('li').length, 3)
    assert.ok(wall.findAll('li').every(node => /记忆搭档|留住一帧|一趟满载而归/.test(wall.text(node))))
    wall.click('全部已获得')
    await vue.nextTick()
    assert.equal(wall.findAll('li').length, 6)
  } finally {
    wall.app.unmount()
  }
})

test('earned badges disclose the shared read-only completion snapshots', async () => {
  const state = [interact('cat'), interact('tea'), interact('curtain'), interact('fire'), { type: 'game-won', game: 'memory' }].reduce(apply, empty())
  const before = structuredClone(state)
  const wall = mountWall(state)
  try {
    assert.equal(wall.findAll('li').length, 3)
    assert.equal(wall.findAll('details').length, 3)
    assert.equal(wall.findAll('summary').length, 3)
    assert.match(wall.text(), /本机记录不表示完成时间、访客身份或当前探访证明/)
    assert.match(wall.text(), /以下六种物件任选四种，不必全部完成/)
    assert.match(wall.text(), /以下仅展示已有本机记录/)
    assert.equal(wall.text().match(/已有本机记录/g)?.length, 9)
    assert.equal(wall.text().match(/尚无本机记录/g)?.length, 2)
    assert.deepEqual(state, before)
    wall.click('游戏与拍照')
    await vue.nextTick()
    assert.equal(wall.findAll('li').length, 1)
    assert.equal(wall.findAll('details').length, 1)
    assert.match(wall.text(), /记忆搭档：查看本机记录条件/)
  } finally {
    wall.app.unmount()
  }
})

test('earned filter selection invalidates when existing state removes its category', async () => {
  const wall = mountWall(all())
  try {
    wall.click('游戏与拍照')
    await vue.nextTick()
    assert.equal(wall.findAll('li').length, 3)
    wall.state.value = [interact('cat')].reduce(apply, empty())
    await vue.nextTick()
    assert.equal(wall.findAll('li').length, 1)
    assert.match(wall.text(), /初次摸摸/)
    const filterGroup = wall.findAll('div').find(node => node.props.role === 'group' && node.props['aria-label'] === '筛选已获得的徽章')
    assert.equal(filterGroup.children.filter(button => button.type === 'button' && button.props['aria-pressed'] === true).length, 1)
    const allButton = filterGroup.children.find(button => button.type === 'button' && button.props['aria-label']?.startsWith('全部已获得'))
    assert.equal(allButton?.props['aria-pressed'], true)
    assert.deepEqual(wall.findAll('li').flatMap(card => wall.findAll('h3', card).map(node => wall.text(node))), ['初次摸摸'])
  } finally {
    wall.app.unmount()
  }
})

test('storage-unavailable state remains read-only and filters reset when a wall is unmounted', async () => {
  const wall = mountWall(all(), false)
  try {
    assert.match(wall.text(), /浏览器存储不可用/)
    wall.click('物件互动')
    await vue.nextTick()
    assert.equal(wall.findAll('li').length, 3)
  } finally {
    wall.app.unmount()
  }
  const remounted = mountWall(all(), false)
  try {
    assert.equal(remounted.findAll('li').length, 6)
    assert.match(remounted.text(), /本图鉴不会上传或更改进度/)
  } finally {
    remounted.app.unmount()
  }
})

test('section preserves native details, IME, Tab and Escape keyboard behavior', () => {
  const wall = mountWall(all())
  try {
    const section = wall.findAll('section')[0]
    assert.ok(wall.findAll('details').every(node => node.type === 'details'))
    assert.ok(wall.findAll('summary').every(node => node.type === 'summary'))
    for (const handler of ['onKeydown', 'onKeyup']) {
      let stopped = false
      let prevented = false
      section.props[handler]({ key: ' ', stopPropagation() { stopped = true }, preventDefault() { prevented = true } })
      assert.equal(stopped, true)
      assert.equal(prevented, false)

      for (const event of [
        { key: 'Tab' },
        { key: 'Escape' },
        { key: 'Process', isComposing: true, keyCode: 229 },
      ]) {
        stopped = false
        prevented = false
        section.props[handler]({ ...event, stopPropagation() { stopped = true }, preventDefault() { prevented = true } })
        assert.equal(stopped, event.key === 'Tab' || event.key === 'Escape' ? false : true)
        assert.equal(prevented, false)
      }
    }
  } finally {
    wall.app.unmount()
  }
})

test('earned and pending cards retain visible shared counts in native summary triggers through filters and reset', async () => {
  const state = [interact('cat'), interact('tea'), interact('curtain'), interact('fire'), { type: 'game-won', game: 'memory' }].reduce(apply, empty())
  const before = structuredClone(state)
  const wall = mountWall(state, false)
  function assertSummaries(earned, category = 'all') {
    const snapshots = achievementGuide.visitorAchievementSnapshots(wall.state.value)
      .filter(snapshot => snapshot.unlocked === earned && (category === 'all' || snapshot.category === category))
    const cards = wall.findAll('li')
    assert.equal(cards.length, snapshots.length)
    for (const snapshot of snapshots) {
      const card = cards.find(node => wall.text(node).includes(snapshot.title))
      assert.ok(card)
      const summary = wall.findAll('span', card).find(node => node.props.class === 'condition-summary')
      assert.equal(wall.text(summary), `${snapshot.conditionSummary} ${earned ? '徽章已获得' : snapshot.remainingSummary}`)
      // Phrasing content in the native trigger stays visible while details is closed.
      assert.equal(summary.parent.type, 'summary')
      assert.equal(summary.parent.parent.type, 'details')
      assert.equal(wall.findAll('p', card).filter(node => node.props.class === 'condition-summary').length, 0)
      const details = wall.findAll('details', card)
      assert.equal(details.length, 1)
      assert.equal(details[0].props.open, undefined)
      assert.equal(wall.findAll('summary', details[0]).length, 1)
    }
  }
  try {
    assertSummaries(true)
    assert.match(wall.text(), /六种物件任选四种：已记录 4 种，门槛 4 种；还需 0 种/)
    wall.click('物件互动')
    await vue.nextTick()
    assertSummaries(true, 'objects')
    wall.click('待完成建议')
    await vue.nextTick()
    assertSummaries(false)
    assert.match(wall.text(), /条件共 6 项，已记录 4 项；还需 2 项/)
    assert.match(wall.text(), /条件共 3 项，已记录 2 项；还需 1 项/)
    wall.click('游戏与拍照')
    await vue.nextTick()
    assertSummaries(false, 'activities')
    assert.deepEqual(state, before)
    assert.doesNotMatch(wall.text(), /%|百分比|领取|奖励已|今天完成|本次已完成/)
    wall.state.value = empty()
    await vue.nextTick()
    assert.equal(wall.findAll('li').length, 0)
    wall.click('待完成建议')
    await vue.nextTick()
    assertSummaries(false)
    assert.match(wall.text(), /六种物件任选四种：已记录 0 种，门槛 4 种；还需 4 种/)
  } finally {
    wall.app.unmount()
  }
})

test('rendered badge status and summaries use the same safe snapshot for invalid inputs', async () => {
  const wall = mountWall(all())
  try {
    for (const invalid of [
      { ...all(), version: 2 },
      { ...all(), interactions: null },
      null,
      { version: 1, interactions: ['cat', 'cat', 'unknown'], memoryWon: 1, photoCaptured: 'true' },
    ]) {
      wall.state.value = invalid
      await vue.nextTick()
      wall.click('已获得')
      await vue.nextTick()
      const snapshots = achievementGuide.visitorAchievementSnapshots(invalid)
      assert.equal(wall.findAll('li').length, snapshots.filter(snapshot => snapshot.unlocked).length)
      wall.click('待完成建议')
      await vue.nextTick()
      const summaries = wall.findAll('span').filter(node => node.props.class === 'condition-summary').map(node => wall.text(node))
      assert.deepEqual(summaries, snapshots.filter(snapshot => !snapshot.unlocked).map(snapshot => `${snapshot.conditionSummary} ${snapshot.remainingSummary}`))
      for (const snapshot of snapshots.filter(snapshot => !snapshot.unlocked)) {
        const details = wall.findAll('details').find(node => wall.text(node).startsWith(`${snapshot.title}：`))
        assert.ok(wall.text(wall.findAll('summary', details)[0]).includes(snapshot.remainingSummary))
        const remainingList = wall.findAll('dl', details).find(node => node.props['aria-label'] === '尚需条件')
        assert.deepEqual(wall.findAll('dt', remainingList).map(node => wall.text(node)), snapshot.remainingConditions.map(condition => condition.label))
      }
    }
  } finally {
    wall.app.unmount()
  }
})

test('remaining conditions react within existing disclosures without requiring all six explorer objects', async () => {
  const state = vue.reactive({ ...empty(), interactions: [...OBJECTS.slice(0, 3)] })
  const wall = mountWall(state, false)
  function assertRemaining(earned) {
    const snapshots = achievementGuide.visitorAchievementSnapshots(wall.state.value).filter(snapshot => snapshot.unlocked === earned)
    for (const snapshot of snapshots) {
      const details = wall.findAll('details').find(node => wall.text(node).startsWith(`${snapshot.title}：`))
      assert.ok(details)
      assert.equal(details.props.open, undefined)
      assert.equal(details.props.onToggle, undefined)
      assert.ok(wall.text(wall.findAll('summary', details)[0]).includes(earned ? '徽章已获得' : snapshot.remainingSummary))
      const lists = wall.findAll('dl', details).filter(node => node.props['aria-label'] === '尚需条件')
      assert.equal(lists.length, snapshot.remainingConditions.length ? 1 : 0)
      if (lists.length) {
        assert.deepEqual(wall.findAll('dt', lists[0]).map(node => wall.text(node)), snapshot.remainingConditions.map(condition => condition.label))
        assert.ok(wall.findAll('dd', lists[0]).every(node => wall.text(node) === (snapshot.id === 'room-explorer' ? '可选物件' : '必需条件')))
      }
      assert.equal(wall.findAll('button', details).length, 0)
      assert.equal(wall.findAll('input', details).length, 0)
    }
  }
  try {
    wall.click('待完成建议')
    await vue.nextTick()
    assertRemaining(false)
    const explorerGoal = wall.findAll('details').find(node => wall.text(node).startsWith('小窝探访者：'))
    assert.match(wall.text(explorerGoal), /还需任选 1 种.*六种物件任选四种，不必全部完成/)
    assert.equal(wall.findAll('dl', explorerGoal).find(node => node.props['aria-label'] === '尚需条件').children.filter(node => node.type === 'div').length, 3)
    for (const count of [4, 5, 6]) {
      state.interactions.push(OBJECTS[count - 1])
      await vue.nextTick()
      const before = JSON.stringify(state)
      wall.click('已获得')
      await vue.nextTick()
      assertRemaining(true)
      const explorer = wall.findAll('details').find(node => wall.text(node).startsWith('小窝探访者：'))
      assert.match(wall.text(wall.findAll('summary', explorer)[0]), /徽章已获得/)
      assert.doesNotMatch(wall.text(wall.findAll('summary', explorer)[0]), /没有尚需完成的必需条件/)
      if (count < 6) assert.match(wall.text(explorer), /尚无本机记录 · 探访门槛已满足，此项可选/)
      assert.equal(wall.findAll('dd', explorer).filter(node => wall.text(node) === '尚无本机记录 · 探访门槛已满足，此项可选').length, 6 - count)
      assert.equal(wall.findAll('dl', explorer).filter(node => node.props['aria-label'] === '尚需条件').length, 0)
      wall.click('待完成建议')
      await vue.nextTick()
      assertRemaining(false)
      assert.equal(JSON.stringify(state), before)
    }
    state.memoryWon = true
    await vue.nextTick()
    assertRemaining(false)
    state.photoCaptured = true
    await vue.nextTick()
    assertRemaining(false)
    wall.click('已获得')
    await vue.nextTick()
    assertRemaining(true)
    assert.equal(wall.findAll('details').length, 6)
    assert.equal(wall.findAll('dl').filter(node => node.props['aria-label'] === '尚需条件').length, 0)
    assert.equal(wall.findAll('span').filter(node => node.props.class === 'condition-summary' && wall.text(node).includes('徽章已获得')).length, 6)
    assert.equal(wall.findAll('section')[0].props.onToggle, undefined)
    assert.deepEqual(Object.keys(CompiledWall.emits ?? {}), [])
  } finally {
    wall.app.unmount()
  }
})

test('next suggestion and empty messages follow both filters without treating category completion as global completion', async () => {
  const cases = [
    empty(),
    { ...empty(), memoryWon: true },
    { ...empty(), interactions: [...OBJECTS] },
    { ...empty(), interactions: ['cat'], memoryWon: true, photoCaptured: true },
    ...[3, 4, 5].map(count => ({ ...empty(), interactions: OBJECTS.slice(0, count) })),
    all(),
    { version: 1, interactions: ['cat', 'cat', 'tea', 'unknown'], memoryWon: 1, photoCaptured: 'true' },
    null,
    { ...all(), version: 2 },
    { ...all(), interactions: null },
  ]
  const status = (wall, className) => wall.findAll('p').filter(node => node.props.class === className)
  for (const state of cases) {
    const before = JSON.stringify(state)
    if (state) {
      if (Array.isArray(state.interactions)) Object.freeze(state.interactions)
      Object.freeze(state)
    }
    const wall = mountWall(state, false)
    try {
      const snapshots = achievementGuide.visitorAchievementSnapshots(state)
      const allGoals = achievementGuide.visitorAchievementGoals(state)
      for (const view of ['earned', 'goals']) {
        wall.click(view === 'earned' ? '已获得' : '待完成建议')
        await vue.nextTick()
        for (const [category, label] of [['all', view === 'earned' ? '全部已获得' : '全部建议'], ['objects', '物件互动'], ['activities', '游戏与拍照']]) {
          wall.click(label)
          await vue.nextTick()
          const matches = item => category === 'all' || item.category === category
          const goals = achievementGuide.visitorAchievementGoals(state, category)
          const cards = snapshots.filter(snapshot => snapshot.unlocked === (view === 'earned') && matches(snapshot))
          assert.deepEqual(wall.findAll('h3').map(node => wall.text(node)), cards.map(card => card.title))
          const next = status(wall, 'next-goal')
          assert.equal(next.length, view === 'earned' ? 1 : 0)
          if (view === 'earned' && goals.length) {
            assert.equal(wall.text(next[0]), `下一步建议：${goals[0].title}。${goals[0].guidance}`)
          }
          const messages = [...next, ...status(wall, 'empty')].map(node => wall.text(node)).join('')
          if (!goals.length) {
            assert.match(messages, allGoals.length ? /当前分类没有待完成建议；该分类徽章已全部获得，其他分类仍有待完成建议/ : /本机徽章已全部获得/)
            if (allGoals.length) assert.doesNotMatch(messages, /本机徽章已全部获得/)
          }
          if (view === 'earned' && !cards.length) {
            assert.match(wall.text(status(wall, 'empty')[0]), category === 'all' ? /还没有获得徽章/ : /当前分类还没有获得徽章/)
          }
          assert.equal(status(wall, 'empty').length, cards.length ? 0 : 1)
          const groups = wall.findAll('div').filter(node => node.props.role === 'group')
          assert.ok(groups.every(group => wall.findAll('button', group).filter(button => button.props['aria-pressed'] === true).length === 1))
          // Native disclosure is informational: no callback, action buttons, or inputs.
          assert.ok(wall.findAll('details').every(node => node.props.onToggle === undefined))
          assert.equal(wall.findAll('input').length, 0)
        }
      }
      assert.equal(JSON.stringify(state), before)
      assert.deepEqual(forbiddenCalls, [])
      assert.deepEqual(Object.keys(CompiledWall.emits ?? {}), [])
    } finally {
      wall.app.unmount()
    }
  }
})

test('empty category transitions remain selectable and view switches retain the existing reset to all', async () => {
  const wall = mountWall({ ...empty(), interactions: [...OBJECTS] })
  const statusText = () => wall.findAll('p').filter(node => ['next-goal', 'empty'].includes(node.props.class)).map(node => wall.text(node)).join('')
  try {
    wall.click('物件互动')
    await vue.nextTick()
    assert.match(statusText(), /当前分类没有待完成建议/)
    assert.doesNotMatch(statusText(), /下一步建议|本机徽章已全部获得/)
    wall.click('游戏与拍照')
    await vue.nextTick()
    assert.equal(wall.findAll('li').length, 0)
    assert.match(statusText(), /下一步建议：记忆搭档/)
    assert.match(statusText(), /当前分类还没有获得徽章/)
    wall.click('待完成建议')
    await vue.nextTick()
    assert.equal(categoryButton(wall, '全部建议').props['aria-pressed'], true)
    wall.click('物件互动')
    await vue.nextTick()
    assert.match(statusText(), /当前分类没有待完成建议/)
    assert.equal(wall.findAll('li').length, 0)
    wall.click('游戏与拍照')
    await vue.nextTick()
    assert.deepEqual(wall.findAll('h3').map(node => wall.text(node)), ['记忆搭档', '留住一帧', '一趟满载而归'])
    wall.click('已获得')
    await vue.nextTick()
    assert.equal(categoryButton(wall, '全部已获得').props['aria-pressed'], true)
    assert.equal(wall.findAll('li').length, 3)
  } finally {
    wall.app.unmount()
  }
})

test('next suggestions react to canonical in-place progress, preserve filters for equivalent signals and reset on real changes', async () => {
  const state = vue.reactive({ ...empty(), interactions: ['cat', 'tea', 'curtain'] })
  const wall = mountWall(state)
  const nextText = () => wall.text(wall.findAll('p').find(node => node.props.class === 'next-goal'))
  const pressed = label => categoryButton(wall, label).props['aria-pressed']
  try {
    wall.click('游戏与拍照')
    await vue.nextTick()
    assert.match(nextText(), /^下一步建议：记忆搭档/)
    state.interactions.push('cat', 'unknown')
    await vue.nextTick()
    assert.equal(pressed('游戏与拍照'), true)
    assert.match(nextText(), /^下一步建议：记忆搭档/)
    state.memoryWon = true
    await vue.nextTick()
    assert.equal(pressed('全部已获得'), true)
    assert.match(nextText(), /^下一步建议：小窝探访者/)
    wall.click('物件互动')
    await vue.nextTick()
    assert.match(nextText(), /再与 1 种/)
    state.interactions.push('fire')
    await vue.nextTick()
    assert.equal(pressed('全部已获得'), true)
    assert.match(nextText(), /^下一步建议：留住一帧/)
    wall.click('物件互动')
    await vue.nextTick()
    assert.match(nextText(), /^下一步建议：小窝六景/)
    assert.doesNotMatch(nextText(), /小窝探访者/)
    wall.available.value = false
    await vue.nextTick()
    assert.equal(pressed('物件互动'), true)
    assert.match(nextText(), /^下一步建议：小窝六景/)
    wall.click('待完成建议')
    await vue.nextTick()
    state.photoCaptured = true
    await vue.nextTick()
    assert.equal(pressed('待完成建议'), true)
    assert.equal(pressed('全部建议'), true)
    assert.deepEqual(wall.findAll('h3').map(node => wall.text(node)), ['小窝六景'])
    wall.state.value = empty()
    await vue.nextTick()
    assert.equal(pressed('已获得'), true)
    assert.equal(pressed('全部已获得'), true)
    assert.equal(wall.findAll('li').length, 0)
    assert.match(nextText(), /^下一步建议：初次摸摸/)
    assert.deepEqual(forbiddenCalls, [])
  } finally {
    wall.app.unmount()
  }
})

test('filtered progress summary remains visible in both views, including empty and category-complete states', async () => {
  const cases = [empty(), all(), { ...empty(), interactions: [...OBJECTS] },
    { ...empty(), interactions: ['cat'], memoryWon: true, photoCaptured: true },
    ...[3, 4, 5].map(count => ({ ...empty(), interactions: OBJECTS.slice(0, count) })),
    null, { ...all(), version: 2 },
    { version: 1, interactions: ['cat', 'cat', 'unknown'], memoryWon: 1, photoCaptured: 'true' }]
  for (const state of cases) {
    const before = JSON.stringify(state)
    if (state) {
      if (Array.isArray(state.interactions)) Object.freeze(state.interactions)
      Object.freeze(state)
    }
    const wall = mountWall(state, false)
    try {
      for (const view of ['已获得', '待完成建议']) {
        wall.click(view)
        await vue.nextTick()
        for (const [category, label] of [['all', view === '已获得' ? '全部已获得' : '全部建议'], ['objects', '物件互动'], ['activities', '游戏与拍照']]) {
          wall.click(label)
          await vue.nextTick()
          const summary = achievementGuide.visitorAchievementCategorySummary(achievementGuide.visitorAchievementSnapshots(state), category)
          const paragraphs = wall.findAll('p').filter(node => node.props['aria-label'] === '当前分类徽章摘要')
          assert.equal(paragraphs.length, 1)
          assert.equal(paragraphs[0].props['aria-live'], 'polite')
          assert.equal(wall.text(paragraphs[0]).trim(), `${category === 'all' ? '全部分类' : label}：共 ${summary.total} 枚，已获得 ${summary.earned} 枚，待完成 ${summary.pending} 枚。${summary.completionSummary}`)
          assert.equal(paragraphs[0].parent.type, 'section')
          const count = wall.findAll('p').filter(node => Object.hasOwn(node.props, 'data-achievement-visible-count'))
          assert.equal(count.length, 1)
          assert.equal(count[0].props['aria-live'], 'polite')
          assert.equal(count[0].props['aria-atomic'], 'true')
          assert.ok(count[0].props.id)
          const lists = wall.findAll('ul')
          const size = view === '已获得' ? summary.earned : summary.pending
          assert.equal(lists.length, size ? 1 : 0)
          if (size) assert.equal(lists[0].props['aria-describedby'], count[0].props.id)
          else {
            const emptyStatus = wall.findAll('p').find(node => node.props.class === 'empty')
            assert.equal(emptyStatus.props.role, 'status')
            assert.equal(emptyStatus.props['aria-describedby'], count[0].props.id, 'empty views retain the same current classification and zero count')
            assert.equal(wall.findAll('p').filter(node => node.props.id === emptyStatus.props['aria-describedby']).length, 1)
          }
          const categoryName = category === 'all' ? '全部分类' : label
          const visible = view === '已获得' ? `${summary.earned} 枚已获得徽章` : `${summary.pending} 条待完成建议`
          assert.equal(wall.text(count[0]), `${categoryName} · 当前显示 ${visible}`)
          assert.equal(wall.findAll('li').length, size)
          assert.equal(count[0].props.onClick, undefined)
          const exploration = wall.findAll('p').filter(node => node.props['aria-label'] === '探索条件说明')
          assert.equal(exploration.length, summary.explorationSummary ? 1 : 0)
          if (exploration.length) assert.equal(wall.text(exploration[0]), summary.explorationSummary)
          assert.match(wall.text(), /本机记录不表示完成时间、访客身份或当前探访证明/)
          assert.equal(wall.findAll('input').length, 0)
          assert.ok(wall.findAll('details').every(node => node.props.onToggle === undefined))
        }
      }
      assert.equal(JSON.stringify(state), before)
      assert.deepEqual(forbiddenCalls, [])
    } finally {
      wall.app.unmount()
    }
  }
})

test('summary reacts to in-place and replaced progress while retaining existing filter reset semantics', async () => {
  const state = vue.reactive({ ...empty(), interactions: ['cat', 'tea', 'curtain'] })
  const wall = mountWall(state)
  const summaryText = () => wall.text(wall.findAll('p').find(node => node.props['aria-label'] === '当前分类徽章摘要'))
  const exploreText = () => wall.text(wall.findAll('p').find(node => node.props['aria-label'] === '探索条件说明'))
  const pressed = label => categoryButton(wall, label).props['aria-pressed']
  try {
    wall.click('物件互动')
    await vue.nextTick()
    assert.match(summaryText(), /物件互动：共 3 枚，已获得 1 枚，待完成 2 枚/)
    assert.match(exploreText(), /还需任选 1 种/)
    state.interactions.push('cat', 'unknown')
    await vue.nextTick()
    assert.equal(pressed('物件互动'), true)
    assert.match(summaryText(), /已获得 1 枚，待完成 2 枚/)
    state.interactions.push('fire')
    await vue.nextTick()
    assert.equal(pressed('全部已获得'), true)
    assert.match(summaryText(), /全部分类：共 6 枚，已获得 2 枚，待完成 4 枚/)
    assert.match(exploreText(), /尚未记录的 2 种对“小窝探访者”均为可选，不必全部完成/)
    wall.click('待完成建议')
    await vue.nextTick()
    wall.click('游戏与拍照')
    await vue.nextTick()
    assert.match(summaryText(), /游戏与拍照：共 3 枚，已获得 0 枚，待完成 3 枚/)
    const visibleCount = () => wall.text(wall.findAll('p').find(node => Object.hasOwn(node.props, 'data-achievement-visible-count')))
    assert.equal(visibleCount(), '游戏与拍照 · 当前显示 3 条待完成建议')
    state.memoryWon = true
    state.photoCaptured = true
    await vue.nextTick()
    assert.equal(pressed('全部建议'), true)
    wall.click('游戏与拍照')
    await vue.nextTick()
    assert.match(summaryText(), /已获得 3 枚，待完成 0 枚。当前分类徽章已全部获得。分类完成不等于全部徽章完成/)
    assert.equal(wall.findAll('li').length, 0)
    assert.equal(visibleCount(), '游戏与拍照 · 当前显示 0 条待完成建议')
    wall.available.value = false
    await vue.nextTick()
    assert.equal(pressed('游戏与拍照'), true)
    wall.state.value = empty()
    await vue.nextTick()
    assert.equal(pressed('已获得'), true)
    assert.equal(pressed('全部已获得'), true)
    assert.match(summaryText(), /全部分类：共 6 枚，已获得 0 枚，待完成 6 枚/)
    assert.match(exploreText(), /还需任选 4 种/)
    assert.deepEqual(forbiddenCalls, [])
  } finally {
    wall.app.unmount()
  }
})

test('summary browsing has no action surface, emits or state mutation', async () => {
  const state = all()
  const before = structuredClone(state)
  const wall = mountWall(state)
  try {
    for (const label of ['物件互动', '游戏与拍照', '待完成建议', '物件互动', '游戏与拍照', '全部建议']) {
      wall.click(label)
      await vue.nextTick()
      const nodes = wall.findAll('p').filter(node => ['当前分类徽章摘要', '探索条件说明'].includes(node.props['aria-label']))
      assert.ok(nodes.length)
      for (const node of nodes) {
        assert.ok(Object.keys(node.props).every(key => !key.startsWith('on')))
        assert.equal(wall.findAll('button', node).length, 0)
        assert.equal(wall.findAll('input', node).length, 0)
      }
    }
    assert.deepEqual(state, before)
    assert.deepEqual(forbiddenCalls, [])
    assert.deepEqual(Object.keys(CompiledWall.emits ?? {}), [])
  } finally {
    wall.app.unmount()
  }
})

test('earned explorer labels each unrecorded object as optional without completing the separate six-object badge', async () => {
  const wall = mountWall()
  try {
    for (const count of [4, 5, 6, 4]) {
      const state = OBJECTS.slice(0, count).map(interact).reduce(apply, empty())
      const before = structuredClone(state)
      wall.state.value = state
      await vue.nextTick()
      const explorer = wall.findAll('details').find(node => wall.text(node).startsWith('小窝探访者：'))
      assert.ok(explorer)
      assert.equal(explorer.props.open, undefined)
      assert.equal(explorer.props.onToggle, undefined)
      const unrecorded = wall.findAll('dd', explorer).filter(node => wall.text(node).includes('尚无本机记录'))
      assert.equal(unrecorded.length, 6 - count)
      assert.ok(unrecorded.every(node => wall.text(node) === '尚无本机记录 · 探访门槛已满足，此项可选'))
      assert.equal(wall.findAll('dd', explorer).filter(node => wall.text(node) === '已有本机记录').length, count)
      wall.click('待完成建议')
      await vue.nextTick()
      const collector = wall.findAll('li').find(node => wall.findAll('h3', node).some(title => wall.text(title) === '小窝六景'))
      assert.equal(Boolean(collector), count < 6)
      if (collector) assert.equal(wall.findAll('dd', collector).filter(node => wall.text(node) === '必需条件').length, 6 - count)
      assert.deepEqual(state, before)
      wall.click('已获得')
      await vue.nextTick()
    }
    wall.state.value = empty()
    await vue.nextTick()
    assert.doesNotMatch(wall.text(), /探访门槛已满足，此项可选/)
    assert.deepEqual(forbiddenCalls, [])
    assert.deepEqual(Object.keys(CompiledWall.emits ?? {}), [])
  } finally {
    wall.app.unmount()
  }
})

test('component has no persistence, network, identity, date or scene-writing surface', async () => {
  assert.doesNotMatch(source, /localStorage|sessionStorage|fetch\(|sendBeacon|defineEmits|emit\(|Date\(|setTimeout|setInterval|revision|identity|text input|v-html/)
  assert.match(source, /snapshots\.value\.filter\(snapshot => snapshot\.unlocked\)/)
  assert.match(source, /onBeforeUnmount\(\(\) => \{\s*selectedCategory\.value = 'all'/s)
  const html = await renderToString(vue.createSSRApp({ render: () => vue.h(CompiledWall, { state: all(), storageAvailable: true }) }))
  assert.match(html, /aria-label="已获得的本机探访徽章"/)
  assert.equal((html.match(/class="condition-summary"/g) ?? []).length, 6)
  assert.match(html, /六种物件任选四种：已记录 6 种，门槛 4 种；还需 0 种。/)
  assert.match(html, /条件共 3 项，已记录 3 项；还需 0 项。/)
  assert.match(html, /分类进度：物件互动已获得 3\/3 枚，游戏与拍照已获得 3\/3 枚/)
  assert.doesNotMatch(html, /data:image|private|secret|revision/)
})

test('view buttons show all-category destination counts even when the active category has no suggestions', async t => {
  const state = vue.reactive(empty())
  const wall = mountWall(state, false)
  t.after(() => wall.app.unmount())
  const verify = (earned, pending) => {
    for (const [label, count, unit] of [['已获得', earned, '枚'], ['待完成建议', pending, '条']]) {
      const button = categoryButton(wall, label)
      assert.equal(wall.text(button), `${label}，共 ${count} ${unit}（全部分类）`)
      assert.equal(button.props['aria-label'], wall.text(button))
    }
  }
  verify(0, 6)
  state.interactions.push('cat', 'tea', 'fire', 'curtain')
  await vue.nextTick()
  verify(2, 4)
  state.interactions.push('art', 'yarn')
  await vue.nextTick()
  wall.click('待完成建议')
  await vue.nextTick()
  wall.click('物件互动')
  await vue.nextTick()
  assert.equal(wall.findAll('li').length, 0)
  verify(3, 3)
  wall.click('已获得')
  await vue.nextTick()
  assert.equal(wall.findAll('li').length, 3)
  state.memoryWon = state.photoCaptured = true
  await vue.nextTick()
  verify(6, 0)
  wall.state.value = empty()
  await vue.nextTick()
  verify(0, 6)
})

test('category filter buttons preview canonical earned or pending counts and update accessibly with progress', async () => {
  const state = vue.reactive({ ...empty(), interactions: ['cat', 'tea'], memoryWon: true })
  const wall = mountWall(state)
  const verify = view => {
    const earned = view === '已获得'
    const filter = wall.findAll('div').find(node => node.props.role === 'group'
      && node.props['aria-label'] === (earned ? '筛选已获得的徽章' : '筛选待完成建议'))
    const entries = [['all', earned ? '全部已获得' : '全部建议'], ['objects', '物件互动'], ['activities', '游戏与拍照']]
    for (const [category, label] of entries) {
      const button = categoryButton(wall, label)
      const summary = achievementGuide.visitorAchievementCategorySummary(achievementGuide.visitorAchievementSnapshots(state), category)
      const count = earned
        ? `${summary.earned}/${summary.total}`
        : String(achievementGuide.visitorAchievementGoals(state, category).length)
      assert.ok(button)
      assert.ok(filter.children.includes(button))
      assert.equal(wall.text(button).replace(/\s+/g, ' ').trim(), `${label} ${count}`)
      assert.equal(button.props['aria-label'], earned
        ? `${label}，已获得 ${count} 枚`
        : `${label}，待完成 ${count} 条建议`)
      const visibleCount = wall.findAll('span', button).find(node => node.props.class === 'filter-count')
      assert.equal(wall.text(visibleCount), count)
      assert.equal(visibleCount.props['aria-hidden'], 'true')
    }
  }
  try {
    verify('已获得')
    wall.click('待完成建议')
    await vue.nextTick()
    verify('待完成建议')
    state.interactions.push('curtain', 'fire')
    await vue.nextTick()
    verify('待完成建议')
    state.interactions.push('art', 'yarn')
    state.photoCaptured = true
    await vue.nextTick()
    verify('待完成建议')
    assert.equal(categoryButton(wall, '全部建议').props['aria-label'], '全部建议，待完成 0 条建议')
    wall.click('已获得')
    await vue.nextTick()
    verify('已获得')
    assert.deepEqual(forbiddenCalls, [])
  } finally {
    wall.app.unmount()
  }
})

test('both filter groups describe the current read-only view across categories and empty states', async () => {
  const wall = mountWall()
  try {
    for (const state of [empty(), all(), empty()]) {
      wall.state.value = state
      await vue.nextTick()
      for (const view of ['已获得', '待完成建议']) {
        wall.click(view)
        await vue.nextTick()
        for (const category of [view === '已获得' ? '全部已获得' : '全部建议', '物件互动', '游戏与拍照']) {
          wall.click(category)
          await vue.nextTick()
          const groups = wall.findAll('div').filter(node => node.props.role === 'group')
          const canSort = view === '待完成建议' && wall.findAll('li').length > 1
          assert.equal(groups.length, canSort ? 3 : 2)
          assert.equal(groups.some(group => group.props['aria-label'] === '建议排序'), canSort)
          const boundary = wall.findAll('p').find(node => node.props['data-achievement-view-boundary'] !== undefined)
          assert.ok(boundary.props.id)
          assert.equal(wall.findAll('p').filter(node => node.props.id === boundary.props.id).length, 1)
          for (const group of groups) assert.equal(group.props['aria-describedby'], boundary.props.id)
          assert.equal(wall.text(boundary).trim(), view === '已获得'
            ? '已获得列表仅供查看，不代表本次探访完成。'
            : '待完成建议只根据已有本机记录生成，不是强制任务，也不会自动记账。')
          assert.equal(wall.state.value, state, 'filtering remains read-only')
        }
      }
    }
    assert.deepEqual(forbiddenCalls, [])
  } finally { wall.app.unmount() }
})

test('category overview stays derived from canonical badges and preserves six-of-four exploration semantics', async () => {
  const state = vue.reactive({ ...empty(), interactions: [...OBJECTS.slice(0, 4)], memoryWon: true })
  const wall = mountWall(state, false)
  const overviewText = () => wall.text(wall.findAll('p').find(node => node.props['aria-label'] === '徽章分类进度总览')).trim()
  const initialText = '分类进度：物件互动已获得 2/3 枚，游戏与拍照已获得 1/3 枚；分类完成不等于全部徽章完成。'
  try {
    assert.equal(overviewText(), initialText)
    assert.match(wall.text(wall.findAll('p').find(node => node.props['data-achievement-view-boundary'] !== undefined)), /已获得列表仅供查看，不代表本次探访完成/)
    wall.click('待完成建议')
    await vue.nextTick()
    assert.match(wall.text(wall.findAll('p').find(node => node.props['data-achievement-view-boundary'] !== undefined)), /待完成建议只根据已有本机记录生成，不是强制任务，也不会自动记账/)
    assert.match(wall.text(), /本机记录不表示完成时间、访客身份或当前探访证明/)
    await vue.nextTick()
    assert.match(wall.text(), /六种物件任选四种：已记录 4 种，门槛 4 种；还需 0 种/)
    assert.match(wall.text(), /“小窝六景”另按其全部条件判断/)
    wall.click('游戏与拍照')
    await vue.nextTick()
    assert.equal(overviewText(), initialText)
    assert.deepEqual(state, { ...empty(), interactions: OBJECTS.slice(0, 4), memoryWon: true })
    state.interactions.push(OBJECTS[4])
    await vue.nextTick()
    assert.equal(overviewText(), initialText)
    state.interactions.push(OBJECTS[5])
    await vue.nextTick()
    assert.equal(overviewText(), '分类进度：物件互动已获得 3/3 枚，游戏与拍照已获得 1/3 枚；分类完成不等于全部徽章完成。')
    state.photoCaptured = true
    await vue.nextTick()
    assert.equal(overviewText(), '分类进度：物件互动已获得 3/3 枚，游戏与拍照已获得 3/3 枚；分类完成不等于全部徽章完成。')
    assert.deepEqual(forbiddenCalls, [])
  } finally {
    wall.app.unmount()
  }
})
