/*
 * CONVERSIONS TO META, against the served functions and the test stack (openspec: meta-conversion-tracking,
 * tracking-consent). Meta is the mock (META_MOCK=1 on every end-to-end run's functions), so nothing is sent; everything on
 * this side is real: the ingest door keeping the answer and the match data, the Tracking settings (the token write-only),
 * the queue filled from the conversions a module records, the send and its retries, an opt-out stopping what was queued,
 * and match data gone after seven days or once sent. The settings the stack had are put back.
 *
 *   npx platformkit test --e2e --only demo --run packages/kit/modules/social-publishing/tests/meta-conversions-db.test.mts
 */
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { requireStack, moduleOn, notHere } from '../../../build/test-stack.mjs'

const S: any = requireStack('meta-conversions-db')
if (!(await moduleOn('social-publishing'))) { notHere('meta-conversions-db', 'the social-publishing module is off'); process.exit(0) }
let pass = 0, fail = 0
const ok = (msg: string, cond: unknown, detail: unknown = '') => { if (cond) pass++; else { fail++; console.log('  FAIL  ' + msg + (detail ? ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 500) : '')) } }
const db: any = createClient(S.api, S.service, { auth: { persistSession: false, autoRefreshToken: false } })
console.log('\nCONVERSIONS TO META\n')

const signIn = async (email: string) => {
  const sb = createClient(S.api, S.anon, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await sb.auth.signInWithPassword({ email, password: 'password123' })
  if (error || !data.session) throw new Error(email + ': ' + (error?.message ?? 'no session'))
  return { token: data.session.access_token, id: data.user.id }
}
const fn = async (name: string, bearer: string, body: Record<string, unknown>, headers: Record<string, string> = {}) => {
  const r = await fetch(`${S.functions}/${name}`, { method: 'POST', headers: { Authorization: 'Bearer ' + bearer, apikey: S.anon, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) })
  return { status: r.status, body: (await r.json().catch(() => null)) as any }
}
const conv = (bearer: string, action: string, fields: Record<string, unknown> = {}) => fn('social-conversions', bearer, { action, ...fields })
const consent = (bearer: string, c: Record<string, unknown>) => fn('ingest', bearer, { batch: [], consent: c }, { 'User-Agent': 'Mozilla/5.0 (Macintosh) conversions-test', 'X-Forwarded-For': '203.0.113.7' })
const queueOf = async (key: string) => (await db.from('social_conversion_queue').select('*').eq('event_key', key)).data ?? []
const send = () => conv(S.service, 'send')
const buy = async (user: string, amount = 4900) => {
  const id = randomUUID()
  const { error } = await db.from('purchases').insert({ id, user_id: user, amount_total: amount, currency: 'usd', status: 'paid', sku: 'meta-conversions-test' })
  if (error) throw new Error('purchase: ' + error.message)
  return id
}
const due = async () => { await db.from('social_conversion_queue').update({ next_at: new Date(Date.now() - 1000).toISOString() }).eq('status', 'queued') }

const admin = await signIn('admin@example.com')
const member = await signIn('member@example.com')
const anon = randomUUID(), guest = randomUUID(), old = randomUUID()
const { data: before } = await db.from('social_tracking_settings').select('*').eq('id', true).maybeSingle()
const { data: consentBefore } = await db.from('tracking_consents').select('id').eq('user_id', member.id)
const keepConsents = new Set((consentBefore ?? []).map((c: any) => c.id))

try {
  /* a clean slate for this run: nothing set up, nothing queued from before */
  await db.from('social_tracking_settings').delete().eq('id', true)
  await db.from('social_conversion_queue').delete().neq('event_key', '')

  /* ---- who may ---- */
  ok('a member cannot read the tracking settings', (await conv(member.token, 'settings')).status === 403)
  ok('send is the schedule\'s only', (await conv(admin.token, 'send')).status === 401)

  /* ---- the answer reaches the server through the ingest door ---- */
  const yes = await consent(member.token, { anon, answer: 'yes', region: 'opt-out', how: 'region', fbp: 'fb.1.1764000000000.1234567890', fbc: 'fb.1.1764000000000.IwAR2abc' })
  ok('the door takes the answer', yes.status === 200, yes)
  const { data: m1 } = await db.from('ad_match').select('*').eq('anon_id', anon).maybeSingle()
  ok('on a yes it keeps the match data apart: Meta\'s ids, the address, the user agent, the account', m1?.fbp === 'fb.1.1764000000000.1234567890' && m1?.fbc === 'fb.1.1764000000000.IwAR2abc' && m1?.ip === '203.0.113.7' && /conversions-test/.test(m1?.ua ?? '') && m1?.user_id === member.id, m1)
  const { data: c1 } = await db.from('tracking_consents').select('choice, region, how').eq('user_id', member.id).order('at', { ascending: false }).limit(1).maybeSingle()
  ok('and the signed-in person\'s answer with their account', c1?.choice === 'yes' && c1?.how === 'region' && c1?.region === 'opt-out', c1)
  ok('a malformed answer is refused', (await consent(member.token, { anon, answer: 'maybe', region: 'opt-out', how: 'region' })).status === 400)
  const { data: cols } = await db.from('events').select('*').limit(1)
  ok('the events record still has no address', !cols?.[0] || !Object.keys(cols[0]).some((k) => /ip|addr/i.test(k)), cols?.[0] && Object.keys(cols[0]))

  /* ---- a declined visitor keeps nothing ---- */
  await consent(S.anon, { anon: guest, answer: 'no', region: 'opt-in', how: 'banner', fbp: 'fb.1.1764000000000.999' })
  ok('a declined visitor keeps no match data', !(await db.from('ad_match').select('anon_id').eq('anon_id', guest).maybeSingle()).data)

  /* ---- not configured: recorded, nothing queued ---- */
  const p0 = await buy(member.id)
  ok('not set up: the purchase is recorded on the site', ((await db.from('events').select('id').eq('type', 'purchased').eq('props->>record', p0)).data ?? []).length === 1)
  ok('and nothing is queued', (await queueOf('purchased:' + p0)).length === 0)
  ok('the Pixel is not offered to pages', (await conv(S.anon, 'config')).body?.pixel === null)

  /* ---- set up ---- */
  ok('a Pixel ID is digits', (await conv(admin.token, 'save', { pixelId: 'abc' })).body?.code === 'invalid_pixel')
  const saved = await conv(admin.token, 'save', { pixelId: '1234567890', token: 'EAAmocktoken' + 'x'.repeat(30), testEventCode: '' })
  ok('saved: the Pixel and that a token is there — never the token', saved.status === 200 && saved.body?.pixelId === '1234567890' && saved.body?.hasToken === true && !JSON.stringify(saved.body).includes('EAAmocktoken'), saved)
  ok('every conversion is sent unless chosen otherwise', JSON.stringify(saved.body?.events) === JSON.stringify(['signed_up', 'form_submitted', 'applied', 'booked', 'purchased', 'subscribed']))
  ok('pages are offered the Pixel ID and nothing else', JSON.stringify(Object.keys((await conv(S.anon, 'config')).body ?? {}).sort()) === '["country","pixel"]' && (await conv(S.anon, 'config')).body?.pixel === '1234567890')
  const kept = await conv(admin.token, 'save', { pixelId: '1234567890', token: '' })
  ok('saving without a token keeps the one saved', kept.body?.hasToken === true)

  /* ---- a purchase reaches Meta once ---- */
  const p1 = await buy(member.id)
  await db.from('purchases').update({ status: 'paid' }).eq('id', p1)
  const q1 = await queueOf('purchased:' + p1)
  ok('a consenting buyer\'s purchase is queued once, as Purchase, with its value', q1.length === 1 && q1[0].meta_event === 'Purchase' && Number(q1[0].value) === 4900 && q1[0].currency === 'USD', q1)
  /* the first send fails (the mock refusing as Meta would) and is retried with the same event id */
  await conv(admin.token, 'save', { pixelId: '1234567890', testEventCode: 'MOCKFAIL' })
  const s1 = await send()
  const r1 = (await queueOf('purchased:' + p1))[0]
  ok('a refused send is kept for a retry, with Meta\'s message', s1.body?.ok === false && r1?.status === 'queued' && r1?.attempts === 1 && /mock refusing/.test(r1?.last_error ?? ''), { s1: s1.body, r1 })
  await conv(admin.token, 'save', { pixelId: '1234567890', testEventCode: '' })
  await due()
  const s2 = await send()
  const r2 = await queueOf('purchased:' + p1)
  ok('the retry sends it: one row, one event id, sent', s2.body?.sent >= 1 && r2.length === 1 && r2[0].status === 'sent' && r2[0].event_key === 'purchased:' + p1, { s2: s2.body, r2 })
  ok('once sent, the match data it used is gone', !(await db.from('ad_match').select('anon_id').eq('anon_id', anon).maybeSingle()).data)
  ok('a second send sends nothing again', ((await send()).body?.sent ?? 0) === 0)

  /* ---- failed after three retries ---- */
  await consent(member.token, { anon, answer: 'yes', region: 'opt-out', how: 'region' })
  await conv(admin.token, 'save', { pixelId: '1234567890', testEventCode: 'MOCKFAIL' })
  const p2 = await buy(member.id, 1500)
  for (let i = 0; i < 4; i++) { await due(); await send() }
  const r3 = (await queueOf('purchased:' + p2))[0]
  ok('after three retries it is failed, with Meta\'s message', r3?.status === 'failed' && r3?.attempts === 4 && /mock refusing/.test(r3?.last_error ?? ''), r3)
  await conv(admin.token, 'save', { pixelId: '1234567890', testEventCode: '' })
  const st = (await conv(admin.token, 'settings')).body?.status
  ok('the Tracking tab counts sent and failed, with the last error', st?.sent >= 1 && st?.failed >= 1 && /mock refusing/.test(st?.lastError?.message ?? ''), st)

  /* ---- an opt-out stops what was queued, and what comes after ---- */
  const p3 = await buy(member.id, 2500)
  ok('queued while the answer was yes', (await queueOf('purchased:' + p3)).length === 1)
  await consent(member.token, { anon, answer: 'no', region: 'opt-out', how: 'link' })
  const { data: c2 } = await db.from('tracking_consents').select('choice, how').eq('user_id', member.id).order('at', { ascending: false }).limit(1).maybeSingle()
  ok('the opt-out is kept with the account, from the link', c2?.choice === 'no' && c2?.how === 'link', c2)
  ok('and the match data is deleted', !(await db.from('ad_match').select('anon_id').eq('user_id', member.id).maybeSingle()).data)
  await due(); await send()
  ok('what was queued before the opt-out is not sent', (await queueOf('purchased:' + p3)).length === 0)
  const p4 = await buy(member.id, 3500)
  ok('a purchase after the opt-out is recorded on the site', ((await db.from('events').select('id').eq('type', 'purchased').eq('props->>record', p4)).data ?? []).length === 1)
  ok('and nothing about it is queued for Meta', (await queueOf('purchased:' + p4)).length === 0)
  await consent(member.token, { anon, answer: 'yes', region: 'opt-out', how: 'region' })
  const { data: c3 } = await db.from('tracking_consents').select('choice').eq('user_id', member.id).order('at', { ascending: false }).limit(1).maybeSingle()
  ok('a region\'s default never overrides the opt-out the person gave', c3?.choice === 'no', c3)

  /* ---- an event type not chosen is not queued ---- */
  await db.from('tracking_consents').insert({ user_id: member.id, choice: 'yes', region: 'opt-out', how: 'link' })
  await conv(admin.token, 'save', { pixelId: '1234567890', events: ['signed_up'] })
  const p5 = await buy(member.id, 4500)
  ok('a conversion the site does not send is not queued', (await queueOf('purchased:' + p5)).length === 0)

  /* ---- match data is kept a week at most ---- */
  await db.from('ad_match').insert({ anon_id: old, fbp: 'fb.1.1764000000000.1', updated_at: new Date(Date.now() - 8 * 86400e3).toISOString() })
  const { error: re } = await db.rpc('run_social_conversions')
  ok('the schedule runs', !re, re)
  ok('match data eight days old is gone', !(await db.from('ad_match').select('anon_id').eq('anon_id', old).maybeSingle()).data)
} finally {
  await db.from('social_conversion_queue').delete().neq('event_key', '')
  await db.from('ad_match').delete().in('anon_id', [anon, guest, old])
  await db.from('ad_match').delete().eq('user_id', member.id)
  const { data: now } = await db.from('tracking_consents').select('id').eq('user_id', member.id)
  const added = (now ?? []).map((c: any) => c.id).filter((id: string) => !keepConsents.has(id))
  if (added.length) await db.from('tracking_consents').delete().in('id', added)
  const { data: mine } = await db.from('purchases').select('id').eq('sku', 'meta-conversions-test')
  const ids = (mine ?? []).map((p: any) => p.id)
  if (ids.length) { await db.from('events').delete().eq('type', 'purchased').in('props->>record', ids); await db.from('purchases').delete().in('id', ids) }
  const { data: s } = await db.from('social_tracking_settings').select('token_secret_id').eq('id', true).maybeSingle()
  if (s?.token_secret_id && s.token_secret_id !== before?.token_secret_id) await db.rpc('social_vault_delete', { p_secret_id: s.token_secret_id })
  await db.from('social_tracking_settings').delete().eq('id', true)
  if (before) await db.from('social_tracking_settings').insert(before)
}

console.log(`   meta-conversions-db: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
