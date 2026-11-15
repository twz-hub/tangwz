(() => {
  const scene = window.__nest
  if (!scene) return JSON.stringify({ error: 'no __nest hook' })
  const nest = scene.nest ?? scene
  nest.enterNest()
  return new Promise((resolve) => {
    // 等视角过渡跑完，并且相机位置稳定下来再返回。
    // 首次进入时相机还在做过渡插值，若不等稳定，截到的机位每次都不同。
    let last = null
    let stable = 0
    const check = () => {
      const camera = nest.getCamera()
      const key = camera.position.toArray().map((n) => n.toFixed(3)).join(',')
      if (key === last) stable++
      else { stable = 0; last = key }
      const transitionComplete = nest.phase === 'inside' && nest.mode === 'walk'
        && !nest.transition && Number(nest.getRenderer().domElement.style.opacity) === 1
      if (stable >= 8 && transitionComplete) {
        document.querySelectorAll('div,nav,header,footer,aside,button').forEach((el) => {
          if (!el.contains(document.querySelector('canvas'))) el.style.visibility = 'hidden'
        })
        resolve(JSON.stringify({
          view: nest.view,
          mode: nest.mode,
          cam: camera.position.toArray().map((n) => +n.toFixed(2)),
          fov: camera.fov,
          stableFrames: stable,
        }))
        return
      }
      setTimeout(check, 120)
    }
    setTimeout(check, 500)
  })
})()
