/**
 * 浏览器 canvas 的最小替身，供 Node 测试构建场景时使用。
 * 只实现贴图绘制真正用到的 API，其余调用一律静默忽略。
 */

const noop = () => {}

function createGradient() {
  return { addColorStop: noop }
}

function createContext() {
  const context = {
    fillStyle: '#000',
    strokeStyle: '#000',
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: 'butt',
    font: '10px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    arc: noop,
    beginPath: noop,
    bezierCurveTo: noop,
    closePath: noop,
    createLinearGradient: createGradient,
    createRadialGradient: createGradient,
    ellipse: noop,
    fill: noop,
    fillRect: noop,
    fillText: noop,
    lineTo: noop,
    moveTo: noop,
    quadraticCurveTo: noop,
    restore: noop,
    rotate: noop,
    save: noop,
    scale: noop,
    stroke: noop,
    strokeRect: noop,
    translate: noop,
  }
  return context
}

/** 安装 document/window 替身，返回还原函数。 */
export function installDomStub() {
  const hadDocument = 'document' in globalThis
  const hadWindow = 'window' in globalThis
  const previousDocument = globalThis.document
  const previousWindow = globalThis.window

  const documentStub = {
    createElement(tag) {
      if (tag !== 'canvas') return { style: {}, getContext: () => null }
      return {
        width: 0,
        height: 0,
        style: {},
        getContext: () => createContext(),
      }
    },
  }

  if (!hadDocument) {
    globalThis.document = documentStub
  }
  if (!hadWindow) {
    globalThis.window = {
      devicePixelRatio: 1,
      matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }),
      addEventListener: noop,
      removeEventListener: noop,
    }
  }

  return () => {
    if (!hadDocument) delete globalThis.document
    else globalThis.document = previousDocument
    if (!hadWindow) delete globalThis.window
    else globalThis.window = previousWindow
  }
}
