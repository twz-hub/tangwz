(() => {
  const scene = window.__nest
  if (!scene) return JSON.stringify({ error: 'no __nest hook' })
  const nest = scene.nest ?? scene
  nest.inspectRoom()
  return new Promise((resolve) => {
    setTimeout(() => {
      const camera = nest.getCamera()
      const controls = nest.controls
      controls.enabled = false
      controls.target.set(0, 0.9, -0.2)
      camera.position.set(3.4, 2.3, 4.2)
      camera.lookAt(controls.target)
      camera.updateMatrixWorld(true)
      nest.renderer.render(nest.getScene(), camera)
      document.querySelectorAll('div,nav,header,footer,aside,button').forEach((el) => {
        if (!el.contains(document.querySelector('canvas'))) el.style.visibility = 'hidden'
      })
      resolve(JSON.stringify({ ok: true, cam: camera.position.toArray().map((n) => +n.toFixed(2)) }))
    }, 3000)
  })
})()
