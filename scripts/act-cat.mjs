(() => {
  const scene = window.__nest
  if (!scene) return JSON.stringify({ error: 'no __nest hook' })
  const nest = scene.nest ?? scene
  nest.inspectRoom()
  return new Promise((resolve) => {
    const waitStable = (done) => {
      let last = null
      let stable = 0
      const check = () => {
        const camera = nest.getCamera()
        const key = camera.position.toArray().map((n) => n.toFixed(3)).join(',')
        if (key === last) stable++
        else { stable = 0; last = key }
        if (stable >= 8) { done(); return }
        setTimeout(check, 120)
      }
      setTimeout(check, 500)
    }
    waitStable(() => {
      const camera = nest.getCamera()
      const controls = nest.controls
      controls.enabled = false
      // 猫挂在沙发上，先把它的世界坐标取出来（不用 THREE 全局）
      const cat = nest.room.cat
      cat.updateWorldMatrix(true, false)
      const e = cat.matrixWorld.elements
      const cx = e[12], cy = e[13], cz = e[14]
      controls.target.set(cx, cy + 0.34, cz)
      camera.position.set(cx + 0.5, cy + 0.46, cz + 0.8)
      camera.lookAt(controls.target)
      camera.updateMatrixWorld(true)
      nest.renderer.render(nest.getScene(), camera)
      document.querySelectorAll('div,nav,header,footer,aside,button').forEach((el) => {
        if (!el.contains(document.querySelector('canvas'))) el.style.visibility = 'hidden'
      })
      resolve(JSON.stringify({ ok: true, catWorld: [cx, cy, cz].map((n) => +n.toFixed(2)) }))
    })
  })
})()
