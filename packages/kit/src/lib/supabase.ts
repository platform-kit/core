/*
 * The one Supabase client. Reads the public URL + anon key that Vite inlines from
 * VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY — in dev these point at the local
 * stack (`supabase start`), in a production build at the real project. The anon
 * key is public by design; every privilege boundary is enforced by RLS and the
 * service role on the server, never by this client.
 *
 * `configured` is false when the env is absent (e.g. a build with no backend),
 * so callers can degrade to the anonymous, local-only app instead of throwing.
 */
import { createClient, navigatorLock } from '@supabase/supabase-js'
import type { Database } from '../../supabase/functions/_shared/database.types.ts'

export const url = import.meta.env.VITE_SUPABASE_URL || ''
const key = import.meta.env.VITE_SUPABASE_ANON_KEY || ''

export const configured = Boolean(url && key)

/*
 * THE SESSION'S LOCK, WITH AN END. supabase-js guards the stored session with a lock shared by every tab of the site
 * (navigator.locks) and waits for it with no limit. A browser freezes a tab in the background and the frozen tab keeps
 * the lock it held, so a page opened beside one sat on getSession() forever: no session, the header waiting for who
 * is here, a member drawn as a guest until a reload. The wait now ends after three seconds (a tab really refreshing holds it well under one) and the read goes ahead
 * without the lock; two tabs refreshing at once fall inside the server's refresh-token reuse interval.
 */
const LOCK_WAIT_MS = 3000
/* once a wait has run out the lock is taken to be orphaned: for the next minute it is used only when it is free at
   once, so every read after the first is not made to wait its own three seconds */
let lockStuckUntil = 0
const sessionLock = async <R>(name: string, acquireTimeout: number, fn: () => Promise<R>): Promise<R> => {
  if (typeof navigator === 'undefined' || !navigator.locks) return fn()
  const wait = Date.now() < lockStuckUntil ? 0 : acquireTimeout < 0 ? LOCK_WAIT_MS : acquireTimeout
  try { return await navigatorLock(name, wait, fn) }
  /* the browser ends a wait with an AbortError (the signal navigatorLock aborts); a lock that is not free at once
     with supabase's own timeout error */
  catch (e: any) {
    if (!(e && (e.isAcquireTimeout || e.name === 'AbortError'))) throw e
    lockStuckUntil = Date.now() + 60000
    return fn()
  }
}

export const supabase = configured
  ? createClient<Database>(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, lock: sessionLock },
    })
  : null

/* The functions on the site's own domain. VITE_PUBLIC_FUNCTIONS_URL (https://example.com/v1,
   which the host rewrites to the project's functions/v1) makes every function call go there —
   same origin, so no CORS preflight either — instead of the supabase.co address; off by default,
   since only production has the rewrite. supabase-js builds its functions client from a field
   it sets once at construction; this points that field elsewhere. The functions themselves are
   told the same address as PUBLIC_FUNCTIONS_URL, for the links they write into emails. */
export const publicFunctionsUrl = (import.meta.env.VITE_PUBLIC_FUNCTIONS_URL || '').replace(/\/+$/, '')
// @ts-expect-error TS2445: supabase-js keeps the field protected; pointing it at the public address is the point of this line
if (supabase && publicFunctionsUrl) supabase.functionsUrl = new URL(publicFunctionsUrl)

/*
 * WHERE THE FUNCTIONS ARE, for the few callers that cannot use `supabase.functions.invoke`.
 *
 * `invoke` is the right way to call one and almost everything does. It cannot be used when the
 * answer is a STREAM that must be read as it arrives — it resolves the whole body — so the voice
 * reads its audio from here instead. Written once, because deriving it at a call site is how one
 * of them ends up relative and silently hits the dev server instead (a 404 that looks like a
 * missing bot rather than a missing host, which cost an hour).
 */
export const functionsBase = () =>
  publicFunctionsUrl || `${(import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '')}/functions/v1`
