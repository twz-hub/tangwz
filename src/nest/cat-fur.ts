import * as THREE from 'three'

/** Short tapered fibers share the coat rig, so grooming does not leave a static fur shell. */
export function addCatFur(coat: THREE.SkinnedMesh, strands = 65000): THREE.SkinnedMesh {
  const geometry = coat.geometry
  const positions = geometry.getAttribute('position')
  const normals = geometry.getAttribute('normal')
  const skinIndices = geometry.getAttribute('skinIndex')
  const skinWeights = geometry.getAttribute('skinWeight')
  const index = geometry.index!
  const cumulative: number[] = []
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  let total = 0
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(positions, index.getX(i))
    b.fromBufferAttribute(positions, index.getX(i + 1))
    c.fromBufferAttribute(positions, index.getX(i + 2))
    total += b.sub(a).cross(c.sub(a)).length() * 0.5
    cumulative.push(total)
  }
  let seed = 618
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const vertices: number[] = [], vertexNormals: number[] = [], indices: number[] = [], weights: number[] = []
  const root = new THREE.Vector3(), normal = new THREE.Vector3(), tangent = new THREE.Vector3()
  const tip = new THREE.Vector3(), side = new THREE.Vector3()
  const vertex = new THREE.Vector3()
  // 6.5 万根毛发的热循环：临时对象全部提升到循环外复用，别在每根毛发里 new
  const influence = new Map<number, number>()
  const top: Array<[number, number]> = []
  const triangle = [0, 0, 0]
  const bary = [0, 0, 0]
  const furFlow = new THREE.Vector3()
  const CROSS_SECTIONS = [[0, -1], [0, 1], [1, 0]] as const
  for (let strand = 0; strand < strands; strand++) {
    const area = random() * total
    let low = 0, high = cumulative.length - 1
    while (low < high) {
      const mid = (low + high) >>> 1
      if (cumulative[mid]! < area) low = mid + 1
      else high = mid
    }
    triangle[0] = index.getX(low * 3)
    triangle[1] = index.getX(low * 3 + 1)
    triangle[2] = index.getX(low * 3 + 2)
    const u = Math.sqrt(random()), v = random()
    bary[0] = 1 - u
    bary[1] = u * (1 - v)
    bary[2] = u * v
    root.set(0, 0, 0)
    normal.set(0, 0, 0)
    influence.clear()
    for (let j = 0; j < 3; j++) {
      const id = triangle[j]!
      root.addScaledVector(vertex.fromBufferAttribute(positions, id), bary[j]!)
      normal.addScaledVector(vertex.fromBufferAttribute(normals, id), bary[j]!)
      for (let k = 0; k < 4; k++) {
        const bone = skinIndices.getComponent(id, k)
        influence.set(bone, (influence.get(bone) ?? 0) + skinWeights.getComponent(id, k) * bary[j]!)
      }
    }
    normal.normalize()
    const face = root.y > 0.5 && root.z > 0.14
    // Keep the eye sockets and nose free; the short cheek fibers remain visible.
    if (face && ((Math.abs(root.x) < 0.045 && root.y < 0.63)
      || (Math.abs(Math.abs(root.x) - 0.072) < 0.041 && Math.abs(root.y - 0.643) < 0.037))) continue
    const length = (face ? 0.002 : root.y > 0.76 ? 0.003 : 0.0055) * (0.65 + random() * 0.65)
    furFlow.set(root.x * 0.3, -1, 0.2)
    tangent.set(root.x * 0.3, -1, 0.2).addScaledVector(normal, -normal.dot(furFlow)).normalize()
    side.crossVectors(normal, tangent).normalize()
    root.addScaledVector(normal, -0.00025)
    tip.copy(root).addScaledVector(normal, length * 0.85).addScaledVector(tangent, length * 0.5)
    const radius = face ? 0.00017 : 0.00024
    top.length = 0
    for (const entry of influence) top.push(entry)
    top.sort((x, y) => y[1] - x[1])
    top.length = Math.min(4, top.length)
    while (top.length < 4) top.push([0, 0])
    const sum = top.reduce((value, entry) => value + entry[1], 0)
    for (const [along, across] of CROSS_SECTIONS) {
      vertex.copy(along ? tip : root).addScaledVector(side, across * radius)
      vertices.push(vertex.x, vertex.y, vertex.z)
      vertexNormals.push(normal.x, normal.y, normal.z)
      for (const [bone, weight] of top) { indices.push(bone); weights.push(weight / sum) }
    }
  }
  const fibers = new THREE.BufferGeometry()
  fibers.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  fibers.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4))
  fibers.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4))
  fibers.setAttribute('normal', new THREE.Float32BufferAttribute(vertexNormals, 3))
  const material = new THREE.MeshStandardMaterial({ color: 0xdde0e2, roughness: 1, side: THREE.DoubleSide })
  material.name = 'Maimai_ShortVelvetFibers'
  const fur = new THREE.SkinnedMesh(fibers, material)
  fur.name = 'Maimai_ShortFur'
  fur.bind(coat.skeleton, coat.bindMatrix)
  fur.frustumCulled = false
  // 拾取走外壳（本身 interactive，kind 同为 cat）：几万根毛的 SkinnedMesh 不参与射线测试，
  // 否则每次悬停都要做数万次带骨骼变换的射线-三角形求交
  fur.raycast = () => {}
  fur.userData = { interactive: true, kind: 'cat', dynamic: true }
  coat.parent!.add(fur)
  return fur
}
