/*
 * The device's state ↔ the account's copy (openspec: platform-data). For a signed-in user the store
 * (src/lib/store.ts) is mirrored to user_docs as its JSON snapshot, each key with the time it last changed.
 *
 * On sign-in: pull the account's copy and merge it — key by key, the later change winning — with whatever
 * the device already held, so a guest's state survives their first login; then push the merged copy back.
 * A copy in an earlier store's format (a Loro snapshot) merges nothing and is replaced by that push.
 * After that: push (debounced) after every local commit, pull
 * whenever the tab regains focus. On sign-out: stop; the local copy remains for
 * the guest. Every network failure is swallowed — offline, the local copy is
 * authoritative until the next commit or focus retries.
 */
import { getSupabase } from './supabase-env.js'
import { onCommit, merge, snapshot } from './store.js'

let userId: any = null
let offCommit: any = null
let pushTimer: any = null
let pulling = false
/* the sign-in pull, so whoever rebuilds state from the merged document (the
   answer rows in src/lib/records.js) can wait for it; resolved when signed out */
let pulled = Promise.resolve()
export function whenPulled() { return pulled }

async function pull() {
  if (!userId || pulling) return
  pulling = true
  try {
    const { data, error } = await (await getSupabase())
      .from('user_docs').select('snapshot').eq('user_id', userId).maybeSingle()
    if (error || !data || !data.snapshot) return
    merge(data.snapshot)
  } catch (e) { /* offline or transient */ } finally { pulling = false }
}

async function push() {
  if (!userId) return
  try {
    await (await getSupabase()).from('user_docs').upsert({ user_id: userId, snapshot: snapshot() }, { onConflict: 'user_id' })
  } catch (e) { /* offline — the next commit or focus retries */ }
}

function schedulePush() {
  if (pushTimer) clearTimeout(pushTimer)
  pushTimer = setTimeout(() => { pushTimer = null; push() }, 1500)
}
/* a final, awaited push — used right before a sign-out so nothing is left behind */
export async function pushNow() {
  if (pushTimer) { clearTimeout(pushTimer); pushTimer = null }
  await push()
}
function onFocus() { if (document.visibilityState === 'visible') pull() }

/* idempotent per user: INITIAL_SESSION and SIGNED_IN both fire for one login */
export async function attachSync(session: { user: { id: any } }) {
  const id = session && session.user && session.user.id
  if (!id || id === userId) return
  userId = id
  pulled = pull()
  await pulled
  await push()
  offCommit = onCommit(schedulePush)
  document.addEventListener('visibilitychange', onFocus)
  window.addEventListener('focus', onFocus)
}

export function detachSync() {
  userId = null
  pulled = Promise.resolve()
  if (offCommit) { offCommit(); offCommit = null }
  if (pushTimer) { clearTimeout(pushTimer); pushTimer = null }
  document.removeEventListener('visibilitychange', onFocus)
  window.removeEventListener('focus', onFocus)
}
