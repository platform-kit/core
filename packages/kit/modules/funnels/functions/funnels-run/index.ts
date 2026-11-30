/*
 * The funnels, run: every hour (pg_cron → run_email_funnels() → pg_net → here; or the admin's
 * "Run now"), for every published funnel — its audience now, each person's place in it
 * (funnel_members), the step that is due (the first at once on entering, each next one
 * `after` days since the last was sent), the cooldowns (the policy's counts, the funnel's own
 * gap), and a person still matching the audience at that moment — sent, logged, moved on.
 * Someone who stops matching stays where they are and resumes if they match again; someone
 * who has had every step is done. One funnel at a time: a person a higher-ranked funnel (priority, lower first) matches
 * and has an email left for waits in the lower one until it has not; a parallel funnel stands apart (openspec: funnel-priority).
 * Before any of it, whoever has an event a funnel's exit names since entering leaves it for good (openspec: funnel-exit). Let in by the service role key as bearer (the cron's, the
 * deploy's, the admin server's) or an admin's JWT. On every authorised call it also writes
 * app_settings with its own url, so a hosted project's cron learns where its functions are.
 * `{ dry: true }` says what it would send and sends nothing.
 */
import { admin, json, preflight, getUser, isServiceBearer } from '@pk/core/lib.ts'
import { rolesOf, isAdmin } from '@pk/core/roles.ts'
import { FUNNELS, POLICY, audience, recentSends, cooled, sendMarketing, functionsUrl } from '@pk/core/marketing.ts'
import { fresh } from '@pk/core/compiled.ts'
import { serve } from '@pk/core/serve.ts'   /* every function starts through serve() (openspec: two-factor-auth) */

const DAY = 86400e3
const env = (k: string) => Deno.env.get(k) ?? ''

async function allowed(req: Request) {
  /* the service key in either of its forms (the deploy's sb_secret_…, the runtime's legacy JWT) */
  if (await isServiceBearer(req)) return true
  const user = await getUser(req)
  if (!user) return false
  const { data: prof } = await admin.from('profiles').select('role').eq('id', user.id).maybeSingle()
  return isAdmin(await rolesOf(user.id))
}

serve(async (req: Request) => {
  const pf = preflight(req); if (pf) return pf
  if (req.method !== 'POST') return json({ error: 'method' }, 405)
  if (!(await allowed(req))) return json({ error: 'not allowed' }, 401)
  let body: any = {}
  try { body = await req.json() } catch { /* none */ }
  const dry = !!body?.dry
  /* what was published since this isolate booted: the funnels and the policy re-read before anything is decided */
  await fresh(0)
  const only = typeof body?.funnel === 'string' ? body.funnel : null
  /* the cron's settings, kept current from here */
  await admin.from('app_settings').upsert([{ key: 'functions_url', value: functionsUrl(), updated_at: new Date().toISOString() }, { key: 'functions_secret', value: env('SUPABASE_SERVICE_ROLE_KEY'), updated_at: new Date().toISOString() }])

  const report: Record<string, { audience: number; sent: number; held: number; waiting: number; exited: number; done: number; would?: string[] }> = {}
  /* ONE FUNNEL AT A TIME (openspec: funnel-priority). Every live funnel's audience first, then for a ranked one the
     funnels above it: a person they match, with an email left for them, waits here — their place kept, nothing
     cancelled — and is sent to once nothing above holds them. A parallel funnel neither waits nor holds anyone. */
  const live = Object.entries(FUNNELS).filter(([, f]) => f.published && f.steps.some((s: any) => s.channel !== 'chat'))
  /* EXITS FIRST (openspec: funnel-exit): whoever is in a funnel and has, since entering, an event its exit names —
     a subscription to one of its tiers, or one of its events — leaves for good, the reason kept on their row. Before
     the ranking, so somebody who left holds no lower funnel back. A dry run counts them and writes nothing. */
  const exited = new Map<string, Set<string>>()
  for (const [n, f] of live) {
    const ex = f.exit
    if (!ex || (!ex.subscribed?.length && !ex.events?.length)) continue
    const { data: open } = await admin.from('funnel_members').select('user_id, entered_at').eq('funnel', n).is('done_at', null)
    if (!open?.length) continue
    const types = [...new Set([...(ex.subscribed?.length ? ['subscribed'] : []), ...(ex.events ?? [])])]
    const since = new Date(Math.min(...open.map((r) => Date.parse(r.entered_at)))).toISOString()
    const { data: evs } = await admin.from('events').select('user_id, type, props, occurred_at').in('user_id', open.map((r) => r.user_id)).in('type', types).gte('occurred_at', since)
    const names = (e: any) => (e.type === 'subscribed' && ex.subscribed?.length && (ex.subscribed.includes('any') || ex.subscribed.includes(String(e.props?.tier ?? '')))) || (ex.events ?? []).includes(e.type)
    const out = new Set<string>()
    for (const r of open) {
      const hit = (evs ?? []).find((e) => e.user_id === r.user_id && Date.parse(e.occurred_at) >= Date.parse(r.entered_at) && names(e))
      if (!hit) continue
      out.add(r.user_id)
      const why = hit.type === 'subscribed' ? `subscribed:${(hit.props as any)?.tier ?? ''}` : hit.type
      if (!dry) await admin.from('funnel_members').update({ done_at: new Date().toISOString(), exited: why }).eq('funnel', n).eq('user_id', r.user_id).is('done_at', null)
    }
    exited.set(n, out)
  }
  const peopleOf = new Map<string, Awaited<ReturnType<typeof audience>>>()
  for (const [n, f] of live) peopleOf.set(n, await audience(f.rules))
  const rankOf = (n: string) => [FUNNELS[n].priority ?? 100, n] as const
  const above = (a: string, b: string) => { const [pa, na] = rankOf(a), [pb, nb] = rankOf(b); return pa < pb || (pa === pb && na < nb) }
  const holders = new Map<string, { ids: Set<string>; done: Set<string> }>()
  for (const [n, f] of live) {
    if (f.parallel) continue
    const ids = new Set((peopleOf.get(n) ?? []).map((p) => p.user_id))
    const { data: fin } = ids.size ? await admin.from('funnel_members').select('user_id').eq('funnel', n).not('done_at', 'is', null).in('user_id', [...ids]) : { data: [] }
    holders.set(n, { ids, done: new Set([...(fin ?? []).map((m) => m.user_id), ...(exited.get(n) ?? [])]) })
  }
  const heldBy = (name: string, uid: string) => !FUNNELS[name].parallel && [...holders].some(([n, h]) => n !== name && above(n, name) && h.ids.has(uid) && !h.done.has(uid))
  for (const [name, f] of live) {
    /* a chat prompt is never an email step (the build keeps them apart; this holds it) */
    const emailSteps = f.steps.filter((s: any) => s.channel !== 'chat')
    if (only && only !== name) continue
    const people = peopleOf.get(name) ?? []
    const r = { audience: people.length, sent: 0, held: 0, waiting: 0, exited: exited.get(name)?.size ?? 0, done: 0, ...(dry ? { would: [] as string[] } : {}) }
    report[name] = r
    if (!people.length) continue
    const ids = people.map((p) => p.user_id)
    const { data: mrows } = await admin.from('funnel_members').select('user_id, entered_at, step, last_sent_at, done_at').eq('funnel', name).in('user_id', ids)
    const members = new Map((mrows ?? []).map((m) => [m.user_id, m]))
    const sends = await recentSends(ids)
    const now = Date.now()
    for (const p of people) {
      if (exited.get(name)?.has(p.user_id)) continue   /* gone this run, counted above */
      if (heldBy(name, p.user_id)) { r.waiting++; continue }
      let m = members.get(p.user_id)
      if (!m) {
        /* entering now: the row first, so a crash between never sends step one twice */
        m = { user_id: p.user_id, entered_at: new Date().toISOString(), step: 0, last_sent_at: null, done_at: null }
        if (!dry) await admin.from('funnel_members').upsert({ user_id: p.user_id, funnel: name, entered_at: m.entered_at, step: 0 })
      }
      if (m.done_at) { r.done++; continue }
      const next = emailSteps[m.step]
      if (!next) { r.done++; if (!dry) await admin.from('funnel_members').update({ done_at: new Date().toISOString() }).eq('funnel', name).eq('user_id', p.user_id); continue }
      const since = Date.parse(m.step === 0 ? m.entered_at : m.last_sent_at ?? m.entered_at)
      if (now - since < next.after * DAY) { r.held++; continue }
      if (!cooled(sends.get(p.user_id), POLICY, { name, cooldown: f.cooldown })) { r.held++; continue }
      if (dry) { r.would!.push(`${p.email} ← step ${m.step + 1} "${next.subject}"`); r.sent++; continue }
      const res = await sendMarketing('funnel', name, m.step + 1, p, f.design, next)
      if (res === 'failed') { r.held++; continue }
      /* 'had': the log already holds this email for them (a renamed funnel, a reordered step) — moved on, not sent again */
      if (res === 'sent') r.sent++
      const done = m.step + 1 >= emailSteps.length
      await admin.from('funnel_members').update({ step: m.step + 1, last_sent_at: new Date().toISOString(), ...(done ? { done_at: new Date().toISOString() } : {}) }).eq('funnel', name).eq('user_id', p.user_id)
      const l = sends.get(p.user_id) ?? []; l.push({ at: now, kind: 'funnel', name }); sends.set(p.user_id, l)
    }
  }
  return json({ ok: true, dry, policy: POLICY, funnels: report })
})
