import bilibili from 'simple-icons/icons/bilibili.svg?raw'
import cloudflare from 'simple-icons/icons/cloudflare.svg?raw'
import discord from 'simple-icons/icons/discord.svg?raw'
import github from 'simple-icons/icons/github.svg?raw'
import netease from 'simple-icons/icons/neteasecloudmusic.svg?raw'
import qq from 'simple-icons/icons/qq.svg?raw'
import rss from 'simple-icons/icons/rss.svg?raw'
import vercel from 'simple-icons/icons/vercel.svg?raw'

// The package's root exports every brand in Vite dev; these trusted SVGs keep
// both development and production limited to the icons the site actually uses.
function iconPath(svg: string): string {
  const document = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const path = document.querySelector('path')?.getAttribute('d')
  if (!path || document.querySelector('parsererror')) throw new Error('Invalid bundled brand icon')
  return path
}

export const brandIcons = {
  bilibili: iconPath(bilibili),
  cloudflare: iconPath(cloudflare),
  discord: iconPath(discord),
  github: iconPath(github),
  netease: iconPath(netease),
  qq: iconPath(qq),
  rss: iconPath(rss),
  vercel: iconPath(vercel),
}
