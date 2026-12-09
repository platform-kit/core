/*
 * A PAGE'S ADDRESS ENDS IN A SLASH (openspec: slash-addresses). The build writes a page as <address>/index.html, and
 * every host serves that file as it is at <address>/: a file is served before any rule. At <address> without the
 * slash some hosts find no file and apply their catch-all, which serves the app's shell instead of the page. So every
 * address the site publishes — a link, the canonical, the sitemap, the address bar — is the slash form, and every
 * reader, a search engine and a link preview included, gets the page's own HTML. Whatever has no file (an address
 * made after the build, one that is no page) reaches the app through the one catch-all, and the app draws it.
 *
 * The router's own routes stay without the slash: '/pricing' is the page, '/pricing/' its address.
 *
 * Left as they are: the root; an address already ending in a slash; anything not of this site (another origin, a
 * scheme, a protocol-relative //host, an #anchor, a ?query alone); a file (a last segment with an extension); and the
 * rooms that are not pages — the backend (/v1), the share pictures (/share), the build's files (/assets, /_data,
 * /_fonts), the API shapes under /api/, and the build-only pages under /__.
 */
const NOT_PAGES = /^\/(?:v1|share|assets|api)\/|^\/_/

export function pageAddress(href: unknown): string {
  const s = typeof href === 'string' ? href : href == null ? '' : String(href)
  if (s[0] !== '/' || s[1] === '/') return s
  const cut = s.search(/[?#]/)
  const path = cut < 0 ? s : s.slice(0, cut)
  const rest = cut < 0 ? '' : s.slice(cut)
  if (path === '/' || path.endsWith('/') || NOT_PAGES.test(path)) return s
  if (/\.[A-Za-z0-9]+$/.test(path.slice(path.lastIndexOf('/') + 1))) return s
  return path + '/' + rest
}

/* every link of a piece of HTML in the slash form: what v-html draws (a document's markdown, a string's links) */
export function pageLinks(html: unknown): string {
  const s = typeof html === 'string' ? html : html == null ? '' : String(html)
  if (s.indexOf('href=') < 0) return s
  return s.replace(/(<a\b[^>]*?\shref=)(["'])([^"']*)\2/gi, (_m, head, q, href) => head + q + pageAddress(href) + q)
}
