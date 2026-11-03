(() => {
  const scene = window.__nest
  if (!scene) return JSON.stringify({ error: 'no __nest hook' })
  const nest = scene.nest ?? scene
  nest.inspectRoom()
  return new Promise((resolve) => {
    setTimeout(() => {
      const renderer = nest.renderer
      const s = nest.getScene()
      const camera = nest.getCamera()
      // 强制渲染一帧，避免截到按需渲染留下的旧帧
      renderer.render(s, camera)
      // 再读一次画布像素，确认画面的主色（判断是庭院还是室内）
      const canvas = renderer.domElement
      const probe = document.createElement('canvas')
      probe.width = 40
      probe.height = 24
      const cx = probe.getContext('2d')
      cx.drawImage(canvas, 0, 0, 40, 24)
      const d = cx.getImageData(0, 0, 40, 24).data
      let r = 0, gg = 0, b = 0
      for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2] }
      const n = d.length / 4
      resolve(JSON.stringify({
        rendererFound: !!renderer,
        avgRGB: [Math.round(r / n), Math.round(gg / n), Math.round(b / n)],
        canvasSize: [canvas.width, canvas.height],
        cam: camera.position.toArray().map((v) => +v.toFixed(2)),
        houseVisible: nest.house?.group?.visible,
        roomVisible: nest.room?.group?.visible,
      }))
    }, 3000)
  })
})()
