import { ref } from 'vue'

/**
 * 极简模式的全局开关：模块级 ref，App 和各组件共享同一份状态。
 * 布局改成多栏后，主卡内部也要按此隐藏社交图标，所以抽出来共用。
 */
const MINIMAL_KEY = 'tangwz:minimal'

function readInitial(): boolean {
  try {
    return localStorage.getItem(MINIMAL_KEY) === '1'
  } catch {
    return false
  }
}

const minimal = ref(readInitial())

export function useMinimal() {
  function toggle() {
    minimal.value = !minimal.value
    try {
      localStorage.setItem(MINIMAL_KEY, minimal.value ? '1' : '0')
    } catch {
      /* 隐私模式下存不了就算了 */
    }
  }
  return { minimal, toggle }
}
