/*
 * CONTENT REACHES A PAGE THROUGH QUERIES (openspec: page-delivery). A content collection is data, never part of a page's
 * code: no browser module imports one. A page asks for what it shows with a query — a name, the collections it reads and
 * a pure function over them — and gets the answer, the way Nuxt Content's queryCollection and Astro's getCollection do:
 *
 *   const shelf = contentQuery('books.shelf', ['books'], ({ books }) => books.map(card))   defined once, beside its readers
 *   const { data } = useContent(shelf)                                                     in a component
 *   const list = await askContent(shelf)                                                   anywhere else
 *
 * Where the answer comes from:
 *   the server render     the query runs over the collections, and its answer is written into the page (lib/page-data.ts)
 *                         and beside it as the page's data file (build/prerender.mts), so the page is drawn and taken
 *                         over without fetching anything;
 *   the next page         the app fetches that page's data file before it swaps pages (App.vue, loadPageData), so the page
 *                         is drawn whole, never empty and then filled;
 *   anything else         the collections the query reads are fetched (each is its own file of data, never in a chunk of
 *                         code) and the query runs here; in cloud mode the live layer has put the published rows in them.
 *
 * A query's answer is the plain data its page shows (JSON: the page file carries it), so a list carries the fields its
 * cards read and never a record's whole text.
 *
 * revision is the content's own: the live layer (lib/content-live.ts) bumps it when it puts published rows in place, and
 * it is part of every query's key, so a page drawn after an edit asks again and a page on screen never changes under the
 * reader.
 */
import { computed, shallowRef, unref, type MaybeRef } from 'vue'
import { hydrate, type QueryClient } from '@tanstack/vue-query'
import { usePageQuery } from './page-data.js'
import { ROUTES } from './router.js'

export type Collections = Record<string, any>
export interface ContentQuery<A extends unknown[] = any[], R = any> {
  name: string
  reads: readonly string[]
  run: (c: Collections, ...args: A) => R
}

export const revision = shallowRef(0)

const QUERIES = new Map<string, ContentQuery>()
/* one query, named once: the name is its key in every page file, so two definitions of one name would answer for each other */
export function contentQuery<A extends unknown[], R>(name: string, reads: readonly string[], run: (c: Collections, ...args: A) => R): ContentQuery<A, R> {
  const q = { name, reads, run } as ContentQuery<A, R>
  QUERIES.set(name, q as ContentQuery)
  return q
}
export const queryNamed = (name: string) => QUERIES.get(name)

/* ---- the collections: each its own file of data (virtual:pk-content/loaders), fetched once, the same module the live layer changes ---- */
const held: Collections = {}
const pending: Record<string, Promise<any>> = {}
let loaders: Promise<Record<string, () => Promise<any>>> | null = null
// @ts-ignore the plugin's virtual module
const loadersOf = () => (loaders ||= import('virtual:pk-content/loaders').then((m: any) => m.default))
export function collection(name: string): Promise<any> {
  if (name in held) return Promise.resolve(held[name])
  return (pending[name] ||= loadersOf().then((l) => (l[name] ? l[name]() : undefined)).then((v) => {
    /* a collection a site does not have is empty, as velite leaves it */
    held[name] = v === undefined ? [] : v
    return held[name]
  }))
}
export async function collections(names: readonly string[]): Promise<Collections> {
  await Promise.all(names.map(collection))
  return held
}

/* an engine that works on whole collections (an app inside the site that scores, ranks or reads every record) awaits
   them where it is imported, as Astro's frontmatter awaits getCollection():
     const { results } = await contentOf('results')
   The module and everything that imports it wait for the files; a page carries none of it in its file. A component reads
   through a query instead (its setup must not wait). */
export async function contentOf(...names: string[]): Promise<Collections> {
  return collections(names)
}

/* ---- asking ---- */
const plain = (v: unknown) => (v === undefined ? null : v)
export const contentKey = (q: ContentQuery, args: unknown[]) => ['content', q.name, revision.value, ...args]
export async function askContent<A extends unknown[], R>(q: ContentQuery<A, R>, ...args: A): Promise<R> {
  /* an answer the page carries, or the next page's file brought, is the answer */
  const had = client?.getQueryData(contentKey(q, args))
  if (had !== undefined) return had as R
  /* then the answer the build wrote, for a query that takes no argument */
  let answer: unknown
  if (!args.length && !(q.reads.every((n) => n in held))) answer = await builtAnswer(q)
  if (answer === undefined) answer = plain(q.run(await collections(q.reads), ...args))
  /* kept, so what reads it synchronously afterwards (readContent) finds it */
  client?.setQueryData(contentKey(q, args), answer)
  return answer as R
}
/* the answer now, when every collection it reads is already here; undefined when one has to be fetched */
export function contentNow<A extends unknown[], R>(q: ContentQuery<A, R>, ...args: A): R | undefined {
  return q.reads.every((n) => n in held) ? (plain(q.run(held, ...args)) as R) : undefined
}

/* in a component: TanStack Query's answer, awaited by the server render. args may be refs or getters; the query asks
   again when one changes. While the collections are here the answer is there at once, never a moment of nothing. */
type Arg<T> = MaybeRef<T> | (() => T)
const valueOf = (a: unknown) => (typeof a === 'function' ? (a as () => unknown)() : unref(a))
export function useContent<A extends unknown[], R>(q: ContentQuery<A, R>, ...args: { [K in keyof A]: Arg<A[K]> }) {
  return useContentWhen(() => true, q, ...args)
}
/* the same, asked only while when() holds (a page with no record open asks for none) */
export function useContentWhen<A extends unknown[], R>(when: () => boolean, q: ContentQuery<A, R>, ...args: { [K in keyof A]: Arg<A[K]> }) {
  const now = () => args.map(valueOf) as A
  return usePageQuery({
    queryKey: computed(() => contentKey(q, now())),
    queryFn: () => askContent(q, ...now()),
    initialData: () => (when() ? contentNow(q, ...now()) : undefined),
    enabled: computed(when),
  }) as ReturnType<typeof usePageQuery> & { data: { value: R | undefined } }
}

/* ---- read where it is needed: the same answer, synchronously, from the query cache ----
   A helper a component calls while it renders (a shelf, a tree, a record) reads its query this way. The server holds
   every collection, so it answers at once, and the answer goes into the cache the page file is written from; the browser
   reads that same answer from the cache, filled from the page file or the next page's data file. An answer that is in
   neither is made from the collections when they are here, and otherwise they are fetched and the reader is drawn again
   when they arrive (undefined until then). */
export const arrived = shallowRef(0)
export function readContent<A extends unknown[], R>(q: ContentQuery<A, R>, ...args: A): R | undefined {
  void arrived.value
  const key = contentKey(q, args)
  const had = client?.getQueryData(key)
  if (had !== undefined) return had as R
  const now = contentNow(q, ...args)
  if (now !== undefined) { client?.setQueryData(key, now); return now }
  const key0 = key
  inflight++
  ;(args.length ? Promise.resolve(undefined) : builtAnswer(q))
    .then((b) => (b !== undefined ? client?.setQueryData(key0, b) : collections(q.reads)))
    .then(() => { arrived.value++ }, () => {})
    .finally(() => { inflight-- })
  return undefined
}

/* WHEN WHAT A PAGE READ IS HERE. A page drawn where no file carried its answers (the dev server, an address made after
   the build) reads what is missing and is drawn again when it arrives — and a page drawn from an empty list is a
   different page (the other variant of a test, the index of one course). The app holds such a page out of sight until
   every read it made, and every read the redraw made, has arrived, then shows it once (theme/src/app.ts, App.vue). */
let inflight = 0
const frame = () => new Promise<void>((r) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => r()) : setTimeout(r, 16)))
export const contentPending = () => inflight > 0
export async function contentSettled(cap = 4000): Promise<void> {
  const until = Date.now() + cap
  while (Date.now() < until) {
    await frame()
    if (inflight > 0) { await new Promise((r) => setTimeout(r, 10)); continue }
    /* nothing in flight: one more frame, so a redraw that read something new has had its chance */
    await frame()
    if (inflight === 0) return
  }
}
/* a collection whole, through the same cache: for the admin and the member's own screens, which work on every record.
   A public page asks a query that answers what it shows instead, so its file carries that and not the collection. */
export function wholeQuery(name: string): ContentQuery<[], any[]> {
  return (QUERIES.get('all.' + name) as ContentQuery<[], any[]>) || contentQuery('all.' + name, [name], (c) => (Array.isArray(c[name]) ? c[name] : c[name] ? [c[name]] : []))
}
export const entries = (name: string): any[] => readContent(wholeQuery(name)) || []

/* the server render reads every collection synchronously: all of them in hand before the first page is drawn */
export async function allCollections() {
  return collections(Object.keys(await loadersOf()))
}

/* ---- what the build answered: each query that takes no argument, once, beside the pages (build/prerender.mts) ---- */
declare const __PK_CONTENT_VERSION__: string | undefined
const BUILT_VERSION = typeof __PK_CONTENT_VERSION__ === 'string' ? __PK_CONTENT_VERSION__ : ''
const builtAsked: Record<string, Promise<unknown>> = {}
function builtAnswer(q: ContentQuery): Promise<unknown> {
  /* after a live edit the built answers are out of date; the server holds the collections themselves */
  if (revision.value || q.run.length > 1 || typeof window === 'undefined') return Promise.resolve(undefined)
  return (builtAsked[q.name] ||= fetch(dataFileOf('/q/' + q.name) + (BUILT_VERSION ? '?v=' + BUILT_VERSION : ''))
    .then((r) => (r.ok && /json/.test(r.headers.get('content-type') || '') ? r.json() : undefined)).catch(() => undefined))
}
/* the server side of it: every registered query that takes no argument, answered from every collection */
export async function builtAnswers(): Promise<Record<string, unknown>> {
  await allCollections()
  const out: Record<string, unknown> = {}
  for (const [name, q] of QUERIES) if (q.run.length <= 1) out[name] = plain(q.run(held))
  return out
}

/* one such answer by name, on request (the dev server's payloads, vite/entry-split.mts): a whole collection's query
   (all.<name>) is made when it is asked for */
export async function builtAnswerOf(name: string): Promise<unknown> {
  const q = QUERIES.get(name) || (name.startsWith('all.') ? wholeQuery(name.slice(4)) : null)
  if (!q || q.run.length > 1) return undefined
  await allCollections()
  return plain(q.run(held))
}

/* ---- the next page's data: written by the build beside the page (build/prerender.mts), fetched before it is drawn ---- */
export const dataFileOf = (route: string) => '/_data' + (route === '/' || !route ? '/index' : route.replace(/\/+$/, '')) + '.json'
let client: QueryClient | null = null
/* the app's client in the browser; on the server, the render's own (renders run one at a time) */
/* a new client is a new page (each server render has its own): every reader asks again, so a computed that read the last
   page's answer reads this one's, and the answer is written into this page's cache */
export const useClient = (c: QueryClient) => { client = c; c.setQueryDefaults(['content'], { gcTime: Infinity }); arrived.value++ }
const fetched = new Set<string>()
export async function loadPageData(route: string) {
  /* after a live edit the page's built answers are out of date: its queries ask the edited collections instead */
  /* the admin is drawn in the browser alone: no build writes its pages, so there are no answers to ask for */
  if (route === ROUTES.admin || route.startsWith(ROUTES.admin + '/')) return
  if (!client || revision.value || fetched.has(route) || typeof fetch === 'undefined') return
  fetched.add(route)
  try {
    const r = await fetch(dataFileOf(route))
    if (!r.ok || !/json/.test(r.headers.get('content-type') || '')) return
    hydrate(client, await r.json())
  } catch { /* the page's queries ask for themselves */ }
}
