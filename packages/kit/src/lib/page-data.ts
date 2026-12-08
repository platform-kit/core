/*
 * THE PAGE'S DATA (openspec: page-delivery). A page asks for what it shows through TanStack Query: a query names the
 * data and how to fetch it. The server render waits for every query a page starts, and the build writes what they
 * answered into the page file (<script id="pk-data">); the browser starts its client from that, so taking the page over
 * fetches nothing and draws what the HTML already shows. A query whose answer is not in the page is fetched when the
 * page is opened, and kept for the next visit to it.
 *
 *   makeQueryClient()          one per app in the browser, one per render on the server
 *   pageData(client)           what a render's queries answered, for the page file (entry-server.ts)
 *   startFromPage(client)      the browser's client filled from the page file, before the app takes the page over (app.ts)
 *   usePageQuery(options)      useQuery, awaited by the server render
 */
import { onServerPrefetch, unref } from 'vue'
import { QueryClient, dehydrate, hydrate, useQuery } from '@tanstack/vue-query'

export const PAGE_DATA_ID = 'pk-data'

export function makeQueryClient() {
  /* a page's data does not go stale by itself: a published edit is put in place by the live layer (lib/content-live.ts),
     which keys the queries again; a focus or a reconnect refetches nothing */
  return new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, gcTime: 30 * 60 * 1000, refetchOnWindowFocus: false, refetchOnReconnect: false, retry: 1 } } })
}

/* what the render's queries answered, as JSON safe inside a <script> element */
export function pageData(client: QueryClient): string {
  const state = dehydrate(client)
  if (!state.queries.length) return ''
  return JSON.stringify(state).replace(/</g, "\\u003c")
}

export function startFromPage(client: QueryClient) {
  try {
    const el = typeof document !== 'undefined' ? document.getElementById(PAGE_DATA_ID) : null
    if (el && el.textContent) hydrate(client, JSON.parse(el.textContent))
  } catch (e) { /* a page without its data fetches it */ }
}

/* useQuery, and on the server the render waits for it, so its answer is in the page */
export function usePageQuery(options: Parameters<typeof useQuery>[0]) {
  const q = useQuery(options as any)
  onServerPrefetch(async () => { if (unref((options as any).enabled) === false) return; await q.suspense() })
  return q
}

/*
 * WHAT A PAGE SHOWS, AWAITED. `const q = await pageQuery({ queryKey, queryFn })` in a component's setup: the server
 * renders with the answer, the browser takes it from the page's payload or asks for it, and the page (App.vue,
 * <Suspense>) is not shown until it is here — never drawn from nothing and then again. A query that is off answers at once.
 */
export async function pageQuery(options: Parameters<typeof useQuery>[0]) {
  const q = useQuery(options as any)
  if (unref((options as any).enabled) !== false) await q.suspense().catch(() => {})
  return q
}

/* each page resolved (App.vue): the tests and the first mount wait on it */
let resolvedOnce: () => void
export const firstPage = new Promise<void>((r) => { resolvedOnce = r })
export const pageResolved = () => resolvedOnce()

/*
 * A COMPONENT'S OWN FIRST LOAD, AWAITED. A screen that loads what it shows with its own function (a member's orders, a
 * dashboard's figures) awaits it at the end of its setup — `await firstLoad(load)` — instead of calling it once mounted:
 * the page (App.vue, <Suspense>) is shown with the answer in place, never empty and then filled. The server renders
 * without it, as before (these are a signed-in reader's own screens, which a written page never carries).
 */
export async function firstLoad(load: () => unknown) {
  if (typeof window === 'undefined') return
  try { await load() } catch { /* the screen's own error state shows */ }
}
