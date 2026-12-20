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
 *   pageQuery(options)         a reader's own query, awaited at most GRACE_MS in the browser
 *   askOnce(key, ask)          a question of the backend, asked once while the build writes pages and shared by them all
 *   firstLoad(load)            a screen's own load, awaited at most GRACE_MS; returns whether it is still pending
 */
import { getCurrentInstance, onServerPrefetch, unref, ref, type Ref } from 'vue'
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
 * A PAGE NEVER WAITS ON A READER'S OWN DATA (openspec: page-delivery). What the build wrote is drawn at once; what
 * belongs to the signed-in reader (their courses, orders, a member panel) is waited for at most GRACE_MS. An answer in
 * by then is drawn with the page, once; a later one fills the space its part holds with a placeholder (q.isPending,
 * or the pending ref firstLoad returns), so a slow backend never holds the page in front after a click.
 */
export const GRACE_MS = 300
const grace = () => new Promise<void>((r) => setTimeout(r, GRACE_MS))
/*
 * A READER'S QUERY STARTED BEFORE THE CLICK. A page's `preload` (lib/page-code.ts, run when a link to it is prefetched)
 * may start the reader queries its setup will ask, with the same options it passes to pageQuery: by the press their
 * answers are usually in, and the page draws them without waiting. The browser's client is set by the app (app.ts).
 */
let browserClient: QueryClient | null = null
export const setPageClient = (client: QueryClient) => { browserClient = client }
/* started, never waited on: the swap awaits a page's preload (lib/page-code.ts), and a reader's data may not hold it */
export function prefetchReader(options: Parameters<typeof useQuery>[0]): void {
  if (!browserClient) return
  browserClient.prefetchQuery({ staleTime: READER_FRESH_MS, ...(options as any) }).catch(() => {})
}

/*
 * THE BACKEND, WHILE THE BUILD WRITES PAGES. The pages are written one after another, for nobody signed in, so a
 * question several of them ask has one answer: askOnce asks it once and every page shares it. And the wait has an end.
 * A question not answered within SERVER_WAIT.ms leaves its page written with the placeholder the part already has, and
 * the browser asks when the page is opened; after SERVER_WAIT.misses in a row the build stops asking and says so. An
 * answer already in is still drawn. In the browser askOnce asks every time.
 */
export const SERVER_WAIT = { ms: 20_000, misses: 3 }
const onServer = () => typeof window === 'undefined'
const answers = new Map<string, Promise<any>>()
let missed = 0, gaveUp = false

async function serverWait(p: Promise<unknown>) {
  let timer: any
  const how = await Promise.race([
    p.then(() => 'in', () => 'failed'),
    new Promise<string>((r) => { timer = setTimeout(() => r('late'), gaveUp ? 0 : SERVER_WAIT.ms) }),
  ])
  clearTimeout(timer)
  if (how === 'in') { missed = 0; return }
  if (gaveUp || ++missed < SERVER_WAIT.misses) return
  gaveUp = true
  console.warn(`the backend left ${missed} pages in a row without an answer (${SERVER_WAIT.ms / 1000}s each at most): the rest are written without asking, and the browser asks when one is opened`)
}

export function askOnce<T>(key: string, ask: () => Promise<T>): Promise<T> {
  if (!onServer()) return ask()
  const had = answers.get(key)
  if (had) return had
  if (gaveUp) return new Promise<T>(() => {})
  const a = ask()
  answers.set(key, a)
  a.catch(() => { answers.delete(key) })   /* a failure is not an answer: the next page asks again */
  return a
}

/* a promise a page's setup waits on: at most SERVER_WAIT on the server, at most GRACE_MS in the browser */
export async function briefly(p: Promise<unknown>) {
  if (onServer()) { await serverWait(p); return }
  await Promise.race([p.catch(() => {}), grace()])
}
/* a reader's answer seen in this visit is drawn at once on a return, and asked again behind the page after this long */
const READER_FRESH_MS = 30_000

/*
 * WHAT A PAGE SHOWS OF THE READER'S, AWAITED BRIEFLY. `const q = await pageQuery({ queryKey, queryFn })` in a component's
 * setup: the server renders with the answer; the browser draws an answer it already has at once (and refreshes it
 * behind when it is older than READER_FRESH_MS), else waits for it at most GRACE_MS, and the part shows its
 * placeholder while q.isPending. A query that is off answers at once.
 */
export async function pageQuery(options: Parameters<typeof useQuery>[0]) {
  if (onServer() && gaveUp) options = { ...(options as any), enabled: false }
  const q = useQuery({ staleTime: READER_FRESH_MS, ...(options as any) })
  if (unref((options as any).enabled) === false) return q
  if (onServer()) { await serverWait(q.suspense()); return q }
  if (q.data.value !== undefined) return q
  await Promise.race([q.suspense().catch(() => {}), grace()])
  return q
}

/* each page resolved (App.vue): the tests and the first mount wait on it */
let resolvedOnce: () => void
export const firstPage = new Promise<void>((r) => { resolvedOnce = r })
export const pageResolved = () => resolvedOnce()

/*
 * A COMPONENT'S OWN FIRST LOAD, AWAITED BRIEFLY. A screen that loads what it shows with its own function (a member's
 * orders, a dashboard's figures) starts it at the end of its setup — `const pending = await firstLoad(load)` — and waits
 * for it at most GRACE_MS: an answer in by then is drawn with the page, once; otherwise the page is shown and the screen
 * holds its space with a placeholder while `pending` is true. The server renders without it, as before (these are a
 * signed-in reader's own screens, which a written page never carries).
 *
 * A screen the page was written with is already in front of the reader, so taking it over waits for the whole load: its
 * written markup stays as it is meanwhile, and is never swapped for a placeholder.
 */
/* called in a component's setup: is this component being taken over from written markup, rather than drawn new */
export const takingOver = () => typeof window !== 'undefined' && !!getCurrentInstance()?.vnode.el
export async function firstLoad(load: () => unknown): Promise<Ref<boolean>> {
  const pending = ref(false)
  if (typeof window === 'undefined') return pending
  pending.value = true
  const written = takingOver()
  /* started now, not on the next tick: a load that marks its screen as loading has done so before anything is drawn */
  let started: Promise<unknown>
  try { started = Promise.resolve(load()) } catch (e) { started = Promise.reject(e) }
  const done = started.catch(() => { /* the screen's own error state shows */ }).finally(() => { pending.value = false })
  await (written ? done : Promise.race([done, grace()]))
  return pending
}
