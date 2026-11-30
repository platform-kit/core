/*
 * TWO-STEP SIGN-IN, THE ADMINISTRATOR'S SIDE (openspec: two-factor-auth). POST { action, user }:
 *
 *   status  whether this person has two-step sign-in set up (how many apps), and their last reset
 *   reset   remove every app they set up — through the platform's own admin API, which also signs them out
 *           everywhere — and record who did it and when (two_factor_resets)
 *
 * Administrators only, and never about themselves: an administrator who has lost their phone asks another. A person
 * turns their own on and off in the browser, straight with the platform's sign-in, so nothing of that passes here.
 */
import { admin, getUser, json, preflight } from '@pk/core/lib.ts'
import { rolesOf, isAdmin } from '@pk/core/roles.ts'
import { serve } from '@pk/core/serve.ts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fail = (error: string, code: string, status = 400) => json({ error, code }, status)

async function appsOf(userId: string) {
  const { data, error } = await admin.auth.admin.mfa.listFactors({ userId })
  if (error) throw new Error(error.message)
  return (data?.factors ?? []).filter((f: { factor_type: string }) => f.factor_type === 'totp')
}

serve(async (req: Request) => {
  const pf = preflight(req); if (pf) return pf
  if (req.method !== 'POST') return fail('POST is required.', 'method', 405)
  const caller = await getUser(req)
  if (!caller) return fail('Sign in first.', 'unauthenticated', 401)
  if (!isAdmin(await rolesOf(caller.id))) return fail('Only an administrator manages somebody else\'s two-step sign-in.', 'forbidden', 403)
  let body: any = {}
  try { body = await req.json() } catch { return fail('A JSON body is required.', 'invalid_request') }
  const who = String(body.user ?? '')
  if (!UUID.test(who)) return fail('Name the person.', 'invalid_request')
  if (who === caller.id) return fail('Your own two-step sign-in is on your account page; another administrator resets it if you lose your phone.', 'self')

  if (body.action === 'status') {
    const apps = await appsOf(who).catch(() => [])
    const { data: last } = await admin.from('two_factor_resets').select('at').eq('user_id', who).order('at', { ascending: false }).limit(1).maybeSingle()
    return json({ apps: apps.filter((f: { status: string }) => f.status === 'verified').length, lastReset: last?.at ?? null })
  }
  if (body.action === 'reset') {
    let apps: Array<{ id: string }> = []
    try { apps = await appsOf(who) } catch (e: any) { return fail(String(e?.message ?? e), 'provider', 502) }
    for (const f of apps) {
      const { error } = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: who })
      if (error) return fail(error.message, 'provider', 502)
    }
    const { error } = await admin.from('two_factor_resets').insert({ user_id: who, by: caller.id, factors: apps.length })
    if (error) return fail(error.message, 'record_failed', 500)
    return json({ ok: true, removed: apps.length })
  }
  return fail('Unknown action.', 'unknown_action')
})
