(() => {
  const scene = window.__nest
  if (!scene) return JSON.stringify({ error: 'no __nest hook' })
  const nest = scene.nest ?? scene
  nest.inspectRoom()
  return new Promise((resolve) => {
    // 先等视角过渡真正结束，再强制摆机位。
    // 过渡没结束就改相机，controls 的阻尼会把位置拉回去，截到的画面就不确定。
    const waitStable = (done) => {
      let last = null
      let stable = 0
      const check = () => {
        const camera = nest.getCamera()
        const key = camera.position.toArray().map((n) => n.toFixed(3)).join(',')
        if (key === last) stable++
        else { stable = 0; last = key }
        const transitionComplete = nest.phase === 'inside' && nest.mode === 'overview'
          && !nest.transition && Number(nest.getRenderer().domElement.style.opacity) === 1
        if (stable >= 8 && transitionComplete) { done(); return }
        setTimeout(check, 120)
      }
      setTimeout(check, 500)
    }
    waitStable(() => {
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
    })
  })
})()
