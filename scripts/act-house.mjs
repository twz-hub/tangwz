(() => {
  const scene = window.__nest
  if (!scene) return JSON.stringify({ error: 'no __nest hook' })
  const nest = scene.nest ?? scene
  const camera = nest.getCamera()
  const controls = nest.controls

  // 这套 OrbitControls 没有 setAzimuthalAngle 等便捷方法，
  // 直接改内部 spherical，绕开每帧重算把 camera.position 拉回去的问题。
  controls.target.set(0, 0.35, -0.35)
  controls.minDistance = 1.5
  controls.maxDistance = 9

  const spherical = controls.getPolarAngle !== undefined ? null : null
  const s = controls.__spherical ?? controls.spherical
  if (s) {
    s.radius = 3.4
    s.phi = 1.05
    s.theta = 0.62
    s.makeSafe()
    // 同步到内部坐标缓存
    if (controls.__sphericalDelta) { controls.__sphericalDelta.theta = 0; controls.__sphericalDelta.phi = 0 }
    if (controls.__scale !== undefined) controls.__scale = 1
  } else {
    // 没有可访问的 spherical：退化为直接定位并禁用 controls 的自动更新
    controls.enabled = false
    camera.position.set(2.1, 1.7, 2.6)
    camera.lookAt(controls.target)
    camera.updateMatrixWorld(true)
  }

  document.querySelectorAll('div,nav,header,footer,aside,button').forEach((el) => {
    if (!el.contains(document.querySelector('canvas'))) el.style.visibility = 'hidden'
  })
  return JSON.stringify({
    cam: camera.position.toArray().map((n) => +n.toFixed(2)),
    target: controls.target.toArray(),
    hasSpherical: !!s,
  })
})()
