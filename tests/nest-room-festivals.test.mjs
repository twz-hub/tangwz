import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as vue from 'vue'
import * as THREE from 'three'
import { createRoomFestivals, seasonalRoomFestival } from '../src/nest/room-festivals.ts'
import * as festivalGuide from '../src/nest/room-festival-guide.ts'
import { TrackedResources } from '../src/nest/resource-manager.ts'
import { batchStaticMeshes } from '../src/nest/batch-static.ts'

const filename = new URL('../src/components/NestRoomFestivals.vue', import.meta.url)
const source = readFileSync(filename, 'utf8')
const { descriptor } = parse(source)
const script = compileScript(descriptor, { id: 'room-festivals-test', inlineTemplate: true })
const compiled = ts.transpileModule(script.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

class TestMouseEvent {
  constructor(type = 'click', isTrusted = true) { this.type = type; this.isTrusted = isTrusted }
}

function component(initialSelected = 'none', copies = 1) {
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
    patchProp(value, key, _previous, next) { value.props[key] = next },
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
  vm.runInNewContext(compiled, {
    module,
    exports: module.exports,
    MouseEvent: TestMouseEvent,
    document: { hidden: false, addEventListener() {}, removeEventListener() {} },
    require(id) {
      if (id === 'vue') return vue
      if (id === '@/nest/room-festival-guide') return festivalGuide
      assert.fail(`Unexpected RoomFestivals dependency ${id}`)
    },
  })
  const events = []
  let selected = initialSelected
  const Host = vue.defineComponent({
    props: ['selected'],
    setup(props) {
      return () => vue.h('div', Array.from({ length: copies }, (_, key) =>
        vue.h(module.exports.default, {
          key,
          selected: props.selected,
          onSelect: value => events.push(value),
        }),
      ))
    },
  })
  const render = () => renderer.render(vue.h(Host, { selected }), root)
  const all = () => {
    const result = []
    const walk = value => { result.push(value); value.children.forEach(walk) }
    walk(root)
    return result
  }
  const options = () => all().filter(value => value.props['data-room-festival'] !== undefined)
  render()
  return {
    all, options, events,
    select(value) { selected = value; render() },
    unmount() { renderer.render(null, root) },
  }
}

test('local seasonal themes are explicit month windows rather than holiday calendar claims', () => {
  assert.equal(seasonalRoomFestival(new Date(2026, 0, 15)), 'winter')
  assert.equal(seasonalRoomFestival(new Date(2026, 1, 15)), 'spring')
  assert.equal(seasonalRoomFestival(new Date(2026, 4, 15)), 'none')
  assert.equal(seasonalRoomFestival(new Date(2026, 11, 15)), 'winter')
  assert.equal(seasonalRoomFestival(new Date(Number.NaN)), 'none')
})

test('festival motifs are bounded, hidden by default, unlit, noninteractive and isolated from room contents', () => {
  const decor = createRoomFestivals()
  decor.group.updateMatrixWorld(true)
  assert.equal(decor.group.name, 'nest-room-festivals')
  assert.equal(decor.group.userData.dynamic, true)
  assert.equal(decor.group.children.length, 2)
  assert.ok(decor.group.children.every(theme => theme.visible === false))

  for (const theme of decor.group.children) {
    assert.equal(theme.userData.dynamic, true)
    assert.equal(theme.children.length, 1, 'vertex colors preserve the motif in one draw')
    assert.equal(theme.children[0].material.vertexColors, true)
    const colors = theme.children[0].geometry.getAttribute('color')
    const palette = new Set(Array.from({ length: colors.count }, (_, index) => [colors.getX(index), colors.getY(index), colors.getZ(index)].join(',')))
    assert.ok(palette.size > 3 && palette.size <= 64, 'three authored inks gain bounded baked relief shades')
    const bounds = new THREE.Box3().setFromObject(theme)
    assert.ok(bounds.min.x > 1.15 && bounds.max.x < 1.7, 'stays between the wall clock and window')
    assert.ok(bounds.min.y > 2.2 && bounds.max.y < 2.85, 'stays high above floor furnishings and below ceiling trim')
    assert.ok(bounds.min.z > -2.99 && bounds.max.z < -2.82, 'sits just in front of the back wall')
    theme.traverse(object => {
      assert.equal(object.userData.kind, undefined)
      assert.equal(object.userData.interactive, undefined)
      assert.equal(object.userData.dynamic, true)
      assert.equal(object.isLight, undefined)
      if (!(object instanceof THREE.Mesh)) return
      assert.equal(object.castShadow, false)
      assert.equal(object.receiveShadow, false)
      assert.ok(object.material instanceof THREE.MeshBasicMaterial, 'motifs do not depend on room lighting')
      assert.equal(object.material.transparent, false)
      assert.equal(object.material.side, THREE.DoubleSide)
      assert.ok(!Object.values(object.material).some(value => value instanceof THREE.Texture))
      for (const attribute of Object.values(object.geometry.attributes)) {
        assert.ok([...attribute.array].every(Number.isFinite), 'all geometry attributes remain finite')
        assert.equal(attribute.count, object.geometry.getAttribute('position').count)
      }
      assert.ok([...object.geometry.index.array].every(index => index < object.geometry.getAttribute('position').count))
      const hits = []
      object.raycast(new THREE.Raycaster(), hits)
      assert.deepEqual(hits, [])
    })
  }

  const wallWindow = { minX: 2.55 - 1.15 / 2, maxX: 2.55 + 1.15 / 2 }
  const occupiedShelfWall = -3.66
  for (const theme of decor.group.children) {
    const bounds = new THREE.Box3().setFromObject(theme)
    assert.ok(bounds.max.x < wallWindow.minX)
    assert.ok(Math.abs(bounds.min.x - occupiedShelfWall) > 4)
  }
  const resources = new TrackedResources()
  resources.track(decor.group)
  resources.dispose()
})

test('spring blossom and winter snow crystal keep distinct measured silhouettes', () => {
  const decor = createRoomFestivals()
  const spring = decor.group.children.find(theme => theme.name.endsWith('spring'))
  const winter = decor.group.children.find(theme => theme.name.endsWith('winter'))
  const springSize = new THREE.Box3().setFromBufferAttribute(spring.children[0].geometry.getAttribute('position')).getSize(new THREE.Vector3())
  const winterSize = new THREE.Box3().setFromBufferAttribute(winter.children[0].geometry.getAttribute('position')).getSize(new THREE.Vector3())
  assert.ok(springSize.x > 0.34 && springSize.x < 0.37, `spring blossom width ${springSize.x}`)
  assert.ok(springSize.y > 0.51 && springSize.y < 0.55, `spring sprig height ${springSize.y}`)
  const projectedWidth = 0.42 * Math.sin(Math.PI / 3) + 0.022 * Math.cos(Math.PI / 3)
  assert.ok(Math.abs(winterSize.x - projectedWidth) < 1e-6, `winter crystal width ${winterSize.x}`)
  assert.ok(Math.abs(winterSize.y - 0.42) < 1e-6, `winter crystal height ${winterSize.y}`)
  const springPositions = spring.children[0].geometry.getAttribute('position')
  const points = Array.from({ length: springPositions.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(springPositions, i))
  for (let index = 0; index < 6; index++) {
    const angle = index * Math.PI / 3
    const tip = new THREE.Vector3(-Math.sin(angle) * 0.2, 0.039 + Math.cos(angle) * 0.2, 0)
    assert.ok(points.some(point => point.distanceTo(tip) < 1e-6), 'six petals reach outwards from the raised center')
  }
  assert.ok(points.some(point => point.z > 0.045 && Math.hypot(point.x, point.y - 0.039) < 0.03))
  assert.ok(points.some(point => point.x < -0.13 && point.y < -0.1), 'left leaf')
  assert.ok(points.some(point => point.x > 0.1 && point.y < -0.18), 'lower right leaf')

  const resources = new TrackedResources()
  resources.track(decor.group)
  resources.dispose()
})

test('spring sprig has three staggered six-petal blooms with individually raised centers', () => {
  const decor = createRoomFestivals()
  const geometry = decor.group.children[0].children[0].geometry
  const position = geometry.getAttribute('position')
  const color = geometry.getAttribute('color')
  const pollen = new THREE.Color(0xffd477)
  const points = Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i))
  const pollenPoints = points.filter((_point, i) => Math.abs(color.getX(i) - pollen.r) < 1e-6 && Math.abs(color.getY(i) - pollen.g) < 1e-6 && Math.abs(color.getZ(i) - pollen.b) < 1e-6)
  const flowers = [[0, 0.039, 1], [-0.108, -0.075, 0.34], [0.098, -0.137, 0.3]]
  for (const [x, y, size] of flowers) {
    for (let petal = 0; petal < 6; petal++) {
      const angle = petal * Math.PI / 3
      const tip = new THREE.Vector3(x - Math.sin(angle) * 0.2 * size, y + Math.cos(angle) * 0.2 * size, 0)
      assert.ok(points.some(point => point.distanceTo(tip) < 1e-6), `outward petal ${petal} on flower ${x},${y}`)
    }
    const raisedPole = new THREE.Vector3(x, y + 0.052 * size, 0.026 * size)
    assert.ok(pollenPoints.some(point => point.distanceTo(raisedPole) < 1e-6), 'each bloom has a separate raised gold center')
    const ownPollen = pollenPoints.filter(point => Math.hypot(point.x - x, point.y - y) < 0.053 * size)
    assert.ok(ownPollen.length >= 35, 'each center retains a complete low-poly dome')
    assert.ok(ownPollen.some(point => point.z > 0.047 * size), 'the six-segment dome projects in front of its petals')
  }
  const green = new THREE.Color(0x578868)
  for (const [from, to] of [[[-0.018, -0.218], [-0.108, -0.075]], [[-0.014, -0.259], [0.098, -0.137]]]) {
    const width = to[0] < 0 ? 0.011 : 0.01
    const normal = new THREE.Vector3(-(to[1] - from[1]), to[0] - from[0], 0).normalize().multiplyScalar(width / 2)
    for (const endpoint of [from, to]) {
      const corner = new THREE.Vector3(...endpoint, -0.012).add(normal)
      assert.ok(points.some((point, i) => point.distanceTo(corner) < 1e-6 &&
        Math.abs(color.getX(i) - green.r) < 1e-6 && Math.abs(color.getY(i) - green.g) < 1e-6 && Math.abs(color.getZ(i) - green.b) < 1e-6), 'green branch connects the main stem to its side bloom behind the petals')
    }
  }
  const resources = new TrackedResources()
  resources.track(decor.group)
  resources.dispose()
})

test('spring main blossom carries six raised gold cut-paper veins inside its original petal silhouette', () => {
  const decor = createRoomFestivals()
  const geometry = decor.group.children[0].children[0].geometry
  const position = geometry.getAttribute('position')
  const color = geometry.getAttribute('color')
  const gold = new THREE.Color(0xffd477)
  const goldCentroids = []
  const index = geometry.index
  for (let triangle = 0; triangle < index.count; triangle += 3) {
    const vertices = [0, 1, 2].map(corner => index.getX(triangle + corner))
    if (!vertices.every(vertex => Math.abs(color.getX(vertex) - gold.r) < 1e-6 && Math.abs(color.getY(vertex) - gold.g) < 1e-6 && Math.abs(color.getZ(vertex) - gold.b) < 1e-6)) continue
    const points = vertices.map(vertex => new THREE.Vector3().fromBufferAttribute(position, vertex))
    goldCentroids.push(points[0].add(points[1]).add(points[2]).multiplyScalar(1 / 3))
  }
  assert.ok(goldCentroids.length >= 6, 'six raised vein facets have real colored triangles')
  for (let petal = 0; petal < 6; petal++) {
    const angle = petal * Math.PI / 3
    const center = new THREE.Vector3(-Math.sin(angle) * 0.092, 0.039 + Math.cos(angle) * 0.092, 0)
    const vein = goldCentroids.filter(point => point.distanceTo(center) < 0.09)
    assert.ok(vein.length >= 2, `petal ${petal} has multiple gold vein facets on its surface`)
    assert.ok(vein.some(point => point.z > 0.0215), `petal ${petal} vein rises above the flattened petal surface`)
  }
  const bounds = new THREE.Box3().setFromBufferAttribute(position)
  assert.ok(bounds.min.x > -0.19 && bounds.max.x < 0.19)
  assert.ok(bounds.min.y > -0.30 && bounds.max.y < 0.25)
  const resources = new TrackedResources()
  resources.track(decor.group)
  assert.deepEqual(resources.getStats(), { geometries: 2, materials: 2, textures: 0 }, 'veins are baked into the existing single mesh')
  resources.dispose()
})

test('all six spring petals gain real folded spines while their tips and footprint stay pinned', () => {
  const decor = createRoomFestivals()
  const geometry = decor.group.children[0].children[0].geometry
  const position = geometry.getAttribute('position')
  const original = new THREE.SphereGeometry(1, 6, 5)
  const baseline = original.getAttribute('position')
  // Each main petal is followed by one four-vertex gold vein.
  const verticesPerPetal = baseline.count + 4
  for (let petal = 0; petal < 6; petal++) {
    const angle = petal * Math.PI / 3
    const transform = new THREE.Matrix4().compose(
      new THREE.Vector3(-Math.sin(angle) * 0.092, 0.039 + Math.cos(angle) * 0.092, 0),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), angle),
      new THREE.Vector3(0.061, 0.108, 0.022),
    )
    let creased = 0, pinned = 0
    for (let vertex = 0; vertex < baseline.count; vertex++) {
      const point = new THREE.Vector3().fromBufferAttribute(baseline, vertex)
      const lift = 0.32 * Math.max(0, 1 - point.y ** 2) * Math.max(0, 1 - Math.abs(point.x))
      const expected = point.clone().add(new THREE.Vector3(0, 0, lift)).applyMatrix4(transform)
      const actual = new THREE.Vector3().fromBufferAttribute(position, petal * verticesPerPetal + vertex)
      assert.ok(actual.distanceTo(expected) < 1e-7, `folded vertex ${vertex} on petal ${petal}`)
      if (lift > 0.05) creased++
      if (Math.abs(point.y) === 1) {
        pinned++
        assert.ok(actual.distanceTo(point.applyMatrix4(transform)) < 1e-7, 'tips do not grow beyond the original silhouette')
      }
    }
    assert.ok(creased >= 1, 'the low-poly petal has a visibly raised central fold')
    assert.ok(pinned >= 2)
  }
  original.dispose()
  const resources = new TrackedResources()
  resources.track(decor.group)
  resources.dispose()
})

test('baked relief preserves the three authored inks with darker edges and reverse faces, not a room light', () => {
  const decor = createRoomFestivals()
  for (const [theme, palette] of [
    [0, [0xee887c, 0x578868, 0xffd477]],
    [1, [0x609ec8, 0xa0dafa, 0xf5fbff]],
  ]) {
    const mesh = decor.group.children[theme].children[0]
    const colors = mesh.geometry.getAttribute('color')
    const inks = palette.map(value => new THREE.Color(value))
    const shades = inks.map(() => [])
    for (let vertex = 0; vertex < colors.count; vertex++) {
      const rgb = [colors.getX(vertex), colors.getY(vertex), colors.getZ(vertex)]
      const inkIndex = inks.findIndex(ink => {
        const strength = rgb[0] / ink.r
        return strength >= 0.72 - 1e-6 && strength <= 1 + 1e-6 &&
          Math.abs(rgb[1] - ink.g * strength) < 1e-6 && Math.abs(rgb[2] - ink.b * strength) < 1e-6
      })
      assert.notEqual(inkIndex, -1, 'relief changes brightness only; no fourth ink, transparency or overbright values')
      shades[inkIndex].push(rgb[0] / inks[inkIndex].r)
    }
    for (const inkIndex of [0, 1]) {
      assert.ok(shades[inkIndex].some(shade => Math.abs(shade - 0.72) < 1e-6), 'edge/reverse faces remain legibly darker with the unlit material')
      assert.ok(shades[inkIndex].some(shade => shade > 0.9), 'front faces stay bright')
    }
    assert.ok(shades[2].length > 0 && shades[2].every(shade => Math.abs(shade - 1) < 1e-6), 'raised gold/white inlays keep their original ink')
    assert.equal(mesh.material.isMeshBasicMaterial, true)
    assert.equal(mesh.material.onBeforeCompile, THREE.Material.prototype.onBeforeCompile, 'no shader-time animation bypasses static/reduced-motion rendering')
  }
  const resources = new TrackedResources()
  resources.track(decor.group)
  resources.dispose()
})

test('winter branches are balanced across all six snowflake rays', () => {
  const decor = createRoomFestivals()
  const winter = decor.group.children.find(theme => theme.name.endsWith('winter'))
  const branches = winter.children[0].geometry.getAttribute('position')
  const centers = []
  const bar = new THREE.BoxGeometry()
  const verticesPerBar = bar.getAttribute('position').count
  bar.dispose()
  // Construction order is one main arm then four branches for each of three arms.
  for (let arm = 0; arm < 3; arm++) for (let branch = 1; branch <= 4; branch++) {
    const offset = (arm * 5 + branch) * verticesPerBar
    const bounds = new THREE.Box3()
    for (let vertex = offset; vertex < offset + verticesPerBar; vertex++) {
      bounds.expandByPoint(new THREE.Vector3().fromBufferAttribute(branches, vertex))
    }
    centers.push(bounds.getCenter(new THREE.Vector3()))
  }
  assert.equal(centers.length, 12, 'each of six rays has two side branches')
  for (const center of centers) {
    assert.ok(centers.some(peer => Math.hypot(center.x + peer.x, center.y + peer.y) < 1e-6), 'every branch has an opposite counterpart')
  }
  for (let ray = 0; ray < 6; ray++) {
    const angle = ray * Math.PI / 3
    const expected = new THREE.Vector3(-Math.sin(angle) * 0.13, Math.cos(angle) * 0.13, 0.004)
    assert.equal(centers.filter(center => center.distanceTo(expected) < 1e-6).length, 2, 'both branches meet the actual rotated arm')
  }
  const resources = new TrackedResources()
  resources.track(decor.group)
  resources.dispose()
})

test('winter collar and six pointed facets preserve rotational symmetry and open spaces', () => {
  const decor = createRoomFestivals()
  const geometry = decor.group.children[1].children[0].geometry
  const position = geometry.getAttribute('position')
  const colors = geometry.getAttribute('color')
  const white = new THREE.Color(0xf5fbff)
  const points = Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i))
  const whitePoints = points.filter((_point, i) => Math.abs(colors.getX(i) - white.r) < 1e-6 && Math.abs(colors.getY(i) - white.g) < 1e-6 && Math.abs(colors.getZ(i) - white.b) < 1e-6)
  for (let ray = 0; ray < 6; ray++) {
    const angle = ray * Math.PI / 3
    for (const radius of [0.16, 0.21]) {
      const tip = new THREE.Vector3(-Math.sin(angle) * radius, Math.cos(angle) * radius, 0.008)
      assert.ok(whitePoints.some(point => point.distanceTo(tip) < 1e-6), `faceted tip ${ray} reaches radius ${radius}`)
    }
    const next = (ray + 1) * Math.PI / 3
    const a = new THREE.Vector3(-Math.sin(angle) * 0.071, Math.cos(angle) * 0.071, 0.018)
    const b = new THREE.Vector3(-Math.sin(next) * 0.071, Math.cos(next) * 0.071, 0.018)
    const normal = new THREE.Vector3(-(b.y - a.y), b.x - a.x, 0).normalize().multiplyScalar(0.0045)
    const corner = a.clone().add(normal).add(new THREE.Vector3(0, 0, 0.006))
    assert.ok(whitePoints.some(point => point.distanceTo(corner) < 1e-6), 'all six raised collar edges join at the expected hexagon')
  }
  assert.ok(whitePoints.some(point => point.distanceTo(new THREE.Vector3(0, 0, 0.038)) < 1e-6), 'center is a raised cut facet')
  // Every colored vertex rotates onto an equal-colored peer, not just the bounds.
  const rotation = new THREE.Matrix4().makeRotationZ(Math.PI / 3)
  for (let index = 0; index < points.length; index++) {
    const rotated = points[index].clone().applyMatrix4(rotation)
    assert.ok(points.some((point, peer) => point.distanceTo(rotated) < 1e-6 &&
      Math.abs(colors.getX(peer) - colors.getX(index)) < 1e-6 &&
      Math.abs(colors.getY(peer) - colors.getY(index)) < 1e-6 &&
      Math.abs(colors.getZ(peer) - colors.getZ(index)) < 1e-6), 'all six rays carry the same colored structure')
  }
  // A point between the collar and outer fork stays open: no solid backing plate.
  const raycaster = new THREE.Raycaster(new THREE.Vector3(0.05, 0.087, 0.2), new THREE.Vector3(0, 0, -1))
  const probe = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
  assert.equal(raycaster.intersectObject(probe).length, 0)
  probe.material.dispose()
  const resources = new TrackedResources()
  resources.track(decor.group)
  resources.dispose()
})

test('leaf midribs and six inner ice crystals have real raised colored geometry without a new draw', () => {
  const decor = createRoomFestivals()
  for (const [theme, color, targets] of [
    [0, 0xffd477, [[-0.025, -0.2, 0.019], [0.088, -0.206, 0.019]]],
    [1, 0xa0dafa, Array.from({ length: 6 }, (_, ray) => {
      const angle = ray * Math.PI / 3
      return [-Math.sin(angle) * 0.103, Math.cos(angle) * 0.103, 0.024]
    })],
  ]) {
    const group = decor.group.children[theme]
    assert.equal(group.children.length, 1)
    const geometry = group.children[0].geometry
    const positions = geometry.getAttribute('position'), colors = geometry.getAttribute('color')
    const expectedColor = new THREE.Color(color)
    for (const target of targets) {
      const center = new THREE.Vector3(...target)
      const close = Array.from({ length: positions.count }, (_, index) => index).filter(index =>
        new THREE.Vector3().fromBufferAttribute(positions, index).distanceTo(center) < (theme === 0 ? 0.045 : 0.035) &&
        Math.abs(colors.getX(index) - expectedColor.r) < 1e-6 &&
        Math.abs(colors.getY(index) - expectedColor.g) < 1e-6 &&
        Math.abs(colors.getZ(index) - expectedColor.b) < 1e-6)
      assert.ok(close.length >= 4, `raised detail near ${target}`)
      assert.ok(close.some(index => positions.getZ(index) > (theme === 0 ? 0.012 : 0.023)), 'detail projects in front of the motif')
    }
  }
  const resources = new TrackedResources()
  resources.track(decor.group)
  assert.deepEqual(resources.getStats(), { geometries: 2, materials: 2, textures: 0 })
  resources.dispose()
})

test('enriched motifs stay deterministic, nondegenerate and within bounded geometry buffers', t => {
  const first = createRoomFestivals()
  const second = createRoomFestivals()
  let totalBytes = 0
  for (let theme = 0; theme < 2; theme++) {
    const geometry = first.group.children[theme].children[0].geometry
    const peer = second.group.children[theme].children[0].geometry
    assert.equal(geometry.groups.length, 0, 'no material groups split the merged draw')
    assert.equal(geometry.morphAttributes.position, undefined)
    assert.ok(geometry.index.array instanceof Uint16Array, 'small motif retains 16-bit indices')
    assert.deepEqual(geometry.index.array, peer.index.array)
    for (const [name, attribute] of Object.entries(geometry.attributes)) {
      assert.deepEqual(attribute.array, peer.getAttribute(name).array, 'construction does not sample clocks or randomness')
    }
    const bytes = geometry.index.array.byteLength + Object.values(geometry.attributes).reduce((sum, attribute) => sum + attribute.array.byteLength, 0)
    const limit = theme === 0 ? 55_000 : 35_000
    assert.ok(bytes <= limit, `${theme === 0 ? 'spring' : 'winter'} geometry ${bytes} B <= ${limit} B`)
    totalBytes += bytes
    const position = geometry.getAttribute('position')
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
    for (let i = 0; i < geometry.index.count; i += 3) {
      a.fromBufferAttribute(position, geometry.index.getX(i))
      b.fromBufferAttribute(position, geometry.index.getX(i + 1))
      c.fromBufferAttribute(position, geometry.index.getX(i + 2))
      assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-20, 'merged triangles are not collapsed')
    }
    geometry.computeBoundingSphere()
    assert.ok(Number.isFinite(geometry.boundingSphere.radius))
    for (let i = 0; i < position.count; i++) {
      a.fromBufferAttribute(position, i)
      assert.ok(a.distanceTo(geometry.boundingSphere.center) <= geometry.boundingSphere.radius + 1e-7)
    }
    t.diagnostic(`${theme === 0 ? 'spring' : 'winter'}: ${position.count} vertices, ${geometry.index.count / 3} triangles, ${bytes} buffer bytes`)
  }
  assert.ok(totalBytes <= 90_000, 'combined geometry stays under 90 KB, not a GPU-memory claim')
  const resources = new TrackedResources()
  resources.track(first.group)
  resources.track(second.group)
  resources.dispose()
})

test('construction shapes and baked clones are disposed once while hidden merged resources live until teardown', t => {
  const disposed = new Map()
  for (const prototype of [THREE.BufferGeometry.prototype, THREE.Material.prototype]) {
    const original = prototype.dispose
    t.mock.method(prototype, 'dispose', function () {
      disposed.set(this, (disposed.get(this) ?? 0) + 1)
      return original.call(this)
    })
  }
  const decor = createRoomFestivals()
  const live = decor.group.children.flatMap(theme => [theme.children[0].geometry, theme.children[0].material])
  assert.equal(disposed.size, 82, '68 baked pieces, eight construction geometries and six source materials are released at construction')
  assert.ok([...disposed.values()].every(count => count === 1), 'no shared construction shape is disposed more than once')
  assert.ok(live.every(resource => !disposed.has(resource)), 'returned hidden resources have not been prematurely disposed')
  const temporary = new Set(disposed.keys())
  const tracker = new TrackedResources()
  tracker.track(decor.group)
  assert.deepEqual(tracker.getStats(), { geometries: 2, materials: 2, textures: 0 })
  tracker.dispose()
  tracker.dispose()
  assert.equal(disposed.size, temporary.size + 4, 'both hidden themes release their two owned resources')
  assert.ok([...disposed.values()].every(count => count === 1))
})

test('component instances retain distinct accessible heading associations', () => {
  const c = component('none', 2)
  const sections = c.all().filter(value => value.type === 'section')
  const headings = c.all().filter(value => value.type === 'h3')
  assert.equal(new Set(headings.map(value => value.props.id)).size, 2, headings.map(value => value.props.id).join(','))
  for (const section of sections) {
    const heading = section.children.find(value => value.type === 'div').children.find(value => value.type === 'h3')
    assert.equal(section.props['aria-labelledby'], heading.props.id)
  }
  c.unmount()
})

test('selection only toggles existing theme groups and repeated switches retain resource identities', () => {
  const decor = createRoomFestivals()
  const resources = new TrackedResources()
  resources.track(decor.group)
  const firstStats = resources.getStats()
  const identities = decor.group.children.flatMap(theme => theme.children.flatMap(mesh => [mesh.geometry, mesh.material]))
  const spring = decor.group.children.find(theme => theme.name.endsWith('spring'))
  const winter = decor.group.children.find(theme => theme.name.endsWith('winter'))
  assert.ok(spring && winter)
  assert.deepEqual(firstStats, { geometries: 2, materials: 2, textures: 0 })
  assert.equal(decor.setSelected('none'), false)
  assert.equal(decor.setSelected('spring'), true)
  assert.equal(spring.visible, true)
  assert.equal(winter.visible, false)
  assert.equal(decor.setSelected('spring'), false)
  assert.equal(decor.setSelected('winter'), true)
  assert.equal(spring.visible, false)
  assert.equal(winter.visible, true)
  assert.equal(decor.setSelected('none'), true)
  assert.equal(spring.visible, false)
  assert.equal(winter.visible, false)
  assert.equal(decor.setSelected('invalid'), false)
  const room = new THREE.Group()
  room.add(decor.group)
  room.updateMatrixWorld(true)
  const transforms = decor.group.children.map(theme => theme.matrix.clone())
  for (let cycle = 0; cycle < 100; cycle++) {
    for (const value of ['spring', 'winter', 'none']) {
      assert.equal(decor.setSelected(value), true)
      assert.equal(decor.setSelected(value), false)
      assert.deepEqual(decor.group.children.map(theme => theme.visible), [value === 'spring', value === 'winter'])
      assert.equal(batchStaticMeshes(room), 0, 'dynamic motifs never enter room static batches, even when visible')
    }
  }
  assert.deepEqual(decor.group.children.map(theme => theme.matrix), transforms, 'switching never moves the wall motifs')
  decor.setSelected('winter')
  assert.equal(decor.setSelected('invalid'), true)
  assert.ok(decor.group.children.every(theme => !theme.visible))
  assert.equal(decor.setSelected('invalid'), false)
  resources.track(room)
  assert.deepEqual(resources.getStats(), firstStats)
  assert.deepEqual(decor.group.children.flatMap(theme => theme.children.flatMap(mesh => [mesh.geometry, mesh.material])), identities)

  const disposed = new Map()
  for (const resource of new Set(identities)) {
    disposed.set(resource, 0)
    resource.addEventListener('dispose', () => disposed.set(resource, disposed.get(resource) + 1))
  }
  resources.dispose()
  resources.dispose()
  assert.ok([...disposed.values()].every(count => count === 1))
})

test('separate festival builds own independent Three geometries and materials', () => {
  const first = createRoomFestivals()
  const second = createRoomFestivals()
  const firstResources = new Set()
  first.group.traverse(object => {
    if (object instanceof THREE.Mesh) {
      firstResources.add(object.geometry)
      firstResources.add(object.material)
    }
  })
  second.group.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return
    assert.ok(!firstResources.has(object.geometry))
    assert.ok(!firstResources.has(object.material))
  })
  const a = new TrackedResources(), b = new TrackedResources()
  a.track(first.group); b.track(second.group)
  a.dispose(); b.dispose()
})

test('actual Vue component renders accessible native choices and emits selected values without internal state', async () => {
  const c = component()
  const initial = c.options()
  assert.equal(initial.length, 3)
  assert.ok(initial.every(button => button.type === 'button' && button.props.type === 'button'))
  assert.deepEqual(initial.map(button => button.props['aria-pressed']), [true, false, false])
  assert.ok(initial.every(button => button.props['aria-label'].length > 0))
  assert.ok(initial.every(button => button.props.tabindex === undefined && !button.props.disabled), 'native buttons remain in sequential keyboard focus')
  assert.ok(c.all().filter(value => value.type === 'svg').every(value => value.props['aria-hidden'] === 'true'))
  assert.match(c.all().map(value => value.text).join(' '), /手动选主题仍需预览后再次确认/)
  assert.match(c.all().map(value => value.text).join(' '), /无网络，不是节假日日历/)
  assert.ok(c.all().some(value => value.type === 'input' && value.props.type === 'checkbox'))
  const initialChecklist = c.all().find(value => value.props['data-room-festival-checklist'] !== undefined)
  assert.match(initialChecklist.children[0].text, /无装饰 → 无装饰/)
  assert.match(initialChecklist.children[0].text, /主题相同，不执行变更/)
  assert.match(initialChecklist.children[0].text, /前置条件满足 1\/2/)
  assert.match(initialChecklist.children[0].text, /仍需可信点击确认，不代表已应用/)

  initial[1].props.onClick(new TestMouseEvent())
  await vue.nextTick()
  assert.deepEqual(c.events, [], 'a theme preview does not change the parent selection')
  assert.ok(c.all().some(value => value.props['data-room-festival-apply'] !== undefined))
  assert.deepEqual(c.options().map(button => button.props['aria-pressed']), [true, false, false], 'controlled prop remains authoritative while previewing')
  c.all().find(value => value.props['data-room-festival-apply'] !== undefined).props.onClick(new TestMouseEvent())
  await vue.nextTick()
  assert.deepEqual(c.events, ['spring'])
  c.select('spring')
  assert.deepEqual(c.options().map(button => button.props['aria-pressed']), [false, true, false])
  c.options()[2].props.onClick(new TestMouseEvent())
  await vue.nextTick()
  assert.deepEqual(c.events, ['spring'], 'winter remains a preview until explicit apply')
  c.all().find(value => value.props['data-room-festival-apply'] !== undefined).props.onClick(new TestMouseEvent())
  await vue.nextTick()
  assert.deepEqual(c.events, ['spring', 'winter'])
  c.select('winter')
  assert.deepEqual(c.options().map(button => button.props['aria-pressed']), [false, false, true])
  c.options()[0].props.onClick(new TestMouseEvent())
  await vue.nextTick()
  assert.deepEqual(c.events, ['spring', 'winter'])
  c.all().find(value => value.props['data-room-festival-apply'] !== undefined).props.onClick(new TestMouseEvent())
  await vue.nextTick()
  assert.deepEqual(c.events, ['spring', 'winter', 'none'])
  c.unmount()
})

test('template and controls remain keyboard native, white-SVG, bounded and free of side effects', () => {
  const result = compileTemplate({ source: descriptor.template.content, filename: filename.pathname, id: 'room-festivals-test', compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(result.errors, [])
  assert.match(source, /role="group"/)
  assert.match(source, /aria-pressed/)
  assert.match(descriptor.styles[0].content, /min-height: 44px/)
  assert.match(descriptor.styles[0].content, /stroke: #fff/)
  assert.doesNotMatch(source, /<select|emoji|localStorage|sessionStorage|fetch\(|sendBeacon|https?:\/\/|Date\.now|setInterval|setTimeout/)
  assert.equal((source.match(/<input\b/g) ?? []).length, 1, 'only the explicit seasonal opt-in adds a native input')
})
