import { pageAddress } from './address.js'

const imageOf = (image: any) => (typeof image === 'string' ? image : image && image.src) || ''

export function resolveHead({ title = '', description = '', image = '', path = null as string | null } = {}, site: any = {}, defaultImage = '') {
  const base = String(site.url || '').replace(/\/+$/, '')
  /* the page's address in its slash form: the file the build wrote is there on every host (lib/address.ts) */
  const url = path != null && base ? base + pageAddress(path) : ''
  const selectedImage = imageOf(image) || imageOf(site.image) || defaultImage
  return {
    title: title ? `${title} · ${site.name || 'Site'}` : (site.tagline ? `${site.name || 'Site'} — ${site.tagline}` : (site.name || 'Site')),
    description: (description || site.description || '').slice(0, 300),
    url,
    image: selectedImage && selectedImage.startsWith('/') && base ? base + selectedImage : selectedImage,
  }
}

export function resolveSiteHomeHead({ site, pages = [], ui = [], modules = {} }: any = {}, defaultImage = '/share/default.png') {
  const page = pages.find((entry: { route: string }) => entry.route === '/')
  if (page) {
    return resolveHead({
      title: page.seoTitle || (page.route === '/' ? '' : page.title),
      description: page.description,
      image: page.image || defaultImage,
      path: page.route || '/',
    }, site, defaultImage)
  }

  const on = (name: string) => modules[name] !== false
  const accounts = ['store', 'memberships', 'sessions', 'coaching', 'support', 'instrument', 'recommendations'].some(on)
  const docsOnly = on('docs') && !['articles', 'books', 'wiki'].some(on) && !accounts
  const index = docsOnly ? 'docs' : 'hub'
  const pagesWords = ui.find((entry: { scope: string }) => entry.scope === 'pages')
  const indexWords = pagesWords && pagesWords.groups && pagesWords.groups.seo && pagesWords.groups.seo[index]
  return resolveHead({
    title: (indexWords && indexWords.title) || '',
    description: (indexWords && indexWords.description) || '',
    path: docsOnly ? '/docs' : '/content',
  }, site, defaultImage)
}
