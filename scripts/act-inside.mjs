(() => {
  const scene = window.__nest
  if (!scene) return JSON.stringify({ error: 'no __nest hook' })
  const nest = scene.nest ?? scene
  nest.inspectRoom()
  return new Promise((resolve) => {
    // 等相机位置连续多帧再返回。
    // 视角过渡走的是阻尼插值，固定等 3 秒有时截到的是过渡中途的机位，
    // 和基线对不上。等稳定后机位才是可复现的。
    let last = null
    let stable = 0
    const check = () => {
      const camera = nest.getCamera()
      const key = camera.position.toArray().map((n) => n.toFixed(3)).join(',')
      if (key === last) stable++
      else { stable = 0; last = key }
      const transitionComplete = nest.phase === 'inside' && nest.mode === 'overview'
        && !nest.transition && Number(nest.getRenderer().domElement.style.opacity) === 1
      if (stable >= 8 && transitionComplete) {
        document.querySelectorAll('div,nav,header,footer,aside,button').forEach((el) => {
          if (!el.contains(document.querySelector('canvas'))) el.style.visibility = 'hidden'
        })
        resolve(JSON.stringify({
          view: nest.view,
          mode: nest.mode,
          cam: camera.position.toArray().map((n) => +n.toFixed(2)),
          stableFrames: stable,
        }))
        return
      }
      setTimeout(check, 120)
    }
    setTimeout(check, 500)
  })
})()
