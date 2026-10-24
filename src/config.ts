/**
 * Tangwz 主页实例配置
 * 所有需要个性化修改的内容都集中在这里：站名、标语、社交链接、
 * 设备状态、网站列表、搜索引擎。改完保存，开发服务器会自动热更新。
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
  /** true 时不渲染为链接（如"博客"这种还没上线的占位项） */
  disabled?: boolean
}

export const siteConfig = {
  /** 站点名称，显示在头像下方和页脚 */
  name: 'Tangwz',
  /** 浏览器标签页标题 */
  title: 'Tangwz の主页',
  /** 头像图片 URL（建议正方形），留空则显示站名首字母的渐变圆 */
  avatar: '/avatar.jpg',
  /** 固定标语（一言接口失败时的兜底文案） */
  quote: '流逝的，不止是时间，在此处，时间有另一面',
  /** true 时从 hitokoto 一言接口随机换标语，false 时固定用上面的 quote */
  useHitokoto: false,
  /** 天气查询城市，建议改成你所在的城市 */
  city: '北京',
  /** 背景图 URL，留空则使用内置渐变背景 */
  bgImage: '',
  /** 背景视频 URL（自动播放/循环/静音），设置后优先于 bgImage；置空恢复纯渐变背景 */
  bgVideo: '/wallpaper.mp4',

  /** 社交链接（改成自己的账号，不想要的直接删掉整行） */
  socials: [
    { icon: 'github', name: 'GitHub', url: 'https://github.com/' },
    { icon: 'bilibili', name: 'Bilibili', url: 'https://space.bilibili.com/' },
    { icon: 'discord', name: 'Discord', url: 'https://discord.com/' },
    { icon: 'qq', name: 'QQ', url: 'https://im.qq.com/' },
    { icon: 'mail', name: '邮箱', url: 'mailto:me@example.com' },
  ] as SocialItem[],

  /**
   * 设备状态：目前是静态占位数据（参考站该项由后端实时上报）。
   * 以后接一个 Cloudflare Worker 上报心跳即可改成真实在线状态。
   * icon 字段对应 DevicePanel.vue 的 iconMap。
   */
  devices: [
    { icon: 'desktop', name: 'Desktop - PC', online: false, note: '离线 · 4 分钟前在线' },
    { icon: 'phone', name: 'Android - Phone', online: false, note: '离线 · 充电中' },
  ] as DeviceItem[],

  /** 网站列表：博客指向站内 /blog 路由；要加新图标先在 SiteList.vue 的 iconMap 注册 */
  sites: [
    { name: '博客', icon: 'rss', url: '/blog' },
    { name: 'GitHub', icon: 'github', url: 'https://github.com/' },
    { name: 'Bilibili', icon: 'bilibili', url: 'https://www.bilibili.com/' },
    { name: 'Cloudflare', icon: 'cloudflare', url: 'https://dash.cloudflare.com/' },
    { name: 'Vercel', icon: 'vercel', url: 'https://vercel.com/' },
    { name: '网易云音乐', icon: 'netease', url: 'https://music.163.com/' },
  ] as SiteItem[],

  footer: {
    /** 版权起始年份 */
    startYear: 2026,
    /** 页脚附加文字 */
    extra: '由 Vue 构建 · 部署于 Cloudflare',
  },
}
