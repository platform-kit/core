/*
 * WHAT A PAGE NEEDS TO KNOW ABOUT THE BACKEND BEFORE IT HAS THE CLIENT. The Supabase client (supabase-js, its auth,
 * realtime and storage parts) is a large module, and a page shows and is taken over without it: a guest's page asks
 * the backend nothing before it is up, and a member's reads begin while the app downloads (session.ts, startSessionEarly). So the
 * client is its own chunk, loaded on first use through getSupabase(), and the settings every caller reads first —
 * whether there is a backend, where its functions are — live here, with nothing heavy imported.
 */
import type { supabase as Client } from './supabase.js'

export const url = import.meta.env.VITE_SUPABASE_URL || ''
export const configured = Boolean(url && import.meta.env.VITE_SUPABASE_ANON_KEY)

/* The functions on the site's own domain (supabase.ts: the client points its functions there too). */
export const publicFunctionsUrl = (import.meta.env.VITE_PUBLIC_FUNCTIONS_URL || '').replace(/\/+$/, '')

/* WHERE THE FUNCTIONS ARE, for the few callers that cannot use `supabase.functions.invoke` (supabase.ts). */
export const functionsBase = () =>
  publicFunctionsUrl || `${(import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '')}/functions/v1`

type Supabase = NonNullable<typeof Client>
let loading: Promise<Supabase> | null = null
/* The client, loaded once. Call it only where `configured` is true: without a backend there is no client. */
export const getSupabase = (): Promise<Supabase> => (loading ||= import('./supabase.js').then((m) => m.supabase as Supabase))
