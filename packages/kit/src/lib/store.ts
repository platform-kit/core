/*
 * The one place state is persisted (openspec: platform-data, the reader's state).
 *
 * Everything the app remembers — the theme, a saved session, each book's reading state, which tab was last open — is
 * kept here as JSON strings under the `dl.*` keys, in one compact copy in localStorage. Reads and writes are
 * synchronous (an engine reads its saved state the moment its module loads, and the theme is set before first paint),
 * and nothing is downloaded to make them work.
 *
 * Each key carries the time it last changed, and a deletion keeps its time, so two copies of one person's state — this
 * device's and the account's (`user_docs`, src/lib/sync.ts) — merge key by key, the later change winning, and an
 * older copy never brings back what was deleted. A guest's state, set on this device before they signed in, is newer
 * than the account's copy and survives the merge.
 *
 * Values are the JSON strings the callers already produce — string in, string out — so this is a drop-in for the
 * localStorage calls it replaced.
 */

const MIRROR_KEY = 'dl.kv'      /* {key: value} */
const TIMES_KEY = 'dl.kv.t'     /* {key: last-changed ms}; a key here but not in the mirror was deleted then */
const OLD_SNAPSHOT = 'dl.loro'  /* what an earlier store kept beside the mirror; deleted on sight */
const SHAPE = 1                 /* the format of snapshot(); a copy without it is set aside */
/* what survives a sign-out: the device's own preferences */
const KEEP_ON_RESET = ['dl.theme', 'dl.admin.fs']

type Storage = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void; key(i: number): string | null; readonly length: number }

export function createStore(ls: Storage | null, { now = () => Date.now(), delay = 120 }: { now?: () => number; delay?: number } = {}) {
  const view: Record<string, string> = Object.create(null)
  const times: Record<string, number> = Object.create(null)
  const commitFns: (() => void)[] = []
  const reconcileFns: ((keys: string[]) => void)[] = []

  const read = (k: string) => { try { return ls ? ls.getItem(k) : null } catch { return null } }
  const write = (k: string, v: string) => { try { ls && ls.setItem(k, v) } catch { /* full or private */ } }
  const remove = (k: string) => { try { ls && ls.removeItem(k) } catch { /* private */ } }

  /* ---- the copy, read now ---- */
  let lifted = false
  try {
    const raw = read(MIRROR_KEY)
    if (raw) Object.assign(view, JSON.parse(raw))
    else if (ls) {
      /* the first run of a store: lift what the app saved under its own keys, once, so a returning reader keeps their
         theme and place in every book */
      for (let i = 0; i < ls.length; i++) {
        const k = ls.key(i)
        if (!k || k === MIRROR_KEY || k === TIMES_KEY || k === OLD_SNAPSHOT) continue
        if (k.indexOf('dl.') !== 0 && k.indexOf('dl-') !== 0) continue
        const v = ls.getItem(k)
        if (v != null) { view[k] = v; lifted = true }
      }
    }
    const t = read(TIMES_KEY)
    if (t) Object.assign(times, JSON.parse(t))
  } catch { /* corrupt — start clean */ }
  /* a value with no time is older than any change made from here on */
  for (const k in view) if (!(k in times)) times[k] = 1
  remove(OLD_SNAPSHOT)

  let timer: any = null
  const persist = () => { write(MIRROR_KEY, JSON.stringify(view)); write(TIMES_KEY, JSON.stringify(times)) }
  const schedule = () => { if (!timer) timer = setTimeout(() => { timer = null; persist() }, delay) }
  const flush = () => { if (timer) { clearTimeout(timer); timer = null } persist() }
  if (lifted) persist()

  /* later than now and than the key's own last change, so two changes in one millisecond still order */
  const stamp = (k: string) => { times[k] = Math.max(now(), (times[k] || 0) + 1) }
  const committed = () => { for (const f of commitFns) { try { f() } catch { /* a listener never breaks a write */ } } }

  function get(key: string) {
    const v = view[key]
    return v === undefined || v === null ? null : v
  }
  function set(key: string, value: string | null) {
    if (value === null || value === undefined) return del(key)
    view[key] = value; stamp(key); schedule(); committed()
  }
  function del(key: string) {
    delete view[key]; stamp(key); schedule(); committed()
  }

  /* the copy the account keeps: every key, its value and its time, deletions included */
  function snapshot() {
    return JSON.stringify({ v: SHAPE, kv: view, t: times })
  }

  /* ANOTHER COPY MERGED IN, key by key, the later change winning. Answers the keys whose value changed here; a copy in
     another format (an earlier store's) changes nothing and is replaced at the next push. */
  function merge(text: string | null | undefined): string[] {
    let o: any
    try { o = typeof text === 'string' && text.trim().startsWith('{') ? JSON.parse(text) : null } catch { o = null }
    if (!o || o.v !== SHAPE || typeof o.kv !== 'object' || typeof o.t !== 'object' || !o.kv || !o.t) return []
    const changed: string[] = []
    for (const k of Object.keys(o.t)) {
      const theirs = Number(o.t[k]) || 0
      if (theirs <= (times[k] || 0)) continue
      times[k] = theirs
      const v = o.kv[k]
      if (typeof v === 'string') { if (view[k] !== v) { view[k] = v; changed.push(k) } }
      else if (k in view) { delete view[k]; changed.push(k) }
    }
    flush()
    if (changed.length) for (const f of reconcileFns) { try { f(changed) } catch { /* a listener never breaks a merge */ } }
    return changed
  }

  /* FORGET EVERYTHING — a sign-out. The times go too: the next account's copy then wins every key, and nothing deleted
     here out-votes it. The device's own preferences stay. */
  async function reset() {
    const kept: Record<string, string> = {}
    for (const k of KEEP_ON_RESET) if (view[k] != null) kept[k] = view[k]
    for (const k of Object.keys(view)) delete view[k]
    for (const k of Object.keys(times)) delete times[k]
    for (const k in kept) { view[k] = kept[k]; times[k] = 1 }
    flush()
  }

  /* told after every local change — the cloud sync (src/lib/sync.ts) pushes from here */
  function onCommit(fn: () => void) {
    commitFns.push(fn)
    return () => { const i = commitFns.indexOf(fn); if (i >= 0) commitFns.splice(i, 1) }
  }
  /* told which keys a merge changed — a module that keeps its own copy of a key re-reads it here */
  function onReconcile(fn: (keys: string[]) => void) {
    reconcileFns.push(fn)
    return () => { const i = reconcileFns.indexOf(fn); if (i >= 0) reconcileFns.splice(i, 1) }
  }

  return { get, set, del, snapshot, merge, reset, flush, onCommit, onReconcile }
}

const local = (() => { try { return typeof localStorage !== 'undefined' ? localStorage : null } catch { return null } })()
const store = createStore(local)

/* a change right before navigation is not lost to the debounce */
try {
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pagehide', store.flush)
    window.addEventListener('beforeunload', store.flush)
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') store.flush() })
  }
} catch { /* no DOM (the server render, tests) */ }

export const { get, set, del, snapshot, merge, reset, onCommit, onReconcile } = store
/* nothing to wait for: the store is ready when its module has run (kept for the callers that await it) */
export const ready = Promise.resolve()

/* a localStorage-shaped adapter, so an engine's STORE slot and any other get/set consumer can be pointed here */
export const STORE = { get, set }
