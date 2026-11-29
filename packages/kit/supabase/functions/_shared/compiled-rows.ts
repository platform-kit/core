/*
 * THE COMPILED ROWS, apart from the files: `public.compiled` read once per isolate, with the listeners and the
 * freshness check every artefact reader shares. It imports no artefact file, so a function that needs one
 * artefact ships that one file and not the others (compiled.ts carries all four; compiled-catalog.ts the
 * catalog alone) — a function's upload is what its imports reach, and server-side bundling refuses one over
 * 5 MB (openspec: function-upload-budget).
 */
import { createClient } from 'jsr:@supabase/supabase-js@2'
import type { Database } from './database.types.ts'

export const live: Record<string, unknown> = {}
const listeners: Array<() => void> = []
/* a module that holds a value from an artefact re-derives it here, once now and after every refresh, and its
   `export let`s are live bindings, so its importers need know nothing */
export function onRefresh(fn: () => void): void { listeners.push(fn); fn() }

export async function refresh(): Promise<void> {
  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (!url || !key) return
  try {
    const db = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data, error } = await db.from('compiled').select('path, data')
    if (error) return   /* no table, no rights, no matter: the files stand */
    for (const k of Object.keys(live)) delete live[k]
    for (const r of data ?? []) if (r && r.path) live[String(r.path)] = r.data
    for (const fn of listeners) { try { fn() } catch { /* one module's derivation is not another's */ } }
  } catch { /* the files stand */ }
}

let readAt = Date.now()
let inflight: Promise<void> | null = null
await refresh()

export async function fresh(maxAgeMs = 5000): Promise<void> {
  if (Date.now() - readAt < maxAgeMs) return
  if (!inflight) inflight = refresh().finally(() => { inflight = null; readAt = Date.now() })
  await inflight
}
