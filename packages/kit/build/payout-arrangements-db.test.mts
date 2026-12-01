/*
 * HOW EACH PERSON IS PAID, against the test stack (openspec: payouts-per-person). John is paid by hand, Susie automatically
 * after her own hold, on the same site. The schedule's send (send_automatic, with the service key) sends Susie what is
 * payable and leaves John's for an administrator; an account the processor has not finished with is left until it has;
 * a refused send is kept with the reason and tried again; a second run sends nothing twice. Susie's own hold dates her
 * lines and a colleague's on the same day keep the site's. Accounts here are the mock's (acct_mock_…), which are never
 * sent to the processor, so no money moves. Everything written is removed.
 *
 *   npx platformkit test --e2e --only demo --run packages/kit/build/payout-arrangements-db.test.mts
 */
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { requireStack, moduleOn, notHere } from './test-stack.mjs'

const S: any = requireStack('payout-arrangements-db')
if (!(await moduleOn('sessions'))) { notHere('payout-arrangements-db', 'the sessions module is off'); process.exit(0) }
let pass = 0, fail = 0
const ok = (msg: string, cond: unknown, detail: unknown = '') => { if (cond) pass++; else { fail++; console.log('  FAIL  ' + msg + (detail ? ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 500) : '')) } }
const db: any = createClient(S.api, S.service, { auth: { persistSession: false, autoRefreshToken: false } })
console.log('\nHOW EACH PERSON IS PAID\n')

async function signIn(email: string) {
  const c = createClient(S.api, S.anon, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await c.auth.signInWithPassword({ email, password: 'password123' })
  if (error || !data.session) throw new Error(email + ': ' + (error?.message ?? 'no session'))
  return { id: data.user.id, token: data.session.access_token }
}
const payouts = async (bearer: string, body: Record<string, unknown>) => {
  const r = await fetch(`${S.functions}/payouts`, { method: 'POST', headers: { Authorization: 'Bearer ' + bearer, apikey: S.anon, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) })
  return { status: r.status, body: (await r.json().catch(() => null)) as any }
}
const iso = (ms: number) => new Date(ms).toISOString()
const now = Date.now(), day = 864e5

const admin = await signIn('admin@example.com')
const susie = await signIn('coach@example.com')
const john = await signIn('member2@example.com')
const people = [susie.id, john.id]
const tag = 'arr-' + randomUUID().slice(0, 8)
const made = { lines: [] as string[], rules: [] as string[], bookings: [] as string[] }
const line = async (user: string, amount: number, payableInDays: number) => {
  const { data, error } = await db.from('payout_lines').insert({ user_id: user, amount, currency: 'usd', about: tag + ' session', earned_at: iso(now - 31 * day), payable_at: iso(now + payableInDays * day) }).select('id').single()
  if (error) throw new Error('line: ' + error.message)
  made.lines.push(data.id); return data.id
}
const linesOf = async (user: string) => (await db.from('payout_lines').select('*').eq('user_id', user).like('about', tag + '%')).data ?? []
const account = (user: string, ready: boolean) => db.from('payout_accounts').upsert({ user_id: user, provider: 'stripe', account_id: 'acct_mock_' + user.replace(/-/g, '').slice(0, 16), kind: 'managed', ready, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
const { data: accountsBefore } = await db.from('payout_accounts').select('*').in('user_id', people)
const { data: arrangementsBefore } = await db.from('payout_arrangements').select('*').in('user_id', people)

try {
  await db.from('payout_arrangements').delete().in('user_id', people)

  /* ---- setting how they are paid ---- */
  const bad = await payouts(admin.token, { action: 'arrangement', user: susie.id, mode: 'automatic', holdDays: 400 })
  ok('a hold is whole days up to a year', bad.status === 400, bad)
  const self = await payouts(admin.token, { action: 'arrangement', user: admin.id, mode: 'automatic' })
  ok('nobody sets how they themselves are paid', self.status === 400 && self.body?.code === 'self', self)
  const byCoach = await payouts(susie.token, { action: 'arrangement', user: john.id, mode: 'automatic' })
  ok('only an administrator sets it', byCoach.status === 403, byCoach)
  const setS = await payouts(admin.token, { action: 'arrangement', user: susie.id, mode: 'automatic', holdDays: 7 })
  ok('Susie: automatically, held 7 days', setS.status === 200 && setS.body?.arrangement?.mode === 'automatic' && setS.body?.arrangement?.holdMinutes === 7 * 1440, setS)
  const setJ = await payouts(admin.token, { action: 'arrangement', user: john.id, mode: 'manual', holdDays: null })
  ok('John: by hand, on the site\'s hold', setJ.status === 200 && setJ.body?.arrangement?.mode === 'manual' && setJ.body?.arrangement?.holdMinutes === null, setJ)
  const own = await payouts(susie.token, { action: 'status' })
  ok('Susie\'s own page knows how she is paid', own.body?.arrangement?.mode === 'automatic' && own.body?.arrangement?.holdMinutes === 7 * 1440, own.body?.arrangement)
  const list = await payouts(admin.token, { action: 'people' })
  const inList = (id: string) => (list.body?.people ?? []).find((p: any) => p.user_id === id)
  ok('the desk lists both, owed something yet or not, with how each is paid', inList(susie.id)?.arrangement?.mode === 'automatic' && inList(john.id)?.arrangement?.mode === 'manual', list.body?.people?.length)

  /* ---- the schedule's send: Susie's goes, John's waits ---- */
  await account(susie.id, true); await account(john.id, true)
  await line(susie.id, 4500, -1); await line(john.id, 6000, -1)
  ok('the send is the schedule\'s only', (await payouts(admin.token, { action: 'send_automatic' })).status === 401)
  const run1 = await payouts(S.service, { action: 'send_automatic' })
  ok('the schedule runs', run1.status === 200, run1)
  ok('Susie, paid automatically, is sent what is payable', (await linesOf(susie.id)).every((l: any) => l.paid_at && l.payout_ref), await linesOf(susie.id))
  ok('John, paid by hand, is left payable for an administrator', (await linesOf(john.id)).every((l: any) => !l.paid_at))
  const { data: att1 } = await db.from('payout_send_attempts').select('*').eq('user_id', susie.id).order('at', { ascending: false }).limit(1).maybeSingle()
  ok('the send is kept, with what went', att1?.outcome === 'sent' && att1?.amount === 4500, att1)
  const run2 = await payouts(S.service, { action: 'send_automatic' })
  ok('a second run sends nothing twice', run2.status === 200 && (run2.body?.sent ?? 0) === 0 && (await linesOf(susie.id)).length === 1, run2)

  /* ---- an account the processor has not finished with: left, then sent ---- */
  await account(susie.id, false)
  await line(susie.id, 2500, -1)
  await payouts(S.service, { action: 'send_automatic' })
  ok('an account that is not ready is sent nothing', (await linesOf(susie.id)).some((l: any) => l.amount === 2500 && !l.paid_at))
  await account(susie.id, true)
  await payouts(S.service, { action: 'send_automatic' })
  ok('the first run after it is ready sends it', (await linesOf(susie.id)).every((l: any) => l.paid_at))

  /* ---- a refused send: kept with the reason, tried again ---- */
  await db.from('payout_accounts').update({ provider: 'not-this-provider' }).eq('user_id', susie.id)
  await line(susie.id, 1500, -1)
  await payouts(S.service, { action: 'send_automatic' })
  const { data: att2 } = await db.from('payout_send_attempts').select('*').eq('user_id', susie.id).order('at', { ascending: false }).limit(1).maybeSingle()
  ok('a refused send is kept with the reason', att2?.outcome === 'failed' && /not-this-provider|provider/.test(att2?.message ?? ''), att2)
  ok('and the line is left unpaid, claimed by nothing', (await linesOf(susie.id)).some((l: any) => l.amount === 1500 && !l.paid_at && !l.payout_ref))
  await account(susie.id, true)
  await payouts(S.service, { action: 'send_automatic' })
  ok('the next run sends it', (await linesOf(susie.id)).every((l: any) => l.paid_at))
  const last = await payouts(admin.token, { action: 'status', user: susie.id })
  ok('the desk reads the last automatic send', last.body?.lastSend?.outcome === 'sent', last.body?.lastSend)

  /* ---- a person's own hold dates their lines; a colleague's keep the site's ---- */
  const { data: delay } = await db.rpc('payout_delay')
  const type = tag + '-call'
  for (const who of people) {
    const { data: r, error } = await db.from('payout_rules').insert({ user_id: who, trigger: 'booking', booking_type: type, amount_kind: 'fixed', amount: 3000 }).select('id').single()
    if (error) throw new Error('rule: ' + error.message)
    made.rules.push(r.id)
    const uid = tag + '-' + who
    const ended = iso(now - 2 * 3600e3)
    const { error: be } = await db.from('bookings').insert({ uid, provider_id: who, type, event: type, title: 'A call', status: 'ended', start_at: iso(now - 3 * 3600e3), end_at: ended })
    if (be) throw new Error('booking: ' + be.message)
    made.bookings.push(uid)
  }
  await db.rpc('payouts_sweep')
  const swept = async (who: string) => (await db.from('payout_lines').select('payable_at, earned_at').eq('user_id', who).eq('booking_uid', tag + '-' + who).maybeSingle()).data
  const sl = await swept(susie.id), jl = await swept(john.id)
  const heldDays = (l: any) => Math.round((Date.parse(l.payable_at) - Date.parse(l.earned_at)) / day)
  ok('Susie\'s line is payable 7 days after', sl && heldDays(sl) === 7, sl)
  ok('John\'s, the same day, after the site\'s hold', jl && heldDays(jl) === Math.round(Number(delay) / 1440), { jl, delay })
  await payouts(admin.token, { action: 'arrangement', user: susie.id, mode: 'automatic', holdDays: 14 })
  ok('a changed hold leaves a line already written where it was', heldDays(await swept(susie.id)) === 7)
} finally {
  if (made.lines.length) await db.from('payout_lines').delete().in('id', made.lines)
  await db.from('payout_lines').delete().in('booking_uid', made.bookings)
  if (made.bookings.length) await db.from('bookings').delete().in('uid', made.bookings)
  if (made.rules.length) await db.from('payout_rules').delete().in('id', made.rules)
  await db.from('payout_send_attempts').delete().in('user_id', people)
  await db.from('payout_arrangements').delete().in('user_id', people)
  if (arrangementsBefore?.length) await db.from('payout_arrangements').insert(arrangementsBefore)
  await db.from('payout_accounts').delete().in('user_id', people)
  if (accountsBefore?.length) await db.from('payout_accounts').insert(accountsBefore)
}

console.log(`   payout-arrangements-db: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
