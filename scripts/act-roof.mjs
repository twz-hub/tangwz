(() => {
  const scene = window.__nest
  if (!scene) return JSON.stringify({ error: 'no __nest hook' })
  const nest = scene.nest ?? scene
  return new Promise((resolve) => {
    // 等开场机位稳定后再摆机位并立即渲染，否则截图会随机落在默认机位上。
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
      controls.target.set(0, 1.6, -0.35)
      camera.position.set(1.6, 3.2, 3.0)
      camera.lookAt(controls.target)
      camera.updateMatrixWorld(true)
      nest.renderer.render(nest.getScene(), camera)
      document.querySelectorAll('div,nav,header,footer,aside,button').forEach((el) => {
        if (!el.contains(document.querySelector('canvas'))) el.style.visibility = 'hidden'
      })
      resolve(JSON.stringify({ ok: true }))
    }
    setTimeout(check, 500)
  })
})()
