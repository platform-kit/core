/*
 * A PAGE OPEN SINCE AN EARLIER BUILD IS OFFERED A RELOAD (openspec: maintenance-mode). Every build writes
 * /build.json { build } and carries the same ID as __PK_BUILD__ (vite/index.mts). When the tab regains focus and when
 * the page navigates — at most once a minute — the page fetches /build.json without the cache; an ID that differs
 * from its own shows "This site was updated" with a Reload button. It never reloads by itself and never signs
 * anybody out: the session is in storage and survives the reload. Off in dev, where nothing is built.
 * Words: theme/src/content/ui/pages.md, site-update.
 */
import { watch } from 'vue'
import { us } from './strings.js'
import { toast } from './toast.js'

declare const __PK_BUILD__: string | undefined
export const OWN_BUILD = typeof __PK_BUILD__ === 'string' ? __PK_BUILD__ : ''
export const EVERY_MS = 60_000

export function makeBuildCheck(o: { own: string, fetch?: typeof fetch, now?: () => number, offer: () => void }) {
  let last = -Infinity
  let offered = false
  const get = o.fetch ?? ((...a) => fetch(...a))
  const now = o.now ?? (() => Date.now())
  return async function check() {
    if (offered || !o.own || now() - last < EVERY_MS) return
    last = now()
    try {
      const res = await get('/build.json', { cache: 'no-store' })
      if (!res.ok) return
      const live = String((await res.json())?.build || '')
      if (live && live !== o.own) { offered = true; o.offer() }
    } catch { /* offline, or no build.json: nothing to say */ }
  }
}

export function offerReload() {
  const L = (us('pages')['site-update'] || {}).updated || {}
  toast({ kind: 'note', title: L.title, body: L.body, dismiss: L.dismiss, ms: 0, action: { label: L.reload, run: () => location.reload() } })
}

let started = false
/* `where`: the page's address, watched for navigation (app.ts hands it the router's) */
export function initBuildCheck(where: () => unknown) {
  if (started || typeof window === 'undefined' || import.meta.env.DEV || !OWN_BUILD) return
  started = true
  const check = makeBuildCheck({ own: OWN_BUILD, offer: offerReload })
  window.addEventListener('focus', () => { check() })
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() })
  watch(where, () => { check() })
}
