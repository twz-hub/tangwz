import * as THREE from 'three'

type CatFurEyeZone = { x: number; y: number; halfWidth: number; halfHeight: number }
const CROSS_SECTIONS = [[0, -1], [0, 1], [1, -0.18], [1, 0.18]] as const

/** Short tapered fibers share the coat rig, so grooming does not leave a static fur shell. */
export function addCatFur(
  coat: THREE.SkinnedMesh,
  strands = 65000,
  eyeZones: readonly CatFurEyeZone[] = [],
): THREE.SkinnedMesh {
  const geometry = coat.geometry
  const positions = geometry.getAttribute('position')
  const normals = geometry.getAttribute('normal')
  const coatColors = geometry.getAttribute('color')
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
  const maxVertices = strands * 4
  const vertices = new Float32Array(maxVertices * 3)
  const vertexNormals = new Float32Array(maxVertices * 3)
  const vertexColors = new Float32Array(maxVertices * 3)
  const skinIndexData = new Uint16Array(maxVertices * 4)
  const weights = new Float32Array(maxVertices * 4)
  const triangleIndices = new Uint32Array(strands * 6)
  let vertexCount = 0
  const root = new THREE.Vector3(), normal = new THREE.Vector3(), tangent = new THREE.Vector3()
  const tip = new THREE.Vector3(), side = new THREE.Vector3()
  const vertex = new THREE.Vector3()
  // A strand touches at most 12 influences; reuse fixed work buffers instead of
  // allocating Map entry tuples and arrays for every strand.
  const influenceBones = new Uint16Array(12)
  const influenceWeights = new Float64Array(12)
  const triangle = [0, 0, 0]
  const bary = [0, 0, 0]
  const furFlow = new THREE.Vector3()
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
    let influenceCount = 0
    for (let j = 0; j < 3; j++) {
      const id = triangle[j]!
      root.addScaledVector(vertex.fromBufferAttribute(positions, id), bary[j]!)
      normal.addScaledVector(vertex.fromBufferAttribute(normals, id), bary[j]!)
      for (let k = 0; k < 4; k++) {
        const bone = skinIndices.getComponent(id, k)
        const contribution = skinWeights.getComponent(id, k) * bary[j]!
        let influence = 0
        while (influence < influenceCount && influenceBones[influence] !== bone) influence++
        if (influence < influenceCount) influenceWeights[influence] += contribution
        else {
          influenceBones[influenceCount] = bone
          influenceWeights[influenceCount] = contribution
          influenceCount++
        }
      }
    }
    normal.normalize()
    const face = root.y > 0.49 && root.z > 0.14
    // Keep the eye sockets and nose free; derive eye clearances from the placed eyes.
    let nearEye = false
    for (const eye of eyeZones) {
      if (Math.abs(root.x - eye.x) < eye.halfWidth && Math.abs(root.y - eye.y) < eye.halfHeight) {
        nearEye = true
        break
      }
    }
    if (face && (Math.abs(root.x) < 0.045 && root.y < 0.63 || nearEye)) continue
    const headWeight = THREE.MathUtils.smoothstep(root.y, 0.62, 0.78)
    const faceWeight = THREE.MathUtils.smoothstep(root.y, 0.47, 0.59)
      * THREE.MathUtils.smoothstep(root.z, 0.12, 0.18)
    const pawWeight = THREE.MathUtils.smoothstep(root.y, 0.11, 0.14)
      * (1 - THREE.MathUtils.smoothstep(root.y, 0.22, 0.25))
      * THREE.MathUtils.smoothstep(root.z, 0.164, 0.194)
      * (1 - THREE.MathUtils.smoothstep(Math.abs(root.x), 0.18, 0.22))
    const pawLocalX = root.x - Math.sign(root.x) * 0.06
    const nearToeGroove = pawWeight > 0.65 && root.y > 0.155 && root.y < 0.19
      && [-0.018, 0.018].some((creaseX) => Math.abs(pawLocalX - creaseX) < 0.0045)
    if (nearToeGroove) continue
    const coatLength = THREE.MathUtils.lerp(0.0078, 0.0068, headWeight)
    const pawLength = THREE.MathUtils.lerp(coatLength, 0.003, pawWeight)
    const regionLength = THREE.MathUtils.lerp(pawLength, 0.0035, faceWeight)
    const length = regionLength * (0.86 + random() * 0.28)
    if (face) furFlow.set(root.x * 0.2, -1, 0.08)
    else if (pawWeight > 0.5) furFlow.set(root.x * 0.12, -1, 0.04)
    else if (root.y > 0.22 && root.z > 0.1) furFlow.set(root.x * 0.12, -1, -0.08)
    else if (root.y > 0.28 && root.z < 0.08) furFlow.set(root.x * 0.1, -0.3, -1)
    else furFlow.set(root.x * 0.28, -0.62, -0.54)
    tangent.copy(furFlow).addScaledVector(normal, -normal.dot(furFlow)).normalize()
    side.crossVectors(normal, tangent).normalize()
    root.addScaledVector(normal, 0.000015)
    const coatLift = THREE.MathUtils.lerp(0.53, 0.48, headWeight) + (random() - 0.5) * 0.06
    const faceLift = 0.34 + random() * 0.08
    const pawLift = 0.30
    const normalShare = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(coatLift, pawLift, pawWeight),
      faceLift,
      faceWeight,
    )
    const tangentShare = Math.sqrt(1 - normalShare * normalShare)
    tip.copy(root).addScaledVector(normal, length * normalShare).addScaledVector(tangent, length * tangentShare)
    const radius = (face ? 0.00021 : pawWeight > 0.5 ? 0.00024 : 0.00034)
      * (0.88 + random() * 0.24)
    const colorVariation = (random() - 0.5) * 0.028
    // Stable descending insertion sort matches Map iteration + stable Array.sort
    // for ties while keeping the hot loop allocation-free.
    for (let i = 1; i < influenceCount; i++) {
      const bone = influenceBones[i]!
      const weight = influenceWeights[i]!
      let j = i
      while (j > 0 && influenceWeights[j - 1]! < weight) {
        influenceBones[j] = influenceBones[j - 1]!
        influenceWeights[j] = influenceWeights[j - 1]!
        j--
      }
      influenceBones[j] = bone
      influenceWeights[j] = weight
    }
    const topCount = Math.min(4, influenceCount)
    let sum = 0
    for (let i = 0; i < topCount; i++) sum += influenceWeights[i]!
    const baseVertex = vertexCount
    for (const [along, across] of CROSS_SECTIONS) {
      vertex.copy(along ? tip : root).addScaledVector(side, across * radius)
      const positionOffset = vertexCount * 3
      vertices[positionOffset] = vertex.x
      vertices[positionOffset + 1] = vertex.y
      vertices[positionOffset + 2] = vertex.z
      vertexNormals[positionOffset] = normal.x
      vertexNormals[positionOffset + 1] = normal.y
      vertexNormals[positionOffset + 2] = normal.z
      const tint = (along ? 1.026 : 0.974) + colorVariation
      vertexColors[positionOffset] = coatColors
        ? (coatColors.getX(triangle[0]!) * bary[0] + coatColors.getX(triangle[1]!) * bary[1] + coatColors.getX(triangle[2]!) * bary[2]) * tint
        : tint
      vertexColors[positionOffset + 1] = coatColors
        ? (coatColors.getY(triangle[0]!) * bary[0] + coatColors.getY(triangle[1]!) * bary[1] + coatColors.getY(triangle[2]!) * bary[2]) * tint
        : tint
      vertexColors[positionOffset + 2] = coatColors
        ? (coatColors.getZ(triangle[0]!) * bary[0] + coatColors.getZ(triangle[1]!) * bary[1] + coatColors.getZ(triangle[2]!) * bary[2]) * tint
        : tint
      const skinOffset = vertexCount * 4
      for (let i = 0; i < 4; i++) {
        skinIndexData[skinOffset + i] = i < topCount ? influenceBones[i]! : 0
        weights[skinOffset + i] = (i < topCount ? influenceWeights[i]! : 0) / sum
      }
      vertexCount++
    }
    const indexOffset = (baseVertex / 4) * 6
    triangleIndices[indexOffset] = baseVertex
    triangleIndices[indexOffset + 1] = baseVertex + 2
    triangleIndices[indexOffset + 2] = baseVertex + 1
    triangleIndices[indexOffset + 3] = baseVertex + 1
    triangleIndices[indexOffset + 4] = baseVertex + 2
    triangleIndices[indexOffset + 5] = baseVertex + 3
  }
  const fibers = new THREE.BufferGeometry()
  const indexCount = (vertexCount / 4) * 6
  fibers.setAttribute('position', new THREE.BufferAttribute(vertices.subarray(0, vertexCount * 3), 3))
  fibers.setIndex(new THREE.BufferAttribute(triangleIndices.subarray(0, indexCount), 1))
  fibers.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndexData.subarray(0, vertexCount * 4), 4))
  fibers.setAttribute('skinWeight', new THREE.BufferAttribute(weights.subarray(0, vertexCount * 4), 4))
  fibers.setAttribute('normal', new THREE.BufferAttribute(vertexNormals.subarray(0, vertexCount * 3), 3))
  fibers.setAttribute('color', new THREE.BufferAttribute(vertexColors.subarray(0, vertexCount * 3), 3))
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, vertexColors: true, roughness: 1, sheen: 0.07, sheenColor: 0xe7ded5, sheenRoughness: 1,
    side: THREE.DoubleSide,
  })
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
