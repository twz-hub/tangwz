(() => {
  const scene = window.__nest
  if (!scene) return JSON.stringify({ error: 'no __nest hook' })
  const nest = scene.nest ?? scene
  const camera = nest.getCamera()
  const controls = nest.controls
  controls.enabled = false
  controls.target.set(0, 1.6, -0.35)
  camera.position.set(1.6, 3.2, 3.0)
  camera.lookAt(controls.target)
  camera.updateMatrixWorld(true)
  document.querySelectorAll('div,nav,header,footer,aside,button').forEach((el) => {
    if (!el.contains(document.querySelector('canvas'))) el.style.visibility = 'hidden'
  })
  return JSON.stringify({ ok: true })
})()
