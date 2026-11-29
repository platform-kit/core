/*
 * A FUNNEL LETS A SUBSCRIBER GO FOR GOOD — the event, and the exit, against the stack (openspec: funnel-exit).
 *
 * The event: a membership granted, then moved to another tier, records `subscribed` twice, naming each tier —
 * whatever made the entitlement, since every route ends in one. The exit: two funnels hold the same person, one
 * leaving on the tier they take and one on another; a dry run counts the first and writes nothing, a real run
 * closes that membership as exited and leaves the other alone. Both funnels reach nobody, so nothing is sent.
 * The funnels are written where a publish writes them, and the row the stack had is put back.
 *
 *   npx platformkit test --e2e --only demo --run packages/kit/modules/funnels/tests/funnel-exit-db.test.mts
 */
import { createClient } from '@supabase/supabase-js'
import { requireStack, moduleOn, notHere } from '../../../build/test-stack.mjs'
import type { Database } from '../../../supabase/functions/_shared/database.types.js'

const S: any = requireStack('funnel-exit-db')
if (!(await moduleOn('funnels'))) { notHere('funnel-exit-db', 'the funnels module is off'); process.exit(0) }
let pass = 0, fail = 0
const ok = (msg: string, cond: unknown, detail: unknown = '') => { if (cond) pass++; else { fail++; console.log('  FAIL  ' + msg + (detail ? ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 500) : '')) } }
const db: any = createClient<Database>(S.api, S.service, { auth: { persistSession: false, autoRefreshToken: false } })

console.log('\nA FUNNEL LETS A SUBSCRIBER GO FOR GOOD\n')

const { data: me } = await db.from('profiles').select('id').eq('email', 'free@example.com').maybeSingle()
if (!me) { console.log('funnel-exit-db: the seed\'s free@example.com is missing'); process.exit(1) }
const STAMP = Date.now().toString(36)
const LEAVES = `probe-leaves-${STAMP}`, STAYS = `probe-stays-${STAMP}`
const started = new Date(Date.now() - 1000).toISOString()
const step = (n: string) => ({ id: crypto.randomUUID(), title: n, after: 0, subject: n, html: `<p>${n}</p>`, text: n, version: n })
const nobody = { role: [`probe-nobody-${STAMP}`] }
const funnel = (title: string, exit: unknown) => ({ title, published: true, design: 'campaign', cooldown: 0, priority: 100, parallel: false, exit, rules: nobody, goal: null, steps: [step(title)], order: [] })
const policy = { daily: 100, weekly: 100, monthly: 100, 'blasts-respect-cooldown': true, 'support-wait': 15, 'support-presence': 5, 'support-keep-files': 90 }
const artefact = { policy, funnels: { [LEAVES]: funnel('Leaves', { subscribed: ['tier-2'], events: [] }), [STAYS]: funnel('Stays', { subscribed: ['tier-9'], events: [] }) }, blasts: {}, prompts: {} }
const { data: before } = await db.from('compiled').select('data').eq('path', 'funnels').maybeSingle()
const run = async (dry: boolean) => {
  const r = await fetch(`${S.functions}/funnels-run`, { method: 'POST', headers: { Authorization: 'Bearer ' + S.service, 'Content-Type': 'application/json' }, body: JSON.stringify({ dry }), signal: AbortSignal.timeout(60000) })
  return { status: r.status, body: await r.json().catch(() => null) }
}
const row = async (funnel: string) => (await db.from('funnel_members').select('done_at, exited').eq('funnel', funnel).eq('user_id', me.id).maybeSingle()).data
let ent: string | null = null

try {
  /* the event */
  const { data: e, error } = await db.from('entitlements').insert({ user_id: me.id, kind: 'class', key: 'subscribed', source: 'grant', source_id: `probe-${STAMP}`, tier: 'tier-1', active: true }).select('id').single()
  if (error) throw new Error('entitlements: ' + error.message)
  ent = e.id
  await db.from('entitlements').update({ tier: 'tier-3' }).eq('id', ent)
  const { data: evs } = await db.from('events').select('type, props, source').eq('user_id', me.id).eq('type', 'subscribed').gte('occurred_at', started).order('occurred_at')
  ok('a membership granted records subscribed with its tier', evs?.[0]?.props?.tier === 'tier-1' && evs?.[0]?.source === 'server', evs)
  ok('and moving it to another tier records it again', evs?.[1]?.props?.tier === 'tier-3', evs)

  /* the exit: in both funnels since an hour ago, then subscribed to the tier one of them names */
  const hourAgo = new Date(Date.now() - 36e5).toISOString()
  await db.from('funnel_members').insert([LEAVES, STAYS].map((funnel) => ({ user_id: me.id, funnel, entered_at: hourAgo, step: 0 })))
  await db.from('entitlements').update({ tier: 'tier-2' }).eq('id', ent)
  const { error: ce } = await db.from('compiled').upsert({ path: 'funnels', data: artefact }, { onConflict: 'path' })
  if (ce) throw new Error('compiled: ' + ce.message)

  const d = await run(true)
  ok('a dry run counts who would leave', d.body?.funnels?.[LEAVES]?.exited === 1, d.body?.funnels?.[LEAVES] ?? d)
  ok('and not on a tier the exit does not name', !d.body?.funnels?.[STAYS]?.exited, d.body?.funnels?.[STAYS])
  ok('a dry run writes nothing', (await row(LEAVES))?.done_at == null)

  const w = await run(false)
  ok('the run answers', w.status === 200, w)
  const left = await row(LEAVES), stayed = await row(STAYS)
  ok('the run closes the membership as exited, naming why', left?.done_at && left?.exited === 'subscribed:tier-2', left)
  ok('the other funnel keeps them', stayed?.done_at == null && stayed?.exited == null, stayed)
} finally {
  await db.from('funnel_members').delete().in('funnel', [LEAVES, STAYS])
  if (ent) await db.from('entitlements').delete().eq('id', ent)
  await db.from('events').delete().eq('user_id', me.id).eq('type', 'subscribed').gte('occurred_at', started)
  if (before) await db.from('compiled').upsert({ path: 'funnels', data: before.data }, { onConflict: 'path' })
  else await db.from('compiled').delete().eq('path', 'funnels')
}

console.log(`\nfunnel-exit-db: ${pass} passed, ${fail} failed\n`)
process.exit(fail ? 1 : 0)
