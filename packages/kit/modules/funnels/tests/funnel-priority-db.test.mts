/*
 * ONE FUNNEL AT A TIME — against the served funnels-run, asked for a dry run (openspec: funnel-priority).
 *
 * Three funnels reach the same people: one ranked first, one ranked second, one parallel. The dry run must say the
 * first and the parallel would send and the second waits; once the first is finished for them, the second would
 * send. The funnels are written where a publish writes them — the `funnels` row of public.compiled, which the
 * function reads over the file it shipped with — and the row the stack had is put back afterwards. A dry run
 * sends nothing and writes no membership, so nothing else is touched.
 *
 *   npx platformkit test --e2e --only demo --run packages/kit/modules/funnels/tests/funnel-priority-db.test.mts
 */
import { createClient } from '@supabase/supabase-js'
import { requireStack, moduleOn, notHere } from '../../../build/test-stack.mjs'
import type { Database } from '../../../supabase/functions/_shared/database.types.js'

const S: any = requireStack('funnel-priority-db')
if (!(await moduleOn('funnels'))) { notHere('funnel-priority-db', 'the funnels module is off'); process.exit(0) }
let pass = 0, fail = 0
const ok = (msg: string, cond: unknown, detail: unknown = '') => { if (cond) pass++; else { fail++; console.log('  FAIL  ' + msg + (detail ? ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 500) : '')) } }
const db: any = createClient<Database>(S.api, S.service, { auth: { persistSession: false, autoRefreshToken: false } })

console.log('\nONE FUNNEL AT A TIME\n')

const STAMP = Date.now().toString(36)
const FIRST = `probe-first-${STAMP}`, SECOND = `probe-second-${STAMP}`, BESIDE = `probe-beside-${STAMP}`
const rules = { role: ['admin'] }
const step = (n: string) => ({ id: crypto.randomUUID(), title: n, after: 0, subject: n, html: `<p>${n}</p>`, text: n, version: n })
const funnel = (title: string, extra: Record<string, unknown>) => ({ title, published: true, design: 'campaign', cooldown: 0, rules, goal: null, steps: [step(title)], order: [], ...extra })
const policy = { daily: 100, weekly: 100, monthly: 100, 'blasts-respect-cooldown': true, 'support-wait': 15, 'support-presence': 5, 'support-keep-files': 90 }
const artefact = { policy, funnels: { [FIRST]: funnel('First', { priority: 1 }), [SECOND]: funnel('Second', { priority: 2 }), [BESIDE]: funnel('Beside', { priority: 1, parallel: true }) }, blasts: {}, prompts: {} }

const { data: before } = await db.from('compiled').select('data').eq('path', 'funnels').maybeSingle()
/* who the rules reach, asked of the audience query itself */
const { data: reached } = await db.rpc('email_audience', { rules })
const admins = (reached ?? []).map((p: any) => ({ id: p.user_id, email: p.email }))
const run = async () => {
  const r = await fetch(`${S.functions}/funnels-run`, { method: 'POST', headers: { Authorization: 'Bearer ' + S.service, 'Content-Type': 'application/json' }, body: JSON.stringify({ dry: true }), signal: AbortSignal.timeout(60000) })
  return { status: r.status, body: await r.json().catch(() => null) }
}

try {
  if (!admins || !admins.length) throw new Error('the seed has no account with the admin role')
  const { error } = await db.from('compiled').upsert({ path: 'funnels', data: artefact }, { onConflict: 'path' })
  if (error) throw new Error('compiled: ' + error.message)

  const a = await run()
  ok('the dry run answers', a.status === 200 && a.body?.funnels, a)
  const f = a.body?.funnels || {}
  const n = admins.length
  ok('the first-ranked funnel would send to everyone it reaches', f[FIRST]?.sent === n && !f[FIRST]?.waiting, f[FIRST])
  ok('the second waits for it, every one of them', f[SECOND]?.waiting === n && !f[SECOND]?.sent, f[SECOND])
  ok('the parallel funnel sends beside the queue', f[BESIDE]?.sent === n && !f[BESIDE]?.waiting, f[BESIDE])

  /* the first finished for them: the second's turn */
  const now = new Date().toISOString()
  const { error: me } = await db.from('funnel_members').insert(admins.map((p: any) => ({ user_id: p.id, funnel: FIRST, entered_at: now, step: 1, last_sent_at: now, done_at: now })))
  if (me) throw new Error('funnel_members: ' + me.message)
  const b = await run()
  const g = b.body?.funnels || {}
  ok('once the first is finished, the second would send', g[SECOND]?.sent === n && !g[SECOND]?.waiting, g[SECOND])
  ok('and nothing else changed for the parallel one', g[BESIDE]?.sent === n, g[BESIDE])
} finally {
  await db.from('funnel_members').delete().in('funnel', [FIRST, SECOND, BESIDE])
  if (before) await db.from('compiled').upsert({ path: 'funnels', data: before.data }, { onConflict: 'path' })
  else await db.from('compiled').delete().eq('path', 'funnels')
}

console.log(`\nfunnel-priority-db: ${pass} passed, ${fail} failed\n`)
process.exit(fail ? 1 : 0)
