import { lixqConfig, tangwzConfig } from '../config.ts'
import { canonicalUrl, metadataFields, SITE_ORIGIN, type PageMetadata } from './site-metadata.ts'

const STRUCTURED_DATA_ID = 'site-structured-data'
const ARTICLE_META_FIELDS = ['author', 'article:author', 'article:published_time', 'article:modified_time', 'keywords']
const WEBSITE_ID = `${SITE_ORIGIN}/#website`

const PEOPLE = [
  { name: tangwzConfig.name, slug: 'tangwz' },
  { name: lixqConfig.name, slug: 'lixq' },
] as const

type SchemaObject = Record<string, unknown>

function websiteSchema(): SchemaObject {
  return {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    name: 'Tangwz & Lixq',
    url: `${SITE_ORIGIN}/`,
  }
}

function personSchema(name: string): SchemaObject {
  const known = PEOPLE.find((person) => person.name === name || person.slug === name)
  return {
    '@type': 'Person',
    ...(known ? { '@id': `${SITE_ORIGIN}/#person-${known.slug}`, url: `${SITE_ORIGIN}/${known.slug}` } : {}),
    name: known?.name ?? name,
  }
}

function breadcrumbSchema(meta: PageMetadata, canonical: string): SchemaObject | null {
  const path = new URL(canonical).pathname
  if (path === '/') return null

  const items: { name: string; url: string }[] = [{ name: 'Home', url: `${SITE_ORIGIN}/` }]
  if (meta.type === 'article') {
    items.push({ name: 'Blog', url: `${SITE_ORIGIN}/blog` })
    items.push({ name: meta.articleTitle ?? 'Blog', url: canonical })
  } else {
    items.push({ name: meta.title, url: canonical })
  }
  return {
    '@type': 'BreadcrumbList',
    '@id': `${canonical}#breadcrumb`,
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  }
}

function structuredData(meta: PageMetadata): SchemaObject | null {
  if (meta.noindex || meta.status !== 200 || (meta.type === 'article' && !meta.publishedArticle)) return null

  const url = canonicalUrl(meta.path)
  const isArticle = meta.type === 'article'
  const breadcrumb = breadcrumbSchema(meta, url)
  const data: SchemaObject = {
    '@context': 'https://schema.org',
    '@type': isArticle ? 'BlogPosting' : 'WebPage',
    '@id': isArticle ? `${url}#article` : `${url}#webpage`,
    name: isArticle ? meta.articleTitle ?? meta.title : meta.title,
    description: meta.description,
    url,
    isPartOf: websiteSchema(),
    ...(breadcrumb ? { breadcrumb } : {}),
  }
  if (isArticle) {
    data.headline = meta.articleTitle ?? meta.title
    data.mainEntityOfPage = { '@type': 'WebPage', '@id': `${url}#webpage` }
    if (meta.author) data.author = personSchema(meta.author)
    if (meta.datePublished) data.datePublished = meta.datePublished
    if (meta.dateModified) data.dateModified = meta.dateModified
    if (meta.keywords?.length) data.keywords = [...meta.keywords]
  } else {
    const person = PEOPLE.find((entry) => `/${entry.slug}` === new URL(url).pathname)
    if (person) data.mainEntity = personSchema(person.name)
    if (url === `${SITE_ORIGIN}/` || new URL(url).pathname === '/about') {
      data.about = PEOPLE.map((entry) => personSchema(entry.name))
    }
  }
  return data
}

function serializeStructuredData(value: SchemaObject): string {
  const serialized = JSON.stringify(value) ?? '{}'
  return [...serialized].map((character) => {
    const code = character.charCodeAt(0)
    if (character === '<') return '\\u003c'
    if (character === '>') return '\\u003e'
    if (character === '&') return '\\u0026'
    if (code === 0x2028) return '\\u2028'
    if (code === 0x2029) return '\\u2029'
    return character
  }).join('')
}

function structuredDataScripts(): HTMLScriptElement[] {
  const all = document.head.querySelectorAll?.<HTMLScriptElement>(`script#${STRUCTURED_DATA_ID}`)
  if (all) return [...all]
  const existing = document.head.querySelector<HTMLScriptElement>(`script#${STRUCTURED_DATA_ID}[type="application/ld+json"]`)
  return existing ? [existing] : []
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

  const scripts = structuredDataScripts()
  const schema = structuredData(meta)
  if (!schema) {
    for (const script of scripts) script.remove()
    return
  }

  let script = scripts.shift()
  if (!script) {
    script = document.createElement('script')
    script.id = STRUCTURED_DATA_ID
    document.head.append(script)
  }
  script.type = 'application/ld+json'
  script.textContent = serializeStructuredData(schema)
  for (const duplicate of scripts) duplicate.remove()
}
