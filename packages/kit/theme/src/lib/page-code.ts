/* THE PAGE'S CODE BEFORE THE PAGE (openspec: static-rendering). Every page is its own chunk, drawn when its code arrives.
   Rendered on the server or taken over in the browser, a page that arrived after the rest of the app would be drawn
   after it: its markup teleported to <body> would follow the app's own overlays on one side and precede them on the
   other, and the take-over would match each to the wrong markup. So both sides fetch the page's code first, and then the
   code the page says it is drawn with (its preload option), so each page loads only what it shows. */
import { pageAt } from 'platformkit/lib/pages.js'
import { CMS, DEV, siteRouteOf } from 'platformkit/lib/router.js'
import { PAGES } from '#site/pages'

export function loadPageCode(path: string): Promise<unknown> {
  try {
    const p: any = pageAt(PAGES, path, { CMS, DEV })
    const c: any = p && (p.name === 'site-route' ? (siteRouteOf(path) || {}).component : p.component)
    /* then what the page itself says it draws with (a component's preload option: a landing page's sections) */
    const then = (comp: any) => (comp && typeof comp.preload === 'function' ? Promise.resolve(comp.preload(path)).catch(() => {}) : undefined)
    if (c && c.__asyncLoader && !c.__asyncResolved) return c.__asyncLoader().then(then).catch(() => {})
    return Promise.resolve(then(c && c.__asyncResolved ? c.__asyncResolved : c))
  } catch (e) { /* drawn as it is */ }
  return Promise.resolve()
}
