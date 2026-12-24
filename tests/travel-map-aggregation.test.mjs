import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse } from '@vue/compiler-sfc'
import { aggregateTravelMap, inferRegion, resolveMapPoint } from '../src/lib/travel-map-aggregation.ts'

test('inferRegion maps known cities, provinces, and fallback regions', () => {
  assert.equal(inferRegion('上海'), '华东')
  assert.equal(inferRegion('成都'), '西南')
  assert.equal(inferRegion('北海道'), '华北'.replace('华北', '其他'))
  assert.equal(inferRegion('日本东京'), '海外')
  assert.equal(inferRegion('浙江省某古镇'), '华东')
  assert.equal(inferRegion(''), '其他')
})

test('resolveMapPoint returns stable coordinates within SVG viewport', () => {
  const sh = resolveMapPoint('上海', '华东')
  assert.deepEqual(sh, { x: 728, y: 315 })

  const unknownA = resolveMapPoint('未知海岛', '华南')
  const unknownB = resolveMapPoint('未知海岛', '华南')
  assert.deepEqual(unknownA, unknownB)
  assert.ok(unknownA.x >= 48 && unknownA.x <= 952)
  assert.ok(unknownA.y >= 48 && unknownA.y <= 525)
})

test('travel map top-destination button reads the canonical cluster count field', () => {
  const component = readFileSync(new URL('../src/components/travel/TravelMapAggregation.vue', import.meta.url), 'utf8')
  assert.match(component, /最常去：\{\{ filteredAggregation\.clusters\[0\]\.destination \}\} \(\{\{ filteredAggregation\.clusters\[0\]\.count \}\} 次\)/)
  assert.doesNotMatch(component, /filteredAggregation\.clusters\[0\]\.totalCount/)
})

test('aggregateTravelMap returns empty stats for empty inputs', () => {
  const result = aggregateTravelMap([], [])
  assert.equal(result.totalRecords, 0)
  assert.equal(result.totalDestinations, 0)
  assert.equal(result.totalRegions, 0)
  assert.equal(result.totalPhotos, 0)
  assert.deepEqual(result.clusters, [])
  assert.deepEqual(result.regions, [])
})

test('aggregateTravelMap groups trips and places by destination and region', () => {
  const trips = [
    {
      id: 1,
      title: '外滩散步',
      destination: '上海',
      start_date: '2026-03-01',
      end_date: '2026-03-03',
      status: 'completed',
      itinerary: [],
      checklist: [],
      author: 'tangwz',
      journal_id: null,
      version: 1,
      created_at: 1,
      updated_at: 1,
    },
    {
      id: 2,
      title: '吃火锅',
      destination: '成都',
      start_date: '2026-05-01',
      end_date: '2026-05-04',
      status: 'planning',
      itinerary: [],
      checklist: [],
      author: 'lixq',
      journal_id: null,
      version: 1,
      created_at: 2,
      updated_at: 2,
    },
  ]
  const places = [
    {
      id: 10,
      name: '武康路',
      city: '上海',
      visited_on: '2026-04-10',
      note: '咖啡',
      photo_count: 3,
      author: 'tangwz',
      version: 1,
      created_at: 3,
      updated_at: 3,
    },
    {
      id: 11,
      name: '西湖',
      city: '杭州',
      visited_on: '2026-02-14',
      note: '散步',
      photo_count: 2,
      author: 'lixq',
      version: 1,
      created_at: 4,
      updated_at: 4,
    },
  ]

  const result = aggregateTravelMap(trips, places)
  assert.equal(result.totalRecords, 4)
  assert.equal(result.totalDestinations, 3)
  assert.equal(result.totalRegions, 2)
  assert.equal(result.totalPhotos, 5)

  assert.equal(result.clusters[0].destination, '上海')
  assert.equal(result.clusters[0].count, 2)
  assert.equal(result.clusters[0].tripCount, 1)
  assert.equal(result.clusters[0].placeCount, 1)
  assert.equal(result.clusters[0].photoCount, 3)
  assert.equal(result.clusters[0].firstDate, '2026-03-01')
  assert.equal(result.clusters[0].lastDate, '2026-04-10')

  assert.equal(result.regions[0].region, '华东')
  assert.equal(result.regions[0].count, 3)
  assert.deepEqual(result.regions[0].destinations, ['上海', '杭州'])
})

test('keyboard-focusable SVG map markers and route stops show a visible focus state', () => {
  const aggregation = readFileSync(new URL('../src/components/travel/TravelMapAggregation.vue', import.meta.url), 'utf8')
  assert.match(aggregation, /class="tma-marker"[\s\S]*?tabindex="0"/)
  assert.match(aggregation, /\.tma-marker:focus-visible \.tma-dot[^{]*\{[^}]*stroke: #fff/)
  const animator = readFileSync(new URL('../src/components/travel/TravelRouteAnimator.vue', import.meta.url), 'utf8')
  assert.match(animator, /class="tra-stop"[\s\S]*?tabindex="0"/)
  assert.match(animator, /\.tra-stop:focus-visible \.tra-dot \{[^}]*stroke: #fff/)
})

for (const [component, markers] of [
  ['travel/TravelMapAggregation', ['tma-traj-step', 'tma-marker']],
  ['travel/TravelRouteAnimator', ['tra-stop']],
  ['yearbook/YearbookMapPanel', ['yb-spot-node']],
]) {
  test(`${component} exposes each map action to keyboard and assistive technology even when selected`, () => {
    const { template, styles } = parse(readFileSync(new URL(`../src/components/${component}.vue`, import.meta.url), 'utf8')).descriptor
    const attribute = (node, name) => node.props.find(prop => prop.name === name)?.value?.content
    const found = []
    function visit(node, svg) {
      if (node.tag === 'svg') svg = node
      if (node.tag === 'g' && markers.includes(attribute(node, 'class'))) {
        const marker = attribute(node, 'class')
        found.push(marker)
        assert.equal(attribute(node, 'role'), 'button', marker)
        assert.equal(attribute(node, 'tabindex'), '0', marker)
        assert.ok(node.props.some(prop => prop.arg?.content === 'aria-label'), marker)
        const events = node.props.filter(prop => prop.name === 'on')
        const click = events.find(prop => prop.arg.content === 'click')
        assert.ok(click)
        if (marker === 'tma-traj-step') {
          for (const key of ['enter', 'space']) {
            const action = events.find(prop => prop.arg.content === 'keydown' && prop.modifiers.some(modifier => modifier.content === key))
            assert.equal(action?.exp.content, click.exp.content, key)
          }
        }
        assert.equal(attribute(svg, 'role'), 'group', 'an image role flattens interactive children')
        assert.doesNotMatch(styles[0].content, new RegExp(`\\.${marker}\\s*\\{[^}]*outline:\\s*none`))
      }
      for (const child of node.children ?? []) visit(child, svg)
    }
    visit(template.ast)
    assert.deepEqual(found, markers)
  })
}

test('gantt track button responds to both Enter and Space like other role=button controls', () => {
  const gantt = readFileSync(new URL('../src/components/todos/TodosGanttChart.vue', import.meta.url), 'utf8')
  assert.match(gantt, /class="gantt-track-col"[\s\S]*?role="button"[\s\S]*?@keydown\.enter\.prevent="toggleExpandRow\(row\)"[\s\S]*?@keydown\.space\.prevent="toggleExpandRow\(row\)"/)
})

test('travel filter controls and yearbook preset input keep a visible keyboard focus state', () => {
  const aggregation = readFileSync(new URL('../src/components/travel/TravelMapAggregation.vue', import.meta.url), 'utf8')
  assert.match(aggregation, /\.tma-select:focus-visible, \.tma-search:focus-visible \{[^}]*box-shadow:/)
  const searchBar = readFileSync(new URL('../src/components/yearbook/YearbookSearchBar.vue', import.meta.url), 'utf8')
  assert.match(searchBar, /\.yb-sb-save-input:focus-visible \{[^}]*box-shadow:/)
})

test('couple empty-moments copy does not mention the hidden admin surface to visitors', () => {
  const couple = readFileSync(new URL('../src/views/CoupleView.vue', import.meta.url), 'utf8')
  assert.match(couple, /<EmptyState v-else-if="moments\.length === 0" text="还没有动态" \/>/)
  assert.doesNotMatch(couple, /去管理台/)
})
