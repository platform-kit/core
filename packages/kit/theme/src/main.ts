import { get as stored } from 'platformkit/lib/store.js'
import { startBugCapture } from './lib/posthog-capture.js'

{
  /* WHERE THE HOST HAS NO REWRITE, the site's shell answers the path (it answers every path) and
     forwards it before anything loads — the same rooms as deploy/_redirects, in one list. Each room
     is stripped exactly as the host's rule strips it, so the function sees the product's own path
     and knows nothing of the prefix. A pixel cannot come back through here, so it is written
     against the function's own address. */
  const at = window.location.pathname, q = window.location.search
  const fns = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '')
  const ROOMS = [
    ['/api/content', 'content'],
    ['/api/media', 'images'],
    ['/api/desk', 'support-api'],
    ['/api/scheduling', 'scheduling-api'],
    ['/api/forms', 'forms-api'],
    ['/api/events', 'ingest'],
    ['/api/store', 'storefront-api'],

    /* the app's own backend, which has no room: the whole function name follows */
    ['/v1', ''],
  ]
  /* the store's alias: Shopify's client discards a path on its storeDomain and asks at the top of
     /api whatever it is given, so those paths reach the same door as the room does */
  const SHOP = /^\/api\/[^/]+\/graphql(\.json)?$|^\/api\/carts\/[a-f0-9]+$/
  if (fns) {
    /* the widget's script is a file of the build, at a second address where a snippet's baseUrl looks */
    if (at === '/api/desk/packs/js/sdk.js') window.location.replace('/packs/js/sdk.js' + q)
    else if (SHOP.test(at)) window.location.replace(`${fns}/functions/v1/storefront-api${at}${q}`)
    else for (const [room, fn] of ROOMS) {
      if (at !== room && !at.startsWith(room + '/')) continue
      const rest = at.slice(room.length)
      window.location.replace(`${fns}/functions/v1/${fn}${fn ? rest : rest.replace(/^\//, '')}${q}`)
      break
    }
  }
}
/* the stored choice wins; nothing stored means follow the system. Read straight
   from the local store so the theme is set before first paint, no flash */
try {
  const saved = stored('dl.theme')
  if (saved === 'dark' || saved === 'light') document.documentElement.dataset.theme = saved
} catch (e) { /* private mode */ }
startBugCapture()
/* THE APP AT ONCE. It starts from the content it was built with, which is what the page's HTML shows, so taking the page
   over waits on nothing. In cloud mode (CONTENT_STORE=cloud) the live rows follow once the page has loaded and the
   browser is idle; an edit made since the build is fetched then and put in place before the next page is drawn, never
   under the page on screen (lib/content-live.ts). */
import { refresh as refreshContent } from 'platformkit/lib/content-live.js'
/* a member's own reads begin now, beside the app's code, not after it (lib/session.ts) */
import { startSessionEarly } from 'platformkit/lib/session.js'
startSessionEarly()
await import('./app.js')
/* the backend client is fetched while the browser is idle, so the first page that reads from it does not wait for its
   download (openspec: page-delivery); a page shows without it, and a guest's page asks it nothing */
import { configured as backendConfigured, getSupabase } from 'platformkit/lib/supabase-env.js'
{
  const idleWork = () => { refreshContent(); if (backendConfigured) getSupabase().catch(() => { /* loaded on first use */ }) }
  const later = () => { const w: any = window; if (w.requestIdleCallback) w.requestIdleCallback(idleWork, { timeout: 3000 }); else setTimeout(idleWork, 200) }
  if (document.readyState === 'complete') later(); else window.addEventListener('load', later, { once: true })
}
