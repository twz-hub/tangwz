(() => {
  const scene = window.__nest
  if (!scene) return JSON.stringify({ error: 'no __nest hook' })
  const nest = scene.nest ?? scene
  const camera = nest.getCamera()
  const controls = nest.controls
  controls.enabled = false
  controls.target.set(0, -0.2, 0.2)
  camera.position.set(4.2, 3.4, 5.4)
  camera.lookAt(controls.target)
  camera.updateMatrixWorld(true)
  document.querySelectorAll('div,nav,header,footer,aside,button').forEach((el) => {
    if (!el.contains(document.querySelector('canvas'))) el.style.visibility = 'hidden'
  })
  return JSON.stringify({ ok: true })
})()
