(() => {
  const scene = window.__nest
  if (!scene) return JSON.stringify({ error: 'no __nest hook' })
  const nest = scene.nest ?? scene
  return new Promise((resolve) => {
    // 先等开场机位稳定，再强制摆机位并立即渲染一帧。
    // 之前直接改相机、不等也不渲染，截图时而是默认机位、时而是近景，基线不稳定。
    let last = null
    let stable = 0
    const check = () => {
      const camera = nest.getCamera()
      const key = camera.position.toArray().map((n) => n.toFixed(3)).join(',')
      if (key === last) stable++
      else { stable = 0; last = key }
      if (stable < 8) { setTimeout(check, 120); return }
      const controls = nest.controls
      controls.enabled = false
      controls.target.set(0, 0.25, 0.4)
      camera.position.set(2.3, 1.2, 3.5)
      camera.lookAt(controls.target)
      camera.updateMatrixWorld(true)
      nest.renderer.render(nest.getScene(), camera)
      document.querySelectorAll('div,nav,header,footer,aside,button').forEach((el) => {
        if (!el.contains(document.querySelector('canvas'))) el.style.visibility = 'hidden'
      })
      resolve(JSON.stringify({ ok: true, cam: camera.position.toArray().map((n) => +n.toFixed(2)) }))
    }
    setTimeout(check, 500)
  })
})()
