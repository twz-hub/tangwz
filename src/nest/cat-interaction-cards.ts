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
