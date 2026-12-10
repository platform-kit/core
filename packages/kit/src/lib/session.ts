/*
 * THE APP'S SESSION (openspec: session): who is here, asked one way everywhere.
 *
 *   useSession()                        { user, userId, status, isStale, profile, roles, face, entitlements, emailVerified, fields, refresh }
 *   defineSessionField(name, fetch)     a module's own per-person answer, kept, refreshed, cleared and shared between tabs
 *                                       under the same rules as the kit's
 *
 * Made from the machinery in ./session-core.ts with the browser's local storage, the Supabase client, and the limits the
 * site's platformkit.config.js sets under auth.session — read here through '#site', the kit's own module that carries the
 * public part of that config into the browser (build/site.mts publicSite, authOf). lib/auth.ts keeps its exports as views
 * of this, so nothing that already asks it changes.
 */
import { computed } from 'vue'
import site from '#site'
import { getSupabase } from './supabase-env.js'
import { createSession, storedUser, type FieldFetch } from './session-core.js'
export { storedUser }

export { STORAGE_KEY, storedSession, type SessionStatus, type FieldFetch } from './session-core.js'

/* the roles a profile row holds. `role` is what `roles` replaced, read as a fallback for a row the backfill has not reached */
export function rolesOf(profile: any): string[] {
  if (Array.isArray(profile && profile.roles) && profile.roles.length) return profile.roles
  return profile && profile.role && profile.role !== 'user' ? [profile.role] : []
}

const BROWSER = typeof window !== 'undefined' && typeof localStorage !== 'undefined'
const limits = (site as any).auth?.session || { maxAge: 24 * 60 * 60 * 1000, staleTime: 5 * 60 * 1000 }

export const session = createSession({
  storage: BROWSER ? localStorage : null,
  maxAge: limits.maxAge,
  staleTime: limits.staleTime,
  client: getSupabase,
  listen: BROWSER ? (fn) => { const h = (e: StorageEvent) => fn(e); window.addEventListener('storage', h); return () => window.removeEventListener('storage', h) } : undefined,
})
/* the server render is always a guest's: nothing about a person is in a written page */
if (!BROWSER) session.user.value = null

const must = ({ data, error }: any) => { if (error) throw error; return data }
/* the kit's own fields. The profile row is read by its owner only; the face comes through my_profile, which makes the
   seed of a person who chose none (a select cannot); the grants come from the ledger only the service role writes */
session.define('profile', async ({ userId, client }) => must(await (await client()).from('profiles').select('roles, role, email_verified_at, email, avatar, avatar_style, avatar_seed, avatar_options').eq('id', userId).maybeSingle()) ?? null)
session.define('face', async ({ client }) => must(await (await client()).rpc('my_profile')) ?? null)
session.define('entitlements', async ({ client }) => { const d = must(await (await client()).rpc('get_my_entitlements')); if (!d) throw new Error('no entitlements answered'); return d })

const profile = session.field<any>('profile')
const savedFace = session.field<any>('face')
const roles = computed(() => rolesOf(profile.value))
/* the face, or what the profile row says of it when my_profile could not answer */
const face = computed(() => {
  if (savedFace.value) return savedFace.value
  const p = profile.value, id = session.userId.value
  return p && id ? { id, email: p.email, avatar: p.avatar, avatar_style: p.avatar_style, avatar_seed: p.avatar_seed, avatar_options: p.avatar_options } : null
})
const entitlements = session.field<any>('entitlements')
const emailVerified = computed(() => !!(profile.value && profile.value.email_verified_at))
const user = computed(() => session.user.value || null)

export const defineSessionField = <T>(name: string, fetch: FieldFetch<T>) => session.define(name, fetch as FieldFetch)

export function useSession() {
  return {
    user,
    userId: session.userId,
    status: session.status,
    isStale: session.isStale,
    profile,
    roles,
    face,
    entitlements,
    emailVerified,
    fields: session.values,
    refresh: session.refresh,
  }
}

/* A MEMBER'S READS START WITH THE PAGE: called by the app's entry while its code is still arriving, so what is missing or
   stale for the person whose session is stored is already being fetched beside it, not after it. Nothing is shown until
   lib/auth.ts begins the session, after a written page has been taken over as the guest's. */
export function startSessionEarly() {
  if (BROWSER) session.prefetch(storedUser(localStorage)).catch(() => { /* the session asks for itself */ })
}
