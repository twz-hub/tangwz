import {
  VISITOR_ACHIEVEMENT_OBJECTS,
  createVisitorAchievementState,
  visitorAchievementBadges,
  type VisitorAchievementBadge,
  type VisitorAchievementCategory,
  type VisitorAchievementObject,
  type VisitorAchievementState,
} from './visitor-achievements.ts'

export interface VisitorAchievementSnapshot {
  id: VisitorAchievementBadge['id']
  category: VisitorAchievementBadge['category']
  title: string
  unlocked: boolean
  requirement: string
  conditionSummary: string
  remainingSummary: string
  remainingConditions: VisitorAchievementSnapshot['conditions']
  conditions: readonly {
    id: VisitorAchievementObject | 'memory' | 'photo'
    label: string
    completed: boolean
  }[]
}

export interface VisitorAchievementGoal extends Omit<VisitorAchievementSnapshot, 'unlocked'> {
  guidance: string
}

const objectNames: Record<VisitorAchievementObject, string> = {
  cat: '麦麦', tea: '茶杯', curtain: '窗帘', fire: '壁炉', art: '挂画', yarn: '毛线球',
}

function guideProgress(state: VisitorAchievementState): VisitorAchievementState {
  return state?.version === 1 && Array.isArray(state.interactions) ? {
    version: 1,
    interactions: VISITOR_ACHIEVEMENT_OBJECTS.filter(object => state.interactions.includes(object)),
    memoryWon: state.memoryWon === true,
    photoCaptured: state.photoCaptured === true,
  } : createVisitorAchievementState()
}

function conditionCounts(id: VisitorAchievementBadge['id'], conditions: VisitorAchievementSnapshot['conditions']) {
  const recorded = conditions.filter(condition => condition.completed).length
  const required = id === 'room-explorer' ? 4 : conditions.length
  return { recorded, required, remaining: Math.max(0, required - recorded) }
}

/** Shared, read-only v1 condition snapshots for earned badges and pending goals. */
function conditionSnapshots(progress: VisitorAchievementState): VisitorAchievementSnapshot[] {
  const objectConditions = VISITOR_ACHIEVEMENT_OBJECTS.map(object => ({
    id: object,
    label: `与${objectNames[object]}实际互动`,
    completed: progress.interactions.includes(object),
  }))
  const catCondition = objectConditions[0]!
  const memoryCondition = { id: 'memory' as const, label: '完整赢得一局记忆配对', completed: progress.memoryWon }
  const photoCondition = { id: 'photo' as const, label: '成功生成一张非空场景照片', completed: progress.photoCaptured }
  const conditions: Record<VisitorAchievementBadge['id'], VisitorAchievementSnapshot['conditions']> = {
    'first-pet': [catCondition],
    'room-explorer': objectConditions,
    'memory-winner': [memoryCondition],
    'first-photo': [photoCondition],
    'object-collector': objectConditions,
    'visit-trifecta': [catCondition, memoryCondition, photoCondition],
  }
  return visitorAchievementBadges(progress).map(badge => {
    const badgeConditions = conditions[badge.id]
    const { recorded, required, remaining } = conditionCounts(badge.id, badgeConditions)
    return {
      id: badge.id,
      category: badge.category,
      title: badge.title,
      unlocked: badge.unlocked,
      requirement: badge.id === 'room-explorer' ? '以下六种物件任选四种，不必全部完成。' : '以下条件需全部完成。',
      conditionSummary: badge.id === 'room-explorer'
        ? `六种物件任选四种：已记录 ${recorded} 种，门槛 ${required} 种；还需 ${remaining} 种。`
        : `条件共 ${required} 项，已记录 ${recorded} 项；还需 ${remaining} 项。`,
      remainingSummary: remaining === 0
        ? '没有尚需完成的必需条件。'
        : badge.id === 'room-explorer'
          ? `还需任选 ${remaining} 种；以下为尚未记录的可选物件，六种物件任选四种，不必全部完成。`
          : `尚需完成以下全部 ${remaining} 项条件。`,
      remainingConditions: remaining === 0 ? [] : badgeConditions.filter(condition => !condition.completed),
      conditions: badgeConditions,
    }
  })
}

export type VisitorAchievementGoalOrder = 'catalog' | 'closest'

/** Only pending goals are sorted. Equal remaining counts retain catalog order. */
export function visitorAchievementGoals(
  state: VisitorAchievementState,
  category: 'all' | VisitorAchievementCategory = 'all',
  order: VisitorAchievementGoalOrder = 'catalog',
): VisitorAchievementGoal[] {
  const progress = guideProgress(state)
  const missingObjects = VISITOR_ACHIEVEMENT_OBJECTS.filter(object => !progress.interactions.includes(object))
  const missingActivities = [
    progress.interactions.includes('cat') ? '' : '在场景中实际摸麦麦',
    progress.memoryWon ? '' : '完整赢得一局记忆配对（顺序游戏不计入）',
    progress.photoCaptured ? '' : '成功生成一张非空场景照片（仅打开相机不计入）',
  ].filter(Boolean)
  const guidance: Record<VisitorAchievementBadge['id'], string> = {
    'first-pet': '在场景中实际完成一次摸麦麦；只查看介绍或点击菜单不计入。',
    'room-explorer': `再与 ${Math.max(0, 4 - progress.interactions.length)} 种不同物件实际互动，可选：${missingObjects.map(object => objectNames[object]).join('、')}。重复同一种不累加。`,
    'memory-winner': '完整赢得一局记忆配对；开始游戏、离开游戏或完成顺序游戏都不计入。',
    'first-photo': '在拍照模式中成功生成一张非空场景照片；仅打开相机或拍摄失败不计入，不需要下载照片。',
    'object-collector': `还需分别实际互动：${missingObjects.map(object => objectNames[object]).join('、')}。查看物件图鉴不计入。`,
    'visit-trifecta': `还需：${missingActivities.join('；')}。不必在同一次探访完成。`,
  }
  const pending = conditionSnapshots(progress)
    .filter(snapshot => !snapshot.unlocked && (category === 'all' || snapshot.category === category))
  if (order === 'closest') {
    // The explorer can have three options left but need only one of them.
    const remaining = (goal: VisitorAchievementSnapshot) => conditionCounts(goal.id, goal.conditions).remaining
    pending.sort((a, b) => remaining(a) - remaining(b))
  }
  return pending.map(({ unlocked: _unlocked, ...goal }) => ({ ...goal, guidance: guidance[goal.id] }))
}

/** Summarizes the same snapshots as the cards; browsing never creates progress. */
export function visitorAchievementCategorySummary(
  snapshots: readonly VisitorAchievementSnapshot[],
  category: 'all' | VisitorAchievementCategory = 'all',
) {
  const filtered = snapshots.filter(snapshot => category === 'all' || snapshot.category === category)
  const earned = filtered.filter(snapshot => snapshot.unlocked).length
  const pending = filtered.length - earned
  const explorer = filtered.find(snapshot => snapshot.id === 'room-explorer')
  return {
    total: filtered.length,
    earned,
    pending,
    completionSummary: category === 'all'
      ? pending ? '全部分类仍有待完成徽章。' : '本机徽章已全部获得。'
      : `${pending ? '当前分类仍有待完成徽章。' : '当前分类徽章已全部获得。'}分类完成不等于全部徽章完成。`,
    explorationSummary: explorer
      ? `${explorer.conditionSummary}${explorer.unlocked
        ? `尚未记录的 ${explorer.conditions.filter(condition => !condition.completed).length} 种对“小窝探访者”均为可选，不必全部完成。`
        : explorer.remainingSummary}“小窝六景”另按其全部条件判断。`
      : null,
  }
}

/** Local-record snapshots are informational only, not evidence of time, identity, or visit. */
export function visitorAchievementSnapshots(state: VisitorAchievementState): VisitorAchievementSnapshot[] {
  return conditionSnapshots(guideProgress(state))
}
