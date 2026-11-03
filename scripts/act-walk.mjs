(() => {
  const scene = window.__nest
  if (!scene) return JSON.stringify({ error: 'no __nest hook' })
  const nest = scene.nest ?? scene
  nest.enterNest()
  return new Promise((resolve) => {
    setTimeout(() => {
      const camera = nest.getCamera()
      document.querySelectorAll('div,nav,header,footer,aside,button').forEach((el) => {
        if (!el.contains(document.querySelector('canvas'))) el.style.visibility = 'hidden'
      })
      resolve(JSON.stringify({
        view: nest.view,
        mode: nest.mode,
        cam: camera.position.toArray().map((n) => +n.toFixed(2)),
        fov: camera.fov,
      }))
    }, 3000)
  })
})()
