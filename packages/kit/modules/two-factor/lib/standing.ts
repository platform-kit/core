/*
 * WHERE THE PERSON SIGNED IN STANDS WITH TWO-STEP SIGN-IN, in the browser (openspec: two-factor-auth). One read of
 * the site's policy for them (two_factor_standing: is it offered, which requirements cover them, have they turned it
 * on) and the platform's own word on this session (its assurance level: aal1 after a password, aal2 after a code),
 * kept fresh as the session changes. The gate, the account section and the code screen all read this.
 *
 * Setting up, confirming, entering a code and removing an app go straight to the platform's multi-factor sign-in:
 * the kit keeps no secret and checks no code of its own.
 */
import { ref, computed, watch } from 'vue'
import { configured, getSupabase } from 'platformkit/lib/supabase-env.js'
import { session } from 'platformkit/lib/auth.js'
import { requirementsOf, routeRequired, type Requirement } from '../../../supabase/functions/_shared/two-factor.js'

export type Standing = { offered: boolean; required: Requirement[]; enrolled: boolean }
export type App = { id: string; name: string; status: 'verified' | 'unverified'; created_at: string }

export const standing = ref<Standing | null>(null)
export const level = ref<{ current: 'aal1' | 'aal2' | null; next: 'aal1' | 'aal2' | null }>({ current: null, next: null })
export const apps = ref<App[]>([])
export const loaded = ref(false)

/* this session has passed the second step */
export const passed = computed(() => level.value.current === 'aal2')
/* it is owed on every page: they turned it on, or a requirement covers them everywhere */
export const owedEverywhere = computed(() => !!standing.value && !passed.value
  && (standing.value.enrolled || level.value.next === 'aal2' || standing.value.required.some((r) => !r.routes.length && !r.functions.length)))
/* is it owed on this page */
export const owedOn = (path: string) => !!standing.value && !passed.value && (owedEverywhere.value || routeRequired(standing.value.required, path))
/* covered by some requirement, so it may not be removed */
export const required = computed(() => !!standing.value && standing.value.required.length > 0)

let reading: Promise<void> | null = null
export function refresh() {
  if (!configured || !session.value) { standing.value = null; apps.value = []; level.value = { current: null, next: null }; loaded.value = configured; return Promise.resolve() }
  reading = (async () => {
    const [s, l, f] = await Promise.all([
      (await getSupabase()).rpc('two_factor_standing'),
      (await getSupabase()).auth.mfa.getAuthenticatorAssuranceLevel(),
      (await getSupabase()).auth.mfa.listFactors(),
    ])
    const raw: any = s.data || {}
    standing.value = s.error ? null : { offered: !!raw.offered, required: requirementsOf(raw.required), enrolled: !!raw.enrolled }
    level.value = { current: (l.data?.currentLevel as any) ?? null, next: (l.data?.nextLevel as any) ?? null }
    /* every authenticator app, confirmed or not: the platform's `totp` list holds only the confirmed ones, and a setup somebody
       walked away from must be found to be cleared */
    apps.value = ((f.data?.all ?? []) as any[]).filter((x) => x.factor_type === 'totp').map((x) => ({ id: x.id, name: x.friendly_name || '', status: x.status, created_at: x.created_at }))
    loaded.value = true
  })().catch(() => { loaded.value = true })
  return reading
}
/* a new session, a refreshed token (after a code it is aal2), signing out: read again */
watch(() => [session.value?.user?.id ?? null, session.value?.access_token ?? null], () => { refresh() }, { immediate: true })

export const verifiedApps = computed(() => apps.value.filter((a) => a.status === 'verified'))

/* SETTING UP AN APP: the platform makes an unconfirmed one and hands back the code to scan and the key to type. An
   unconfirmed one left over from an abandoned setup is removed first, so they never pile up against the limit. */
export async function startSetup(name: string) {
  await refresh()
  for (const a of apps.value.filter((x) => x.status === 'unverified')) await (await getSupabase()).auth.mfa.unenroll({ factorId: a.id }).catch(() => {})
  /* a name is unique among a person's apps: a second "Backup" is "Backup 2" */
  const taken = new Set(apps.value.filter((x) => x.status === 'verified').map((x) => x.name))
  let friendly = name, n = 1
  while (taken.has(friendly)) friendly = `${name} ${++n}`
  const { data, error } = await (await getSupabase()).auth.mfa.enroll({ factorType: 'totp', friendlyName: friendly })
  if (error) throw error
  return { factorId: data.id, qr: (data as any).totp.qr_code as string, secret: (data as any).totp.secret as string, uri: (data as any).totp.uri as string }
}
/* confirming it with a first code: the session becomes aal2 and the person's other sessions are signed out */
export async function confirmSetup(factorId: string, code: string) {
  const { error } = await (await getSupabase()).auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\s+/g, '') })
  if (error) throw error
  await refresh()
}
/* a code from any of their apps: each confirmed app is tried in turn, so a backup app's code works as well */
export async function enterCode(code: string) {
  const clean = code.replace(/\s+/g, '')
  let last: any = null
  for (const a of verifiedApps.value) {
    const { error } = await (await getSupabase()).auth.mfa.challengeAndVerify({ factorId: a.id, code: clean })
    if (!error) { await refresh(); return }
    last = error
  }
  throw last || new Error('no app')
}
/* removing an app: the platform asks for a session that has passed the second step */
export async function removeApp(factorId: string) {
  const { error } = await (await getSupabase()).auth.mfa.unenroll({ factorId })
  if (error) throw error
  await (await getSupabase()).auth.refreshSession()
  await refresh()
}
