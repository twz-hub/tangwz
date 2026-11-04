(() => {
  const scene = window.__nest
  if (!scene) return JSON.stringify({ error: 'no __nest hook' })
  const nest = scene.nest ?? scene
  if (!window.__pump) {
    window.__pump = setInterval(() => {
      try { nest['frame'](performance.now()) } catch {}
    }, 16)
  }
  if (!window.__errs) {
    window.__errs = []
    window.addEventListener('error', (e) => window.__errs.push('err: ' + (e.error?.stack || e.message).slice(0, 250)))
  }
  const findByAny = (re) => [...document.querySelectorAll('button')].find((b) => re.test(b.getAttribute('aria-label') ?? '') || re.test(b.textContent?.trim() ?? ''))
  const clickBtn = (re) => {
    const btn = findByAny(re)
    if (!btn || btn.disabled) return 'missing/disabled'
    btn.click()
    return 'clicked'
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const cam = () => { try { return nest.getCamera().position.toArray().map((n) => +n.toFixed(1)).join(',') } catch { return '?' } }
  return (async () => {
    const log = []
    // 进屋
    const t0 = Date.now()
    while (Date.now() - t0 < 15000 && !findByAny(/^进屋$/)) await wait(400)
    log.push('进屋(' + clickBtn(/^进屋$/) + ')')
    await wait(3200)
    // 1. 猫互动动画：摸猫 → catBehavior 应切到映射行为（groom/lookAround/stretch 之一）
    const readCat = () => {
      try {
        const enh = nest
        return {
          behavior: enh.catBehavior ?? 'n/a',
          mood: enh.catMood ?? 'n/a',
          fb: nest.feedback,
        }
      } catch { return 'cat-state-error' }
    }
    // 摸猫前先记基线
    const before = readCat()
    clickBtn(/摸摸猫/)
    await wait(400)
    const after1 = readCat()
    log.push('摸猫前 cat=' + JSON.stringify(before))
    log.push('摸猫后 cat=' + JSON.stringify(after1) + ' (behavior 应变为 groom/lookAround/stretch 之一)')
    // 喂猫 → calm → groom
    clickBtn(/喂猫咪/)
    await wait(400)
    log.push('喂猫后 cat=' + JSON.stringify(readCat()) + ' (mood=calm, behavior=groom)')
    // 逗猫 → playful → play
    clickBtn(/逗猫|毛线球/)
    await wait(400)
    log.push('逗猫后 cat=' + JSON.stringify(readCat()) + ' (mood=playful)')
    // 2. 三连点排队：sofa → window → bed 应最终到床（新排队机制）
    const sel = document.querySelector('select')
    if (sel) {
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set
      setter.call(sel, 'sofa'); sel.dispatchEvent(new Event('change', { bubbles: true }))
      await wait(120)
      setter.call(sel, 'window'); sel.dispatchEvent(new Event('change', { bubbles: true }))
      await wait(120)
      setter.call(sel, 'bed'); sel.dispatchEvent(new Event('change', { bubbles: true }))
      await wait(3600)
      log.push('三连点最终: select=' + sel.value + ' cam=' + cam() + ' (应=床上躺卧 3.2,0.7,-1.8)')
    } else log.push('三连点: no select')
    // 3. 秋千命中（回到庭院，3D 点击新命中体）
    clickBtn(/^庭院$/)
    await wait(2800)
    const canvas = document.querySelector('canvas')
    const rect = canvas.getBoundingClientRect()
    const stage = canvas.parentElement
    const hit = (() => {
      for (const [fx, fy] of [[0.406, 0.445], [0.402, 0.45], [0.41, 0.44], [0.398, 0.44]]) {
        const mk = (type, id) => new PointerEvent(type, { bubbles: true, pointerId: id, clientX: Math.round(rect.left + rect.width * fx), clientY: Math.round(rect.top + rect.height * fy), isPrimary: true })
        stage.dispatchEvent(mk('pointerdown', 71))
        stage.dispatchEvent(mk('pointerup', 71))
        // 同步等反馈
        return { fb: nest.feedback, at: fx + ',' + fy }
      }
    })()
    log.push('秋千点击: ' + JSON.stringify(hit))
    await wait(600)
    log.push('秋千反馈: ' + (nest.feedback ?? '(空)'))
    // 4. 躺卧中互动（NestView 按钮 disabled 条件改动验证）
    clickBtn(/^进屋$/)
    await wait(2800)
    clickBtn(/躺在床上/)
    await wait(1400)
    const lying = nest.walk.isLying
    const petBtn = findByAny(/摸摸猫/)
    log.push('躺卧中摸猫按钮 disabled=' + (petBtn ? petBtn.disabled : 'missing') + ' lying=' + lying)
    clickBtn(/摸摸猫/)
    await wait(400)
    log.push('躺卧摸猫反馈: ' + (nest.feedback ?? '(空)'))
    // 起身
    clickBtn(/起身/)
    await wait(2600)
    log.push('起身后 lying=' + nest.walk.isLying)
    clearInterval(window.__pump)
    window.__pump = null
    return JSON.stringify({ log, errs: window.__errs }, null, 1)
  })()
})()
