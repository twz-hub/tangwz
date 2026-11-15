import { metadataFields, SITE_ORIGIN, type PageMetadata } from './site-metadata.ts'

export function applyMetadata(meta: PageMetadata): void {
  document.title = meta.title
  for (const [name, content] of Object.entries(metadataFields(meta))) {
    const attribute = name.startsWith('og:') ? 'property' : 'name'
    let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${name}"]`)
    if (!element) {
      element = document.createElement('meta')
      element.setAttribute(attribute, name)
      document.head.append(element)
    }
    element.content = content
  }
  let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!canonical) {
    canonical = document.createElement('link')
    canonical.rel = 'canonical'
    document.head.append(canonical)
  }
  canonical.href = SITE_ORIGIN + meta.path
}
