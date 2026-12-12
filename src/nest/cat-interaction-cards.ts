export type CatInteractionAction = 'pet' | 'wand' | 'yarn'

export interface CatInteractionCard {
  readonly id: CatInteractionAction
  readonly label: string
  readonly description: string
  readonly performLabel: string
}

/** Authored instructions only. Selecting or requesting an action is not completion. */
export const CAT_INTERACTION_CARDS: readonly CatInteractionCard[] = Object.freeze([
  Object.freeze({
    id: 'pet',
    label: '摸摸麦麦',
    description: '轻轻摸一摸麦麦，留意它在场景里的小反应。选择卡片还不会开始摸猫。',
    performLabel: '开始摸摸麦麦',
  }),
  Object.freeze({
    id: 'wand',
    label: '逗猫棒',
    description: '用逗猫棒陪麦麦玩一会儿，看看它如何追随。选择卡片还不会挥动玩具。',
    performLabel: '开始玩逗猫棒',
  }),
  Object.freeze({
    id: 'yarn',
    label: '毛线球',
    description: '让麦麦和毛线球玩一会儿，观察它的小动作。选择卡片还不会滚动毛线球。',
    performLabel: '开始玩毛线球',
  }),
])

export function isCatInteractionAction(value: unknown): value is CatInteractionAction {
  return CAT_INTERACTION_CARDS.some(card => card.id === value)
}

/** All wording comes from the fixed catalog, never from request or visitor text. */
export function getCatInteractionRequestExplanation(action: unknown): string {
  const card = CAT_INTERACTION_CARDS.find(card => card.id === action)
  if (!card) return ''
  return `点击“${card.performLabel}”只会请求“${card.label}”，不代表请求成功或互动完成；是否可用及实际完成仍以场景真实互动确认为准。`
}

/** A receipt identifies an action category, not a response to this selection/request. */
export function getCatInteractionReceiptRelation(action: unknown, receipt: unknown): string {
  const selected = CAT_INTERACTION_CARDS.find(card => card.id === action)
  if (!selected) return ''
  const confirmed = CAT_INTERACTION_CARDS.find(card => card.id === receipt)
  if (!confirmed) return '当前没有可对应的场景回执；选择卡片或点击开始都不是完成确认。'
  if (confirmed.id === selected.id) {
    return `当前回执与所选“${selected.label}”同类，只说明场景确认过该类互动，不代表本次选择或请求已成功。`
  }
  return `当前回执对应“${confirmed.label}”，不是所选“${selected.label}”的完成确认；选择或请求不会改变回执。`
}
