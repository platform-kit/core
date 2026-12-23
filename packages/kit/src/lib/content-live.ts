/*
 * Cloud mode's live layer: once the page is up and the browser idle (theme/src/main.ts), the rows of public.content are loaded and
 * put into the bundled collections in place — `#content`'s arrays emptied and refilled, its single records
 * reassigned key by key — so every importer of `#content`, and every list a module makes of one at import
 * time, sees the content as the editors left it a moment ago, not as the last deploy built it. A reader is
 * sent the published rows as a guest may read them (functions/reader-content); an administrator's session is
 * sent every row whole, drafts too. Each row goes
 * through the one adapter (lib/entry.js) with the shared renderer; the palette's rows are made again from
 * what was loaded, a built row keeping its vector while its words have not changed. In git mode, or when the
 * query fails or takes too long, nothing moves and the bundle stands as built — the site is never worse
 * than the last deploy. The prerendered html a crawler was served is the build's until the redeploy;
 * hydration replaces it.
 *
 *   load({ timeout }) → { rows, collections } | null      the rows into the bundle
 *   refresh()                                               when the content changed since the build, its rows fetched and held
 *   applyHeld()                                             the held rows put in place, before the next page is drawn (App.vue)
 *   revision                                                bumped by such a change; the app keys the page on it (App.vue)
 *   loaded                                                  what the last load did, for the preview and the admin
 *   previewEntry(col, name, { data, content })              a draft as the entry, made here (the dev server compiles one through velite instead)
 */
const CLOUD = import.meta.env.CONTENT_STORE === 'cloud'
import { shallowRef } from 'vue'
import site from '#site'
/* every collection, each imported by name only when rows are to be put in place, and each the same module the app
   imports, so it is changed where the app reads it (vite/entry-split.mts). Holding #content whole would put every
   collection in the chunk the app starts with (openspec: page-delivery). */
let CONTENT: any = {}
let bundleLoad: Promise<any> | null = null
export const bundle = () => (bundleLoad ||= (async () => {
  // @ts-ignore the plugin's virtual module
  const loaders: Record<string, () => Promise<any>> = (await import('virtual:pk-content/loaders')).default
  const names = Object.keys(loaders)
  const lists = await Promise.all(names.map((n) => loaders[n]()))
  CONTENT = Object.fromEntries(names.map((n, i) => [n, lists[i]]))
  return CONTENT
})())
import { loadedCorpus } from './search-index.js'
import { changedCollections } from '../../supabase/functions/_shared/content-version.js'

export const loaded = { at: null, rows: 0, collections: [], error: null as string | null, editions: false }
const SINGLE = new Set(['site', 'storefront'])

export async function load({ timeout = 8000 } = {}) {
  const rows = await fetchRows(timeout)
  return rows ? putRows(rows) : null
}

/* the published rows, or null when they cannot be had */
async function fetchRows(timeout: number, collections?: string[]): Promise<any[] | null> {
  if (!CLOUD) return null
  const { supabase, configured } = await import('./supabase.js')
  if (!configured || !supabase) return null
  let rows
  try {
    /* through reader-content, not the table: a reader is sent the published rows cut to what a guest may read
       (_shared/gate.js), an administrator every row whole for the preview; nobody else reads the table */
    const q = supabase.functions.invoke('reader-content', { body: collections ? { action: 'rows', collections } : { action: 'rows' } })
    const r: any = await Promise.race([q, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeout))])
    if (r.error) throw r.error
    rows = (r.data && r.data.rows) || []
  } catch (e: any) { loaded.error = String(e.message || e); return null }
  return rows
}

/* the rows into the collections the app reads */
async function putRows(rows: any[]) {
  const { renderer } = await import('./markdown.js')
  const { toEntry, targetOf } = await import('./entry.js')
  const { searchRows } = await import('./search-rows.js')
  /* the collections only now that there are rows to put in them */
  await bundle()
  snapshotBefore = snapshot()
  /*
   * AND THE DERIVED JSONS THAT ARE ALSO ROWS. `content/store/print.json` carries every book's set
   * editions — their pages, their quotes, their cover art, the pictures of their pages — and it is
   * derived, so it has no collection and `apply` below would never look at it.
   *
   * It had to be said out loud because the consequence was silent: a book SET in a cloud-only admin
   * wrote its editions to the row, and the store went on pricing and drawing whatever the last build
   * knew — which in cloud mode is forever. The editions existed, were quoted, were orderable, and
   * were invisible. Nothing failed anywhere.
   */
  const idx = rows.find((r: { path: string }) => r.path === 'content/store/print.json')
  if (idx) { const { setEditions } = await import('./print-index.js'); if (setEditions(idx.text)) loaded.editions = true }
  return apply(rows, { renderer, toEntry, targetOf, searchRows })
}

/* the rows into the bundle: only the collections the bundle carries move; a collection with no row at all is left as built */
export function apply(rows: string|any[], { renderer, toEntry, targetOf, searchRows }: { renderer: ({ highlight }?: any) => { parse(md: any): any; toc(md: {}|null): any[] }; toEntry: (collection: any,row: any,ctx: any) => any; targetOf: (row: any) => any; searchRows: ({ articles,wiki,docs,books,products,pages }: { articles?: never[]|undefined; wiki?: never[]|undefined; docs?: never[]|undefined; books?: never[]|undefined; products?: never[]|undefined; pages?: never[]|undefined }) => any }) {
  const R = renderer()
  const ctx = { render: (md: any) => R.parse(md), toc: (md: {}|null) => R.toc(md), bundle: CONTENT, models: CONTENT.models, fields: (site as any).fields || {} }
  /* collection → its rows, as the bundle holds them */
  const by: Record<string, any[]> = {}
  for (const row of rows) {
    const target = targetOf(row)
    if (!target || !(target in CONTENT)) continue
    const entry = toEntry(target, row, ctx)
    if (!entry) continue
    if (entry.published === false) continue
    ;(by[target] = by[target] || []).push(entry)
  }
  /* a companion goes with its book, as velite's prepare says */
  if (by.companions && by.books) { const live = new Set(by.books.map((b: { slug: any }) => b.slug)); by.companions = by.companions.filter((c: { book: unknown }) => live.has(c.book)) }
  for (const [target, list] of Object.entries(by)) {
    const cur = (CONTENT as any)[target]
    if (SINGLE.has(target) || (cur && !Array.isArray(cur))) { for (const k of Object.keys(cur)) delete cur[k]; Object.assign(cur, (list as any)[0]); continue }
    if (!Array.isArray(cur)) continue
    /* the strings: the theme's scopes stay as built, a site's file replaces its scope (a file removed in cloud mode keeps its words until the deploy) */
    if (target === 'ui') { for (const e of list) { const i = cur.findIndex((u) => u && u.scope === e.scope); if (i >= 0) cur.splice(i, 1, e); else cur.push(e) } continue }
    cur.length = 0; cur.push(...list)
  }
  /* the palette's rows again from what is live; a built row keeps its vector while its words are the same */
  /* only what has already been fetched: with no index in hand there is nothing of its to rewrite */
  const SEARCH = loadedCorpus()
  if (Array.isArray(SEARCH) && (by.articles || by.wiki || by.docs || by.books || by.products)) {
    const was = new Map(SEARCH.map((r) => [r.kind + ':' + r.id, r]))
    const next = searchRows({ articles: CONTENT.articles, wiki: CONTENT.wiki, docs: CONTENT.docs, books: CONTENT.books, products: CONTENT.products })
    for (const r of next) { const w = was.get(r.kind + ':' + r.id); if (w && w.text === r.text && w.vec) r.vec = w.vec }
    SEARCH.length = 0; SEARCH.push(...next)
  }
  Object.assign(loaded, { at: new Date().toISOString(), rows: rows.length, collections: Object.keys(by), error: null })
  return { rows: rows.length, collections: Object.keys(by) }
}

/* THE LIVE ROWS AFTER THE PAGE, NEVER UNDER IT (openspec: page-delivery). The app has started from the built content, which
   is what the page shows. When the content has changed since the build, the rows are fetched and held, and put in place
   just before the next page is drawn (applyHeld, awaited by the app when it swaps pages): the page on screen never changes
   under the reader, and every page they open after it is the edited one. The route list of the site's own pages is made
   again with them. */
import { revision } from './content-query.js'
export { revision }
let heldRows: any[] | null = null
export async function applyHeld() {
  if (!heldRows) return
  const rows = heldRows
  heldRows = null
  const r = await putRows(rows)
  if (!r || snapshot() === snapshotBefore) return
  /* the interface strings are registered per scope (lib/strings.ts): edited ones are put there too */
  if (r.collections.includes('ui')) { const { setSiteScopes } = await import('./strings.js'); setSiteScopes(CONTENT.ui || []) }
  if (r.collections.includes('pages')) {
    const { PAGE_ROUTES } = await import('./router.js')
    PAGE_ROUTES.clear(); for (const p of (CONTENT as any).pages || []) PAGE_ROUTES.add(p.route || '/')
  }
  revision.value++
}
// Replaced at build time with the version of the content the pages were built from.
declare const __PK_CONTENT_VERSION__: string | undefined
const BUILT_VERSION: string = typeof __PK_CONTENT_VERSION__ === 'string' ? __PK_CONTENT_VERSION__ : ''
/* and each collection's, so only the collections that changed are fetched */
declare const __PK_CONTENT_COLLECTIONS__: Record<string, string> | undefined
const BUILT_COLLECTIONS: Record<string, string> = typeof __PK_CONTENT_COLLECTIONS__ === 'object' && __PK_CONTENT_COLLECTIONS__ ? __PK_CONTENT_COLLECTIONS__ : {}
/* whether a session is stored, read without the network (the supabase client keeps it under sb-<project>-auth-token) */
const signedIn = async () => { try { return Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k)) } catch { return false } }
let snapshotBefore = ''
const snapshot = () => { try { return JSON.stringify(Object.keys(CONTENT).filter((k) => k !== 'default').map((k) => (CONTENT as any)[k])) } catch { return '' } }
/* the one refresh of this page view, so a page that found nothing waits on it rather than asking again */
let refreshing: Promise<{ held: number } | null> | null = null
export function refresh(opts: { timeout?: number } = {}) { return (refreshing ||= refreshNow(opts)) }
/* A PAGE THAT FOUND NOTHING (a form, a record or an address the build did not have) takes the live rows at once: nothing on
   it can change under the reader, and a record published since the build — a form written through the API a moment ago — is
   then shown at its own address on the first visit, not only on the next page. */
/* `holds` says which row would be the missing thing: rows that hold nothing for this page are left for the next page, as ever */
/* raised when such a page put rows in place: the app resolves its address again (App.vue), as an ordinary swap need not */
export const found = shallowRef(0)
export async function showMissing(holds: (row: any) => boolean) {
  if (!CLOUD || typeof window === 'undefined') return
  try { await refresh(); if (!heldRows || !heldRows.some(holds)) return; const was = revision.value; await applyHeld(); if (revision.value !== was) found.value++ } catch { /* the page as built */ }
}
async function refreshNow(opts: { timeout?: number } = {}) {
  if (!CLOUD) return null
  /* the content as built is the content now: one small answer, and no rows (_shared/content-version.ts). A signed-in
     administrator is sent every row, drafts too, for the preview, and always loads them. */
  let only: string[] | undefined
  if (BUILT_VERSION && !(await signedIn())) {
    try {
      const { supabase } = await import('./supabase.js')
      const r: any = await supabase!.functions.invoke('reader-content', { body: { action: 'version' } })
      if (!r.error && r.data && r.data.version === BUILT_VERSION) return null
      /* a collection removed whole sends no rows and is left as built until the next deploy, as before */
      if (!r.error && r.data) { const list = changedCollections(BUILT_COLLECTIONS, r.data.collections); only = list?.length ? list : undefined }
    } catch { /* unanswered: the rows say */ }
  }
  const rows = await fetchRows(opts.timeout ?? 15000, only)
  if (!rows) return null
  heldRows = rows
  /* what putting them in place needs, fetched now so the next page waits on nothing */
  bundle(); import('./markdown.js'); import('./entry.js'); import('./search-rows.js')
  return { held: rows.length }
}

/* the admin's live preview in cloud mode: the draft through the same adapter, in the browser, no round trip */
export async function previewEntry(col: any, name: any, { data, content }: any) {
  await bundle()
  const { renderer } = await import('./markdown.js')
  const { toEntry, pathOf } = await import('./entry.js')
  const R = renderer()
  const ctx = { render: (md: any) => R.parse(md), toc: (md: {}|null) => R.toc(md), bundle: CONTENT, models: CONTENT.models, fields: (site as any).fields || {} }
  const path = pathOf(col, name || 'preview')
  const entry = toEntry(col, { path, collection: col, slug: name || 'preview', data: data || {}, body: content || '', text: content || '' }, ctx)
  return entry ? { entry } : { issues: [{ path: '', message: 'nothing to preview' }] }
}
