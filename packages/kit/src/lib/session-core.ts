/*
 * THE SESSION'S MACHINERY (openspec: session), with no app in it: createSession() is what src/lib/session.ts makes the
 * app's session from, and what build/session.test.mts drives with a storage and a backend of its own. Who is here, said
 * once: the signed-in user and what the kit and the modules know about them — their roles, their grants, their face —
 * with a status the page can wait on.
 *
 * A person's identity is a set of TanStack queries keyed by their id — ['identity', id, field] — on a client of its own,
 * persisted to local storage with TanStack's persister. The two paths are TanStack's:
 *
 *   - a saved answer for the person whose session the browser holds, younger than maxAge, is used at once, and refetched
 *     behind the page once it is older than staleTime; a changed answer replaces it and the page redraws.
 *   - nothing saved, an answer past maxAge, or one saved for somebody else: fetched, and the session waits for it.
 *
 * So a returning member's page is shown as soon as the app has drawn it, instead of after three reads on every page.
 * The person's id is read from the session Supabase stored, so it does not wait for an expired access token's refresh
 * either. maxAge and staleTime are the site's (platformkit.config.js, auth.session; build/site.mts authOf).
 *
 * WHAT IT IS NOT: access control. Every read and write is still decided by the database's policies; this decides what is
 * drawn. An answer older than the truth can show a button the server then refuses, until the refetch lands.
 *
 * The server render answers a guest and keeps nothing: a written page is the guest's, and the person follows as an
 * ordinary change once the browser has taken it over (theme/src/app.ts).
 */
import { computed, shallowRef, type ComputedRef, type ShallowRef } from 'vue'
import { QueryClient, QueriesObserver, hydrate, type QueryObserverResult, type QueryObserverOptions } from '@tanstack/vue-query'
import { persistQueryClientRestore, persistQueryClientSubscribe, type Persister } from '@tanstack/query-persist-client-core'
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister'

export type SessionStatus = 'loading' | 'authenticated' | 'guest'
export type FieldFetch<T = unknown> = (ctx: { userId: string; client: () => Promise<any> }) => Promise<T>
type Field = { name: string; fetch: FieldFetch }

/* what is saved: the identity queries alone, under one key. A release that saves a different shape changes SHAPE, and
   every copy saved under the old one is thrown away on load */
export const STORAGE_KEY = 'pk.session'
export const SHAPE = 'pk-session-1'
/* the session Supabase keeps (supabase-js's default key: sb-<project>-auth-token) */
const SUPABASE_KEY = /^sb-.+-auth-token$/

/* the session Supabase stored, read without Supabase: its user's id is all the saved identity needs to be used, so a
   returning member is known before Supabase has loaded or refreshed an expired access token */
export function storedSession(storage: Storage | null | undefined): any {
  if (!storage) return null
  try {
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i)
      if (!k || !SUPABASE_KEY.test(k)) continue
      const v = JSON.parse(storage.getItem(k) || 'null')
      const s = v && (v.currentSession || v)
      if (s && s.user && s.user.id) return s
    }
  } catch { /* unreadable: the session is asked for */ }
  return null
}
export const storedUser = (storage: Storage | null | undefined): any => storedSession(storage)?.user || null

export type SessionOptions = {
  storage?: Storage | null
  maxAge: number
  staleTime: number
  /* the backend's client, for a field's fetch (the browser's Supabase client) */
  client: () => Promise<any>
  now?: () => number
  /* other tabs' writes to the saved copy (window 'storage' events); off under Node */
  listen?: (fn: (e: { key: string | null; newValue: string | null }) => void) => () => void
}

export type Session = ReturnType<typeof createSession>

export function createSession(o: SessionOptions) {
  const now = o.now || Date.now
  const fields = new Map<string, Field>()
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: o.staleTime, gcTime: o.maxAge, retry: 1, refetchOnWindowFocus: true, refetchOnReconnect: true } },
  })
  const persister: Persister | null = o.storage ? createSyncStoragePersister({ storage: o.storage, key: STORAGE_KEY, throttleTime: 250 }) : null
  const isIdentity = (key: readonly unknown[]) => key[0] === 'identity'

  /* who is here; null is a guest, undefined is not yet known */
  const user: ShallowRef<any> = shallowRef(undefined)
  const userId = computed<string | null | undefined>(() => (user.value === undefined ? undefined : user.value ? String(user.value.id) : null))
  const results = shallowRef<Record<string, QueryObserverResult>>({})

  const optionsFor = (id: string, f: Field): QueryObserverOptions => ({
    queryKey: ['identity', id, f.name],
    queryFn: () => f.fetch({ userId: id, client: o.client }),
  })

  let observer: QueriesObserver | null = null
  let stop: (() => void) | null = null
  function observe() {
    stop?.(); stop = null; observer = null
    const id = userId.value
    if (!id) { results.value = {}; return }
    const list = [...fields.values()]
    observer = new QueriesObserver(queryClient, list.map((f) => optionsFor(id, f)))
    const named = (rs: QueryObserverResult[]) => Object.fromEntries(list.map((f, i) => [f.name, rs[i]]))
    results.value = named(observer.getCurrentResult())
    /* subscribing is what fetches: a missing or stale answer is asked for now, a fresh one is not */
    stop = observer.subscribe((rs) => { results.value = named(rs) })
  }

  /* the saved copy, read once before anybody is observed, so a fresh answer is used instead of fetched. TanStack drops a
     copy saved under another SHAPE or last written past maxAge; an answer older than maxAge inside a newer copy (one
     field refreshed, another not) is dropped here, and so is anybody else's */
  let restored: Promise<void> | null = null
  const restore = () => (restored ||= (async () => {
    if (!persister) return
    await persistQueryClientRestore({ queryClient, persister, maxAge: o.maxAge, buster: SHAPE }).catch(() => {})
    const cutoff = now() - o.maxAge
    for (const q of queryClient.getQueryCache().findAll({ queryKey: ['identity'] })) {
      if (q.state.dataUpdatedAt < cutoff) queryClient.removeQueries({ queryKey: q.queryKey, exact: true })
    }
    persistQueryClientSubscribe({
      queryClient, persister, buster: SHAPE,
      dehydrateOptions: { shouldDehydrateQuery: (q) => isIdentity(q.queryKey) && q.state.status === 'success' },
    })
  })())

  /* another tab wrote the saved copy: take what is newer (hydrate keeps the newer of two answers); emptied, the person left */
  const unlisten = o.listen?.((e) => {
    if (e.key !== STORAGE_KEY) return
    if (!e.newValue) { queryClient.removeQueries({ queryKey: ['identity'] }); return }
    try {
      const saved = JSON.parse(e.newValue)
      if (saved && saved.buster === SHAPE && saved.clientState) hydrate(queryClient, saved.clientState)
    } catch { /* a half-written copy: the next write follows */ }
  })

  /* the person whose session the browser holds (null: a guest). Anybody else's answers are dropped, here and saved. */
  async function begin(next: any) {
    await restore()
    const id = next && next.id ? String(next.id) : null
    queryClient.removeQueries({ predicate: (q) => isIdentity(q.queryKey) && q.queryKey[1] !== id })
    if (userId.value === id && user.value) { user.value = next; return }
    user.value = next || null
    observe()
  }

  /* the reads begun before anybody is observed — while the app's code is still arriving — with TanStack's prefetch, which
     asks only for what is missing or stale and shows nothing: the answers wait in the cache until begin() observes them,
     so a written page is still taken over as the guest's */
  async function prefetch(next: any) {
    await restore()
    const id = next && next.id ? String(next.id) : null
    if (!id) return
    await Promise.all([...fields.values()].map((f) => queryClient.prefetchQuery(optionsFor(id, f) as any))).catch(() => {})
  }

  /* signed out: nothing of them stays, in memory or saved */
  async function end() {
    user.value = null
    observe()
    queryClient.removeQueries({ queryKey: ['identity'] })
    try { await persister?.removeClient() } catch { /* storage gone */ }
  }

  function define(name: string, fetch: FieldFetch) {
    if (!/^[a-z][a-z0-9-]*$/i.test(name)) throw new Error(`defineSessionField: "${name}" is not a field name — letters, digits and dashes`)
    fields.set(name, { name, fetch })
    if (userId.value) observe()
  }

  const status = computed<SessionStatus>(() => {
    if (userId.value === undefined) return 'loading'
    if (userId.value === null) return 'guest'
    /* known once every field has answered or failed: a failed read is the absence of what it would have said */
    for (const f of fields.keys()) { const r = results.value[f]; if (!r || r.status === 'pending') return 'loading' }
    return 'authenticated'
  })
  const isStale = computed(() => Object.values(results.value).some((r) => r.isStale))
  const field = <T = any>(name: string): ComputedRef<T | undefined> => computed(() => results.value[name]?.data as T | undefined)
  const values = computed<Record<string, unknown>>(() => Object.fromEntries(Object.entries(results.value).map(([k, r]) => [k, r.data])))

  /* asks again now, whatever the age: after a purchase, a role given, a face saved */
  async function refresh(name?: string) {
    const id = userId.value
    if (!id) return
    await queryClient.refetchQueries({ queryKey: name ? ['identity', id, name] : ['identity', id], type: 'all' })
  }
  /* an answer the app already has (a profile it just saved): put in place and saved, no read */
  function set(name: string, data: unknown) {
    const id = userId.value
    if (id) queryClient.setQueryData(['identity', id, name], data)
  }

  return { queryClient, user, userId, status, isStale, values, field, define, begin, prefetch, end, refresh, set, restore, dispose: () => { stop?.(); unlisten?.() } }
}
