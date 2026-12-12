import {
  VISITOR_ACHIEVEMENT_OBJECTS,
  createVisitorAchievementState,
  visitorAchievementBadges,
  type VisitorAchievementBadge,
  type VisitorAchievementObject,
  type VisitorAchievementState,
} from './visitor-achievements.ts'

export interface VisitorAchievementGoal {
  id: VisitorAchievementBadge['id']
  category: VisitorAchievementBadge['category']
  title: string
  guidance: string
  requirement: string
  conditions: readonly {
    id: VisitorAchievementObject | 'memory' | 'photo'
    label: string
    completed: boolean
  }[]
}

const objectNames: Record<VisitorAchievementObject, string> = {
  cat: '麦麦', tea: '茶杯', curtain: '窗帘', fire: '壁炉', art: '挂画', yarn: '毛线球',
}

/** Fixed authored suggestions, not completion events. Reads only the existing v1 allowlist.
 * Missing goals keep badge catalog order; no dates, identities, rewards or persistence.
 */
export function visitorAchievementGoals(state: VisitorAchievementState): VisitorAchievementGoal[] {
  const progress = state.version === 1 ? {
    version: 1 as const,
    interactions: VISITOR_ACHIEVEMENT_OBJECTS.filter(object => state.interactions.includes(object)),
    memoryWon: state.memoryWon === true,
    photoCaptured: state.photoCaptured === true,
  } : createVisitorAchievementState()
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
  // Read-only condition snapshots, never new completion flags or completion requests.
  const objectConditions = VISITOR_ACHIEVEMENT_OBJECTS.map(object => ({
    id: object,
    label: `与${objectNames[object]}实际互动`,
    completed: progress.interactions.includes(object),
  }))
  const catCondition = objectConditions[0]!
  const memoryCondition = { id: 'memory' as const, label: '完整赢得一局记忆配对', completed: progress.memoryWon }
  const photoCondition = { id: 'photo' as const, label: '成功生成一张非空场景照片', completed: progress.photoCaptured }
  const conditions: Record<VisitorAchievementBadge['id'], VisitorAchievementGoal['conditions']> = {
    'first-pet': [catCondition],
    'room-explorer': objectConditions,
    'memory-winner': [memoryCondition],
    'first-photo': [photoCondition],
    'object-collector': objectConditions,
    'visit-trifecta': [catCondition, memoryCondition, photoCondition],
  }
  return visitorAchievementBadges(progress)
    .filter(badge => !badge.unlocked)
    .map(badge => ({
      id: badge.id, category: badge.category, title: badge.title, guidance: guidance[badge.id],
      requirement: badge.id === 'room-explorer' ? '以下六种物件任选四种，不必全部完成。' : '以下条件需全部完成。',
      conditions: conditions[badge.id],
    }))
}
