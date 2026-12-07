/* THE PAGE'S CODE BEFORE THE PAGE (openspec: static-rendering). Every page is its own chunk, drawn when its code arrives.
   Rendered on the server or taken over in the browser, a page that arrived after the rest of the app would be drawn
   after it: its markup teleported to <body> would follow the app's own overlays on one side and precede them on the
   other, and the take-over would match each to the wrong markup. So both sides fetch the page's code first. */
import { pageAt } from 'platformkit/lib/pages.js'
import { CMS, DEV, siteRouteOf } from 'platformkit/lib/router.js'
import { PAGES } from '#site/pages'

export function loadPageCode(path: string): Promise<unknown> {
  try {
    const p: any = pageAt(PAGES, path, { CMS, DEV })
    const c: any = p && (p.name === 'site-route' ? (siteRouteOf(path) || {}).component : p.component)
    if (c && c.__asyncLoader && !c.__asyncResolved) return c.__asyncLoader().catch(() => {})
  } catch (e) { /* drawn as it is */ }
  return Promise.resolve()
}
