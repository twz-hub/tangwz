export type CatInteractionAction = 'pet' | 'wand' | 'yarn'
export type CatInteractionGoal = 'all' | 'quiet' | 'play'

export type CatPaperChaseNodeId = 'start' | 'window' | 'shelf' | 'porch' | 'basket' | 'cushion' | 'yarn'

export interface CatPaperChaseChoice {
  readonly id: string
  readonly label: string
  readonly next: CatPaperChaseNodeId
}

export interface CatPaperChaseNode {
  readonly id: CatPaperChaseNodeId
  readonly title: string
  readonly story: string
  readonly choices: readonly CatPaperChaseChoice[]
  readonly outcome: 'found' | 'empty' | null
}

const paperChaseNode = (node: CatPaperChaseNode): CatPaperChaseNode => Object.freeze({
  ...node,
  choices: Object.freeze(node.choices.map(choice => Object.freeze({ ...choice }))),
})

/** A small, authored branching paper chase. This graph is panel-only, not a scene interaction. */
export const CAT_PAPER_CHASE_START: CatPaperChaseNodeId = 'start'
export const CAT_PAPER_CHASE: Readonly<Record<CatPaperChaseNodeId, CatPaperChaseNode>> = Object.freeze({
  start: paperChaseNode({
    id: 'start', title: '桌边的第一张纸条',
    story: '纸条画着一颗歪歪的星星，旁边有两道轻轻的猫爪印。你想先从哪里找下一张纸条？',
    choices: [{ id: 'window', label: '看看窗边', next: 'window' }, { id: 'shelf', label: '看看书架旁', next: 'shelf' }], outcome: null,
  }),
  window: paperChaseNode({
    id: 'window', title: '窗边的蓝线',
    story: '窗台上留着一小段蓝线，纸条写着：“不在装东西的地方，在迎着风的地方。”风把纸角吹向门廊。',
    choices: [{ id: 'porch', label: '跟着风去门廊', next: 'porch' }, { id: 'basket', label: '检查窗边的篮子', next: 'basket' }], outcome: null,
  }),
  shelf: paperChaseNode({
    id: 'shelf', title: '书架旁的纸角',
    story: '书页间夹着一枚小纸角，上面写着：“找一个能让脑袋休息的地方，不必追会滚动的东西。”地上也有一团松松的线。',
    choices: [{ id: 'cushion', label: '看看靠垫下面', next: 'cushion' }, { id: 'yarn', label: '沿着毛线找', next: 'yarn' }], outcome: null,
  }),
  porch: paperChaseNode({
    id: 'porch', title: '门廊里的收尾纸条',
    story: '你在门廊找到最后一张纸条：麦麦把星星画在了纸背面，还留下一句“谢谢你认真找呀”。',
    choices: [], outcome: 'found',
  }),
  basket: paperChaseNode({
    id: 'basket', title: '篮子里的空线索',
    story: '篮子里只有一颗滚远的毛线球，没有下一张纸条。这条路暂时走不通，可以从头再找。',
    choices: [], outcome: 'empty',
  }),
  cushion: paperChaseNode({
    id: 'cushion', title: '靠垫下的收尾纸条',
    story: '靠垫下藏着最后一张纸条：麦麦把星星画在了纸背面，还留下一句“谢谢你认真找呀”。',
    choices: [], outcome: 'found',
  }),
  yarn: paperChaseNode({
    id: 'yarn', title: '毛线旁的空线索',
    story: '毛线一直滚到了纸盒边，里面没有下一张纸条。这条路暂时走不通，可以从头再找。',
    choices: [], outcome: 'empty',
  }),
})

export function getCatPaperChaseNode(value: unknown): CatPaperChaseNode | null {
  if (typeof value !== 'string' || !Object.hasOwn(CAT_PAPER_CHASE, value)) return null
  return CAT_PAPER_CHASE[value as CatPaperChaseNodeId]
}

export function getCatPaperChaseChoice(nodeId: unknown, choiceId: unknown): CatPaperChaseChoice | null {
  return getCatPaperChaseNode(nodeId)?.choices.find(choice => choice.id === choiceId) ?? null
}

export const CAT_INTERACTION_GOALS = Object.freeze([
  Object.freeze({ id: 'all', label: '自己挑选' }),
  Object.freeze({ id: 'quiet', label: '安静陪伴' }),
  Object.freeze({ id: 'play', label: '玩一会儿' }),
] as const)

export interface CatInteractionCard {
  readonly id: CatInteractionAction
  readonly label: string
  readonly description: string
  readonly performLabel: string
  readonly observation: string
}

/** Authored instructions only. Selecting or requesting an action is not completion. */
export const CAT_INTERACTION_CARDS: readonly CatInteractionCard[] = Object.freeze([
  Object.freeze({
    id: 'pet',
    label: '摸摸麦麦',
    description: '轻轻摸一摸麦麦，留意它在场景里的小反应。选择卡片还不会开始摸猫。',
    performLabel: '开始摸摸麦麦',
    observation: '近距离陪伴 · 留意摸摸后的小反应',
  }),
  Object.freeze({
    id: 'wand',
    label: '逗猫棒',
    description: '用逗猫棒陪麦麦玩一会儿，看看它如何追随。选择卡片还不会挥动玩具。',
    performLabel: '开始玩逗猫棒',
    observation: '追随玩具 · 留意麦麦怎样跟随逗猫棒',
  }),
  Object.freeze({
    id: 'yarn',
    label: '毛线球',
    description: '让麦麦和毛线球玩一会儿，观察它的小动作。选择卡片还不会滚动毛线球。',
    performLabel: '开始玩毛线球',
    observation: '毛线球玩耍 · 留意麦麦和球的小动作',
  }),
])

/** A visitor's preference filters choices only; it says nothing about the cat's state. */
export function getCatInteractionChoices(goal: unknown): readonly CatInteractionCard[] {
  if (goal === 'all') return CAT_INTERACTION_CARDS
  if (goal === 'quiet') return Object.freeze(CAT_INTERACTION_CARDS.filter(card => card.id === 'pet'))
  if (goal === 'play') return Object.freeze(CAT_INTERACTION_CARDS.filter(card => card.id !== 'pet'))
  return Object.freeze([])
}

export function isCatInteractionAction(value: unknown): value is CatInteractionAction {
  return CAT_INTERACTION_CARDS.some(card => card.id === value)
}

/** All wording comes from the fixed catalog, never from request or visitor text. */
export function getCatInteractionRequestExplanation(action: unknown): string {
  const card = CAT_INTERACTION_CARDS.find(card => card.id === action)
  if (!card) return ''
  return `点击“${card.performLabel}”只会请求“${card.label}”，不代表请求成功或互动完成；是否可用及实际完成仍以场景真实互动确认为准。`
}

export interface CatInteractionRequestGuide {
  readonly action: CatInteractionAction
  readonly label: string
  readonly canRequest: boolean
  readonly blockers: readonly string[]
  readonly readiness: string
  readonly steps: readonly string[]
}

interface CatInteractionPanelState {
  readonly visible: unknown
  readonly disabled: unknown
  readonly documentHidden: unknown
  readonly composing: unknown
}

/** Read-only panel eligibility, not a prediction of scene acceptance or completion. */
export function getCatInteractionRequestGuide(action: unknown, panelState: unknown): CatInteractionRequestGuide | null {
  const card = CAT_INTERACTION_CARDS.find(card => card.id === action)
  if (!card) return null
  const state: Partial<CatInteractionPanelState> = panelState !== null && typeof panelState === 'object' && !Array.isArray(panelState)
    ? panelState : {}
  const blockers: string[] = []
  if (state.visible !== true) blockers.push(state.visible === false ? '面板未显示。' : '面板显示状态未知。')
  if (state.disabled !== false) blockers.push(state.disabled === true ? '面板已停用。' : '面板停用状态未知。')
  if (state.documentHidden !== false) blockers.push(state.documentHidden === true ? '页面已隐藏。' : '页面可见状态未知。')
  if (state.composing !== false) blockers.push(state.composing === true ? '输入法正在组合输入。' : '输入法组合状态未知。')
  const canRequest = blockers.length === 0
  return Object.freeze({
    action: card.id,
    label: card.label,
    canRequest,
    blockers: Object.freeze(blockers),
    readiness: canRequest
      ? '本面板当前允许请求；场景仍会复核是否可用，不保证开始或完成。'
      : `本面板当前不允许请求：${blockers.join('')}恢复可用后仍须由你明确点击开始；场景仍会复核是否可用，不保证开始或完成。`,
    steps: Object.freeze([
      `阅读所选“${card.label}”说明；选择或展开步骤不会开始互动。`,
      `由你可信点击“${card.performLabel}”才发送请求；发送请求不代表成功或完成。`,
      '只有当前有效场景新的真实互动 revision 才能确认互动；已有回执不能证明下一次请求已完成。',
    ]),
  })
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

export interface CatInteractionCatalogEntry extends CatInteractionCard {
  readonly requestExplanation: string
  readonly receiptRelation: string
  readonly readiness: string
  readonly readinessLabel: string
}

/** Comparing fixed cards never selects an action or predicts scene acceptance from panel eligibility. */
export function getCatInteractionCatalog(receipt: unknown, panelState?: unknown): readonly CatInteractionCatalogEntry[] {
  return Object.freeze(CAT_INTERACTION_CARDS.map(card => {
    // Compact and detailed eligibility share the same canonical guide, never the receipt.
    const guide = getCatInteractionRequestGuide(card.id, panelState)!
    return Object.freeze({
      ...card,
      requestExplanation: getCatInteractionRequestExplanation(card.id),
      receiptRelation: getCatInteractionReceiptRelation(card.id, receipt),
      readiness: guide.readiness,
      readinessLabel: guide.canRequest ? '本面板允许请求 · 场景仍须复核' : '本面板暂不允许请求',
    })
  }))
}
