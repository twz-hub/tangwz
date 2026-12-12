import { canonicalUrl, metadataFields, SITE_ORIGIN, type PageMetadata } from './site-metadata.ts'

const STRUCTURED_DATA_ID = 'site-structured-data'
const ARTICLE_META_FIELDS = ['author', 'article:author', 'article:published_time', 'article:modified_time']

function structuredData(meta: PageMetadata): Record<string, unknown> | null {
  if (meta.noindex || meta.status !== 200 || (meta.type === 'article' && !meta.publishedArticle)) return null

  const url = canonicalUrl(meta.path)
  const isArticle = meta.type === 'article'
  const data: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': isArticle ? 'BlogPosting' : 'WebPage',
    name: meta.title,
    description: meta.description,
    url,
  }
  if (isArticle) {
    data.headline = meta.title
    data.image = `${SITE_ORIGIN}/avatar.jpg`
    data.mainEntityOfPage = { '@type': 'WebPage', '@id': url }
    if (meta.author) data.author = { '@type': 'Person', name: meta.author }
    if (meta.datePublished) data.datePublished = meta.datePublished
    if (meta.dateModified) data.dateModified = meta.dateModified
  }
  return data
}

function serializeStructuredData(value: Record<string, unknown>): string {
  return [...JSON.stringify(value)].map((character) => {
    if (character === '<') return '\\u003c'
    if (character === '>') return '\\u003e'
    if (character === '&') return '\\u0026'
    if (character.charCodeAt(0) === 0x2028) return '\\u2028'
    if (character.charCodeAt(0) === 0x2029) return '\\u2029'
    return character
  }).join('')
}

export function applyMetadata(meta: PageMetadata): void {
  document.title = meta.title
  const fields = metadataFields(meta)
  for (const [name, content] of Object.entries(fields)) {
    const attribute = name.startsWith('og:') || name.startsWith('article:') ? 'property' : 'name'
    let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${name}"]`)
    if (!element) {
      element = document.createElement('meta')
      element.setAttribute(attribute, name)
      document.head.append(element)
    }
    element.content = content
  }

  for (const name of ARTICLE_META_FIELDS) {
    const attribute = name.startsWith('article:') ? 'property' : 'name'
    if (Object.hasOwn(fields, name)) continue
    document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${name}"]`)?.remove()
  }

  let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!canonical) {
    canonical = document.createElement('link')
    canonical.rel = 'canonical'
    document.head.append(canonical)
  }
  canonical.href = canonicalUrl(meta.path)

  const schema = structuredData(meta)
  let script = document.head.querySelector<HTMLScriptElement>(`script#${STRUCTURED_DATA_ID}[type="application/ld+json"]`)
  if (!schema) {
    script?.remove()
    return
  }
  if (!script) {
    script = document.createElement('script')
    script.id = STRUCTURED_DATA_ID
    script.type = 'application/ld+json'
    document.head.append(script)
  }
  script.textContent = serializeStructuredData(schema)
}
