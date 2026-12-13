import spriteUrl from './brand-icons.svg?url&no-inline'

// Same-origin, content-hashed SVG symbols keep path data out of JavaScript.
// The symbol shapes are copied unchanged from the installed simple-icons package.
export const brandIcons = Object.fromEntries(
  ['bilibili', 'cloudflare', 'discord', 'github', 'netease', 'qq', 'rss', 'vercel']
    .map(name => [name, `${spriteUrl}#${name}`]),
) as Record<string, string>
