/**
 * Tangwz 主页实例配置
 * 每个主页实例一份配置（tangwzConfig / lixqConfig），组件通过 useSiteConfig() 拿当前实例。
 * couple 是两人共享的情侣空间配置；background 是全站共享的背景设置。
 */

export interface SocialItem {
  /** 图标名，见 src/components/SocialLinks.vue 中的 iconMap */
  icon: string
  name: string
  url: string
}

export interface DeviceItem {
  icon: string
  name: string
  online: boolean
  /** 补充说明，例如 "4 分钟前在线" */
  note: string
}

export interface SiteItem {
  name: string
  url: string
  /** 图标名，见 src/components/SiteList.vue 的 iconMap（白色单色品牌图标） */
  icon: string
  /** true 时不渲染为链接（占位项） */
  disabled?: boolean
}

export interface SiteFooter {
  /** 版权起始年份 */
  startYear: number
  /** 页脚附加文字 */
  extra: string
}

export interface SiteConfig {
  /** 站点名称，显示在头像下方和页脚 */
  name: string
  /** 浏览器标签页标题 */
  title: string
  /** 头像图片 URL（建议正方形），留空则显示站名首字母的渐变圆 */
  avatar: string
  /** 固定标语（一言接口失败时的兜底文案） */
  quote: string
  /** true 时从 hitokoto 一言接口随机换标语，false 时固定用上面的 quote */
  useHitokoto: boolean
  /** 天气查询城市，建议改成所在城市 */
  city: string
  /** 社交链接（改成自己的账号，不想要的直接删掉整行） */
  socials: SocialItem[]
  /**
   * 设备状态：API 不可用时的静态兜底数据（有后端时显示真实心跳）。
   * icon 字段对应 DevicePanel.vue 的 iconMap；留空数组则不显示设备状态卡。
   */
  devices: DeviceItem[]
  /** 网站磁贴：url 以 / 开头走站内路由；要加新图标先在 SiteList.vue 的 iconMap 注册 */
  sites: SiteItem[]
  footer: SiteFooter
  /** 可选音乐信息；src 仅填写 public/ 内自托管音频的根相对路径（如 /media/song.mp3），不填则仅展示信息。 */
  music?: { title: string; artist?: string; src?: string }
  /** 自行维护的公开近况，不代表实时在线状态。 */
  status?: { text: string; updatedAt?: string }
  /** 可选播客列表；src 使用 public/ 内自托管音频的根相对路径，不使用第三方播放器或外链。 */
  podcasts?: Array<{ title: string; src: string; description?: string }>
  /** 可选公开倒计时；target 使用含秒与时区的 ISO 时间，由各主页自行配置，不自动读取情侣纪念日或其他私密记录。 */
  countdown?: { title: string; target: string }
}

export const subscriptionSite = {
  name: '订阅管家',
  icon: 'cloudflare',
  url: 'https://proxy.tangwz.cn/',
} satisfies SiteItem

// ---------- Tangwz 的主页 ----------
export const tangwzConfig: SiteConfig = {
  name: 'Tangwz',
  title: 'Tangwz の主页',
  // 头像 UI 显示尺寸只有 ~96px（2x 屏 192px），用 240px WebP 就够；avatar.jpg 只留给 og:image 分享卡
  avatar: '/avatar-240.webp',
  quote: '流逝的，不止是时间，在此处，时间有另一面',
  useHitokoto: false,
  city: '北京',
  socials: [
    { icon: 'github', name: 'GitHub', url: 'https://github.com/twz-hub' },
    { icon: 'bilibili', name: 'Bilibili', url: 'https://space.bilibili.com/' },
    { icon: 'discord', name: 'Discord', url: 'https://discord.com/users/1576273704730759439' },
    { icon: 'qq', name: 'QQ', url: 'https://im.qq.com/' },
    { icon: 'mail', name: '邮箱', url: 'https://mail.qq.com/' },
    subscriptionSite,
  ],
  devices: [
    // 静态兜底：仅在 API 不可用时显示；真实状态以心跳上报为准（名称与设备令牌的设备 id 对应）
    { icon: 'desktop', name: 'Tangwz - PC', online: false, note: '等待心跳' },
    { icon: 'phone', name: 'Tangwz - Phone', online: false, note: '等待心跳' },
  ],
  sites: [
    { name: '小窝', icon: 'home', url: '/nest' },
    { name: 'Blog', icon: 'rss', url: '/blog' },
    { name: '情侣空间', icon: 'love', url: '/love' },
    { name: '想做的事', icon: 'todo', url: '/todos' },
    { name: '留言板', icon: 'chat', url: '/guestbook' },
    { name: '关于', icon: 'info', url: '/about' },
  ],
  footer: { startYear: 2026, extra: '由 Vue 构建 · 部署于 Cloudflare' },
}

// ---------- Lixq 的主页 ----------
export const lixqConfig: SiteConfig = {
  name: 'Lixq',
  title: 'Lixq の主页',
  avatar: '', // 放一张头像图进 public/ 再填地址，如 '/lixq.jpg'
  quote: '把日子过成自己喜欢的样子。',
  useHitokoto: false,
  city: '北京',
  socials: [], // Lixq 的社交链接，按需添加
  devices: [
    // 静态兜底：仅在 API 不可用时显示；真实状态以心跳上报为准
    { icon: 'desktop', name: 'Lixq - PC', online: false, note: '等待心跳' },
    { icon: 'phone', name: 'Lixq - Phone', online: false, note: '等待心跳' },
  ],
  sites: [
    { name: '小窝', icon: 'home', url: '/nest' },
    { name: '情侣空间', icon: 'love', url: '/love' },
    { name: 'Blog', icon: 'rss', url: '/blog' },
    { name: '想做的事', icon: 'todo', url: '/todos' },
    { name: '留言板', icon: 'chat', url: '/guestbook' },
    { name: '关于', icon: 'info', url: '/about' },
  ],
  footer: { startYear: 2026, extra: '由 Vue 构建 · 部署于 Cloudflare' },
}

// ---------- 情侣空间（两人共享，/love 与 /admin/love 使用） ----------
export const coupleConfig = {
  names: ['Tangwz', 'Lixq'],
  avatars: ['/avatar-240.webp', ''],
  anniversary: '2024-01-01',
  /** 每日情话按天轮换，失败不影响页面 */
  quotes: [
    '今天也是喜欢你的一天。',
    '星星都摘下来给你。',
    '你是我的例外和偏爱。',
    '想和你把日子过成诗。',
    '世界很大，我的心里只够装你。',
    '余生的每一页都写你。',
    '你笑起来，星空都失色。',
    '慢慢来，反正有你。',
  ],
}

// ---------- 博客页（/blog）配置 ----------
export const blogConfig = {
  /** 建站日期（YYYY-MM-DD），用于"运行天数"统计 */
  since: '2026-10-24',
  /** 侧栏公告 */
  notice: '欢迎来到我的小世界',
  /** 侧栏"此刻"小卡 */
  now: '正在慢慢打理这座小岛。',
}

// ---------- 全站共享背景 ----------
export const backgroundConfig = {
  /** 夜间背景视频（19:00–次日 7:00，自动播放/循环/静音），设置后优先于 bgImage；置空恢复纯渐变背景 */
  bgVideo: '/wallpaper.mp4',
  /** 与夜间视频匹配的静帧：视频加载前、减少动态或省流模式下显示 */
  bgPoster: '/wallpaper-poster.webp',
  /** 白天背景视频（7:00–19:00）；置空则白天也用 bgVideo */
  bgVideoDay: '/wallpaper-day.mp4',
  /** 与白天视频匹配的静帧 */
  bgPosterDay: '/wallpaper-day-poster.webp',
  /** 背景图 URL，留空则使用内置渐变背景 */
  bgImage: '',
}

