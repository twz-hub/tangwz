/**
 * Tangwz 主页实例配置
 * 所有需要个性化修改的内容都集中在这里：站名、问候语、社交链接、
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
  desc?: string
  /** 图标底色（CSS 颜色），缺省时按名称自动取色 */
  color?: string
  /** true 时不渲染为链接（如"博客"这种还没上线的占位项） */
  disabled?: boolean
}

export interface SearchEngine {
  name: string
  /** 搜索词会直接拼接在后面 */
  url: string
}

export const siteConfig = {
  /** 站点名称，显示在头像下方和页脚 */
  name: 'Tangwz',
  /** 浏览器标签页标题 */
  title: 'Tangwz の主页',
  /** 头像下的第一行问候语 */
  greeting: 'Hello World !',
  /** 固定标语（一言接口失败时的兜底文案） */
  quote: '流逝的，不止是时间，在此处，时间有另一面',
  /** true 时从 hitokoto 一言接口随机换标语，false 时固定用上面的 quote */
  useHitokoto: false,
  /** 天气查询城市，建议改成你所在的城市 */
  city: '北京',
  /** 背景图 URL，留空则使用内置渐变背景 */
  bgImage: '',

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
   */
  devices: [
    { icon: '💻', name: 'Desktop - PC', online: false, note: '离线 · 4 分钟前在线' },
    { icon: '📱', name: 'Android - Phone', online: false, note: '离线 · 充电中' },
  ] as DeviceItem[],

  /** 网站列表：博客是占位项，上线后把 url 填上并删掉 disabled */
  sites: [
    { name: '博客', desc: '即将上线', disabled: true },
    { name: 'GitHub', url: 'https://github.com/', desc: '代码仓库' },
    { name: 'Bilibili', url: 'https://www.bilibili.com/', desc: '视频收藏' },
    { name: 'Cloudflare', url: 'https://dash.cloudflare.com/', desc: '站点托管' },
    { name: 'Vercel', url: 'https://vercel.com/', desc: '应用部署' },
    { name: '网易云音乐', url: 'https://music.163.com/', desc: '听歌' },
  ] as SiteItem[],

  /** 搜索框可选的搜索引擎，第一个为默认 */
  searchEngines: [
    { name: '必应', url: 'https://www.bing.com/search?q=' },
    { name: '百度', url: 'https://www.baidu.com/s?wd=' },
    { name: '谷歌', url: 'https://www.google.com/search?q=' },
  ] as SearchEngine[],

  footer: {
    /** 版权起始年份 */
    startYear: 2026,
    /** 页脚附加文字 */
    extra: '由 Vue 构建 · 部署于 Cloudflare',
  },
}
