/*
 * TWO-STEP SIGN-IN, against the test stack (openspec: two-factor-auth). The platform's own multi-factor sign-in is real
 * here — apps are enrolled, challenged and verified with codes this test computes from the secret, as a phone would —
 * and so is everything the kit puts round it: the policy row, where a person stands, the server functions' caller
 * check, the database's staff checks, the check before every database request for somebody who turned it on, and an
 * administrator's reset. The policy the stack had is put back, and every app this test made is removed.
 *
 *   npx platformkit test --e2e --only demo --run packages/kit/modules/two-factor/tests/two-factor-db.test.mts
 */
import { createHmac } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { requireStack, moduleOn, notHere } from '../../../build/test-stack.mjs'

const S: any = requireStack('two-factor-db')
if (!(await moduleOn('two-factor'))) { notHere('two-factor-db', 'the two-factor module is off'); process.exit(0) }
let pass = 0, fail = 0
const ok = (msg: string, cond: unknown, detail: unknown = '') => { if (cond) pass++; else { fail++; console.log('  FAIL  ' + msg + (detail ? ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 500) : '')) } }
const db: any = createClient(S.api, S.service, { auth: { persistSession: false, autoRefreshToken: false } })
console.log('\nTWO-STEP SIGN-IN\n')

/* ---- a phone, in a few lines: RFC 6238 over the base32 secret the platform hands back ---- */
function base32(s: string) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = '', out: number[] = []
  for (const c of s.replace(/=+$/, '').toUpperCase()) { const v = A.indexOf(c); if (v >= 0) bits += v.toString(2).padStart(5, '0') }
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(out)
}
function totp(secret: string, at = Date.now()) {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)))
  const h = createHmac('sha1', base32(secret)).update(counter).digest()
  const o = h[h.length - 1] & 0xf
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000)).padStart(6, '0')
}

const client = () => createClient(S.api, S.anon, { auth: { persistSession: false, autoRefreshToken: false } })
async function signIn(email: string) {
  const c = client()
  const { data, error } = await c.auth.signInWithPassword({ email, password: 'password123' })
  if (error || !data.session) throw new Error(email + ': ' + (error?.message ?? 'no session'))
  return { c, id: data.user.id, token: data.session.access_token }
}
const fn = async (name: string, token: string, body: Record<string, unknown>) => {
  const r = await fetch(`${S.functions}/${name}`, { method: 'POST', headers: { Authorization: 'Bearer ' + token, apikey: S.anon, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) })
  return { status: r.status, body: (await r.json().catch(() => null)) as any }
}
const setPolicy = async (policy: unknown) => {
  const { error } = await db.from('app_settings').upsert({ key: 'two_factor_policy', value: JSON.stringify(policy), updated_at: new Date().toISOString() }, { onConflict: 'key' })
  if (error) throw new Error('policy: ' + error.message)
  await new Promise((r) => setTimeout(r, 31000))   /* the functions read the policy at most twice a minute */
}
const appsOf = async (userId: string) => ((await db.auth.admin.mfa.listFactors({ userId })).data?.factors ?? [])
const clear = async (userId: string) => { for (const f of await appsOf(userId)) await db.auth.admin.mfa.deleteFactor({ id: f.id, userId }) }
/* turn it on for a signed-in client, as the account section does: enrol, then confirm with the first code */
async function turnOn(c: any) {
  const { data, error } = await c.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Test phone ' + Date.now() })
  if (error) throw new Error('enroll: ' + error.message)
  const v = await c.auth.mfa.challengeAndVerify({ factorId: data.id, code: totp(data.totp.secret) })
  if (v.error) throw new Error('verify: ' + v.error.message)
  return { factorId: data.id, secret: data.totp.secret as string }
}

const { data: before } = await db.from('app_settings').select('value').eq('key', 'two_factor_policy').maybeSingle()
const adminUser = await signIn('admin@example.com')
const memberUser = await signIn('member@example.com')
const coachUser = await signIn('coach@example.com')

try {
  for (const u of [adminUser, memberUser, coachUser]) await clear(u.id)

  /* ======== a site that requires it of administrators at /admin/* ======== */
  await setPolicy({ offer: 'everyone', require: [{ who: [{ role: ['admin'] }], routes: ['/admin/*'], functions: ['payouts'] }] })
  const admin1 = await signIn('admin@example.com')

  /* where they stand */
  const st = await admin1.c.rpc('two_factor_standing')
  ok('an administrator is told it is offered, and the requirement that covers them', st.data?.offered === true && st.data?.required?.[0]?.routes?.[0] === '/admin/*' && st.data?.enrolled === false, st)
  const ms = await memberUser.c.rpc('two_factor_standing')
  ok('a member is offered it, and nothing is required of them', ms.data?.offered === true && (ms.data?.required ?? []).length === 0, ms)

  /* a password alone: the staff checks refuse, a named function refuses, the rest of the site does not */
  ok('the database\'s staff check refuses a password-only session', (await admin1.c.rpc('is_admin')).data === false)
  const due1 = await fn('payouts', admin1.token, { action: 'due' })
  ok('a function the requirement names refuses it with two_factor_required', due1.status === 403 && due1.body?.code === 'two_factor_required', due1)
  const st1 = await fn('two-factor', admin1.token, { action: 'status', user: memberUser.id })
  ok('an admin function it does not name treats them as no administrator', st1.status === 403 && st1.body?.code === 'forbidden', st1)
  ok('their own data still reads: only the admin waits', !(await admin1.c.from('profiles').select('id').eq('id', admin1.id).maybeSingle()).error)

  /* the second step */
  const app = await turnOn(admin1.c)
  const { data: sess } = await admin1.c.auth.getSession()
  const aal2 = sess.session!.access_token
  ok('after the code, the staff check passes', (await admin1.c.rpc('is_admin')).data === true)
  const due2 = await fn('payouts', aal2, { action: 'due' })
  ok('and the named function serves them', due2.status === 200, due2)
  ok('and the admin functions know them again', (await fn('two-factor', aal2, { action: 'status', user: memberUser.id })).status === 200)

  /* signing in again with the password: owed everywhere now that they turned it on */
  const admin2 = await signIn('admin@example.com')
  const lvl = await admin2.c.auth.mfa.getAuthenticatorAssuranceLevel()
  ok('a new password sign-in is aal1, with aal2 to come', lvl.data?.currentLevel === 'aal1' && lvl.data?.nextLevel === 'aal2', lvl.data)
  const blocked = await admin2.c.from('profiles').select('id').eq('id', admin2.id).maybeSingle()
  ok('before the code, the database API answers nothing at all', blocked.status === 403 && /two_factor_required/.test(JSON.stringify(blocked.error)), blocked)
  ok('except where they stand, which the code screen needs', (await admin2.c.rpc('two_factor_standing')).data?.enrolled === true)
  /* a function that identifies its caller first — their own payout status, which names no requirement */
  const mine = await fn('payouts', admin2.token, { action: 'status' })
  ok('and every server function refuses them too', mine.status === 403 && mine.body?.code === 'two_factor_required', mine)
  const wrong = await admin2.c.auth.mfa.challengeAndVerify({ factorId: app.factorId, code: '000000' === totp(app.secret) ? '111111' : '000000' })
  ok('a wrong code is refused', !!wrong.error)
  const right = await admin2.c.auth.mfa.challengeAndVerify({ factorId: app.factorId, code: totp(app.secret) })
  ok('the right one passes', !right.error, right.error)
  ok('and everything reads again', !(await admin2.c.from('profiles').select('id').eq('id', admin2.id).maybeSingle()).error)

  /* ======== the reset, for a lost phone ======== */
  const memberApp = await turnOn(memberUser.c)
  ok('a member turned it on', (await appsOf(memberUser.id)).some((f: any) => f.status === 'verified'))
  const { data: s2 } = await admin2.c.auth.getSession()
  const self = await fn('two-factor', s2.session!.access_token, { action: 'reset', user: admin2.id })
  ok('nobody resets their own from People', self.status === 400 && self.body?.code === 'self', self)
  const byCoach = await fn('two-factor', coachUser.token, { action: 'reset', user: memberUser.id })
  ok('a coach cannot reset anybody', byCoach.status === 403, byCoach)
  const reset = await fn('two-factor', s2.session!.access_token, { action: 'reset', user: memberUser.id })
  ok('an administrator resets a member\'s apps', reset.status === 200 && reset.body?.removed === 1, reset)
  ok('the member\'s apps are gone', (await appsOf(memberUser.id)).length === 0)
  const { data: rec } = await db.from('two_factor_resets').select('*').eq('user_id', memberUser.id).order('at', { ascending: false }).limit(1).maybeSingle()
  ok('the reset is recorded with who did it', rec?.by === admin2.id && rec?.factors === 1, rec)
  void memberApp

  /* ======== required everywhere: a coach with no app reaches nothing until they set one up ======== */
  await setPolicy({ offer: 'nobody', require: [{ who: [{ role: ['coach', 'provider'] }], routes: [], functions: [] }] })
  const coach1 = await signIn('coach@example.com')
  const cs = await coach1.c.rpc('two_factor_standing')
  ok('required everywhere: offered, and covered with no where', cs.data?.offered === true && cs.data?.required?.[0]?.routes?.length === 0, cs)
  const cb = await coach1.c.from('profiles').select('id').eq('id', coach1.id).maybeSingle()
  ok('before setting it up, the database API answers nothing', cb.status === 403, cb)
  await turnOn(coach1.c)
  ok('after setting it up, it does', !(await coach1.c.from('profiles').select('id').eq('id', coach1.id).maybeSingle()).error)
  ok('a site offering it to nobody tells a member so', (await memberUser.c.rpc('two_factor_standing')).data?.offered === false)

  /* ======== the module's policy gone: nothing asked of anybody with no app ======== */
  await setPolicy({ offer: 'everyone', require: [] })
  const admin3 = await signIn('member@example.com')
  ok('a site requiring nothing asks nothing of somebody who has not turned it on', (await admin3.c.rpc('is_admin')).error == null && !(await admin3.c.from('profiles').select('id').eq('id', admin3.id).maybeSingle()).error)
} finally {
  for (const u of [adminUser, memberUser, coachUser]) await clear(u.id).catch(() => {})
  await db.from('two_factor_resets').delete().in('user_id', [adminUser.id, memberUser.id, coachUser.id])
  if (before) await db.from('app_settings').upsert({ key: 'two_factor_policy', value: before.value, updated_at: new Date().toISOString() }, { onConflict: 'key' })
  else await db.from('app_settings').delete().eq('key', 'two_factor_policy')
}

console.log(`   two-factor-db: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
