export type NestObjectId = 'tea' | 'curtain' | 'fire' | 'art' | 'cat' | 'yarn'

export interface NestObject {
  id: NestObjectId
  title: string
  subtitle: string
  story: string
  actionLabel: string
}

export const nestObjects: readonly NestObject[] = [
  {
    id: 'tea', title: '温热的茶杯', subtitle: '茶几上的片刻停留',
    story: '杯沿留着一小圈热气。茶叶沉下去，又被转动的水托起来。暂时没有要赶的路，捧住杯子，等窗边那块阳光慢慢移到手背上。',
    actionLabel: '去喝杯热茶',
  },
  {
    id: 'curtain', title: '窗边的帘子', subtitle: '把光放进来一点',
    story: '帘子收起时，窗台先亮了一截；放下时，布纹里还留着柔软的光。开合之间并没有大事发生，只是房间换了一种适合发呆的亮度。',
    actionLabel: '去看看窗帘',
  },
  {
    id: 'fire', title: '壁炉的余温', subtitle: '一声轻轻的噼啪',
    story: '木柴烧出细小的裂纹，火光顺着裂缝跳了一下。坐近些，衣角也沾上暖意。等这一段木头烧完，再决定要不要把手里的书多读一页。',
    actionLabel: '去添一把火',
  },
  {
    id: 'art', title: '墙上的风景', subtitle: '不用出门的远行',
    story: '木框里可以装下一片海，也可以装下一座山。换一幅画，沙发就有了新的远方。走过时停一停，看看今天愿意把目光留在哪里。',
    actionLabel: '去换幅挂画',
  },
  {
    id: 'cat', title: '麦麦的午后', subtitle: '小窝里最柔软的一角',
    story: '麦麦把前爪叠在一起，耳朵却还听着屋里的动静。手伸过去，它先闻一闻，再把额头轻轻送上来。原来被信任，有时候只需要安静地坐一会儿。',
    actionLabel: '去摸摸麦麦',
  },
  {
    id: 'yarn', title: '滚远的毛线球', subtitle: '一场很小的追逐',
    story: '毛线球滚了半圈就停住，尾巴似的线头落在地板上。麦麦伏低身子，认真等它再动一下。屋子这么小，也足够发生一场郑重其事的冒险。',
    actionLabel: '去玩毛线球',
  },
]

export function getNestObject(value: unknown): NestObject | undefined {
  return nestObjects.find((item) => item.id === value)
}
