/*
 * THE NEXT PAGE BEFORE IT IS ASKED FOR (openspec: page-delivery), as Nuxt's links prefetch. Every link the app would open
 * itself (router.ts, appLink) has that page's data file and code fetched ahead of the click:
 *
 *   visible       when the link scrolls into view, while the browser is idle
 *   interaction   at once when the pointer rests on it or it takes focus, before the press
 *
 * So the swap after a click usually waits on nothing (App.vue: loadPageData, then loadPageCode, each fetched once).
 * Nothing is prefetched on a connection that asks to save data or on 2G, and a link marked data-no-prefetch is left alone.
 */
import { appLink } from 'platformkit/lib/router.js'
import { loadPageData } from 'platformkit/lib/content-query.js'
import { loadPageCode } from './page-code.js'

const done = new Set<string>()
const thrifty = () => { const c = (navigator as any).connection; return !!(c && (c.saveData || /2g/.test(c.effectiveType || ''))) }
const idle = (fn: () => void) => ((window as any).requestIdleCallback ? (window as any).requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 200))

export function prefetch(path: string) {
  /* a route has no trailing slash; the address it is open at has one (openspec: slash-addresses) */
  if (done.has(path) || path === location.pathname.replace(/(.)\/+$/, '$1')) return
  done.add(path)
  /* the data first: what the page draws with (its preload) may ask the same queries */
  loadPageData(path).then(() => loadPageCode(path)).catch(() => { done.delete(path) })
}
const target = (a: Element | null) => (a && a.tagName === 'A' && !a.hasAttribute('data-no-prefetch') ? appLink(a as HTMLAnchorElement) : null)

export function startPrefetch() {
  if (typeof window === 'undefined' || thrifty()) return
  /* interaction: the pointer resting on a link, or focus reaching it */
  const eager = (e: Event) => { const p = target((e.target as Element)?.closest?.('a')); if (p) prefetch(p) }
  document.addEventListener('pointerover', eager, { passive: true })
  document.addEventListener('focusin', eager)
  /* visible: every link in view, watched as the page changes */
  if (!('IntersectionObserver' in window)) return
  const seen = new WeakSet<Element>()
  const io = new IntersectionObserver((list) => {
    for (const e of list) if (e.isIntersecting) { io.unobserve(e.target); const p = target(e.target); if (p) idle(() => prefetch(p)) }
  }, { rootMargin: '200px' })
  const watch = () => { for (const a of document.querySelectorAll('a[href^="/"]')) if (!seen.has(a)) { seen.add(a); io.observe(a) } }
  let queued = false
  new MutationObserver(() => { if (!queued) { queued = true; idle(() => { queued = false; watch() }) } }).observe(document.body, { childList: true, subtree: true })
  idle(watch)
}
