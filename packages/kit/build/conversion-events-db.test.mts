/*
 * CONVERSIONS, RECORDED WHERE THEY HAPPEN, against the test stack (openspec: meta-conversion-tracking). Each owning module
 * writes one server-side event per record — a purchase paid (`purchased`, with value and currency), an application
 * (`applied`), a booking (`booked`), a lead form sent (`form_lead`, only a form marked `#! lead = true`), an account (`signed_up`) — once however often
 * the record is written again: a webhook replayed, a status set twice. With the sessions module off its file, and so its
 * trigger, is not assembled, and the dashboard lists no bookings goal. The dashboard counts them as goals.
 * Everything written is removed.
 *
 *   npx platformkit test --e2e --only demo --run packages/kit/build/conversion-events-db.test.mts
 */
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { requireStack, moduleOn } from './test-stack.mjs'

const S: any = requireStack('conversion-events-db')
let pass = 0, fail = 0
const ok = (msg: string, cond: unknown, detail: unknown = '') => { if (cond) pass++; else { fail++; console.log('  FAIL  ' + msg + (detail ? ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 500) : '')) } }
const db: any = createClient(S.api, S.service, { auth: { persistSession: false, autoRefreshToken: false } })
console.log('\nCONVERSIONS RECORDED\n')

const eventsOf = async (type: string, record: string) => (await db.from('events').select('*').eq('type', type).eq('source', 'server').eq('props->>record', record)).data ?? []
const must = (r: any, what: string) => { if (r.error) throw new Error(what + ': ' + r.error.message); return r.data }
const records: Array<[string, string]> = []
let userId: string | null = null
let formsBefore: any = null, probeForms: string[] = []

/* ---- the module off: its file is not assembled, so neither is its trigger; the dashboard offers no bookings goal ---- */
{
  const { backendFor } = await import('./modules/backend.mjs')
  const { moduleSet } = await import('./steps.mjs')
  const modules = await moduleSet({ modules: {} })
  /* a module off, with whatever cannot work without it off too, as a site would have to */
  const offWith = (key: string) => {
    const sw: Record<string, boolean> = Object.fromEntries([...modules.keys()].map((k) => [k, k !== key]))
    for (;;) { try { return backend(sw) } catch (e: any) { const m = /the (\S+) module is on and requires/.exec(String(e.message)); if (!m || sw[m[1]] === false) throw e; sw[m[1]] = false } }
  }
  const backend = (sw: any) => { const b = backendFor(modules, sw, path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'supabase')); return [...b.schema.map((f: string) => b.sources.schema[f]), ...b.glue.map((f: string) => b.sources.glue[f])].map((f: string) => fs.readFileSync(f, 'utf8')).join('\n') }
  const text = (sw: any) => typeof sw === 'string' ? offWith(sw) : backend(sw)
  const backendFiles = (key: string) => { const sw: Record<string, boolean> = Object.fromEntries([...modules.keys()].map((k) => [k, k !== key])); for (;;) { try { return backendFor(modules, sw, path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'supabase')) } catch (e: any) { const m = /the (\S+) module is on and requires/.exec(String(e.message)); if (!m || sw[m[1]] === false) throw e; sw[m[1]] = false } } }
  const sessionsOff = 'sessions', formsOff = 'forms'
  ok('with sessions off, nothing writes a booking event', !/record_conversion\('booked'/.test(text(sessionsOff)))
  ok('a finished form is not a conversion of itself: no trigger writes one', !/record_conversion\('form_(submitted|lead)'/.test(text(Object.fromEntries([...modules.keys()].map((k) => [k, true])))))
  ok('with forms off, the form function that records a lead is not served', !backendFiles(formsOff).functions.includes('form'))
  ok('with every module on, both are written', /record_conversion\('booked'/.test(text(Object.fromEntries([...modules.keys()].map((k) => [k, true])))))
  const dash = fs.readFileSync(new URL('../theme/src/components/AnalyticsAdmin.vue', import.meta.url), 'utf8')
  ok('the dashboard lists the bookings goal only with sessions on, form leads only with forms on', /SESSIONS_ON \? \[row\('bookings'/.test(dash) && /FORMS_ON \? \[row\('leads'/.test(dash))
}

try {
  /* ---- a sign-up ---- */
  const email = `conversion-${randomUUID().slice(0, 8)}@example.com`
  const u = must(await db.auth.admin.createUser({ email, password: 'password123', email_confirm: true }), 'createUser')
  userId = u.user.id
  const su = await eventsOf('signed_up', userId!)
  ok('an account writes one sign-up, the account its record', su.length === 1 && su[0].user_id === userId, su)

  /* ---- a purchase, its webhook twice ---- */
  const purchase = randomUUID()
  records.push(['purchased', purchase])
  must(await db.from('purchases').insert({ id: purchase, user_id: userId, email, amount_total: 4900, currency: 'usd', status: 'paid', sku: 'conversion-test' }), 'purchase')
  must(await db.from('purchases').update({ status: 'paid' }).eq('id', purchase), 'replay')
  must(await db.from('purchases').update({ status: 'refunded' }).eq('id', purchase), 'refund')
  must(await db.from('purchases').update({ status: 'paid' }).eq('id', purchase), 'paid again')
  const pu = await eventsOf('purchased', purchase)
  ok('a paid purchase writes exactly one event, however often the webhook arrives', pu.length === 1, pu)
  ok('with its value and currency', pu[0]?.props?.value === 4900 && pu[0]?.props?.currency === 'USD', pu[0]?.props)
  const unpaid = randomUUID()
  records.push(['purchased', unpaid])
  must(await db.from('purchases').insert({ id: unpaid, user_id: userId, amount_total: 100, currency: 'usd', status: 'suspended' }), 'unpaid')
  ok('a purchase that is not paid writes none', (await eventsOf('purchased', unpaid)).length === 0)

  /* ---- an application ---- */
  const adm = randomUUID()
  records.push(['applied', adm])
  must(await db.from('admissions').insert({ id: adm, user_id: userId, sku: 'conversion-test-' + adm.slice(0, 6), status: 'applied' }), 'admission')
  must(await db.from('admissions').update({ status: 'approved' }).eq('id', adm), 'approve')
  must(await db.from('admissions').update({ status: 'applied' }).eq('id', adm), 'applied again')
  ok('an application writes one event', (await eventsOf('applied', adm)).length === 1)

  /* ---- a lead form, sent; a form that is not one, sent: only the lead is a conversion ---- */
  if (await moduleOn('forms')) {
    const { parseForm, fieldContract } = await import('../src/lib/forms/parse.js')
    const stamp = Date.now().toString(36)
    const LEAD = 'probe-lead-' + stamp, PLAIN = 'probe-plain-' + stamp
    const source = (lead: boolean) => (lead ? '#! lead = true\n' : '') + 'name* = TextInput(| question = Your name)\n'
    const probe = (lead: boolean) => { const m = parseForm(source(lead)); if (m.errors.length) throw new Error('probe form: ' + JSON.stringify(m.errors)); return { title: 'Probe', fields: fieldContract(m), kit: m.kit, settings: { page: m.settings.page }, api: {} } }
    ok('a quiz or a workbook cannot be a lead form', parseForm('#! lead = true\n#! workbook = true\nx = TextInput(| question = Q)\n').errors.some((e: any) => /lead form/.test(e.message)))
    const { data: compiled } = await db.from('compiled').select('data').eq('path', 'forms').maybeSingle()
    formsBefore = compiled?.data ?? {}
    must(await db.from('compiled').upsert({ path: 'forms', data: { ...formsBefore, [LEAD]: probe(true), [PLAIN]: probe(false) } }, { onConflict: 'path' }), 'compiled')
    probeForms = [LEAD, PLAIN]
    /* and where a site's content is rows, the function reads each form's own row */
    must(await db.from('content').insert([[LEAD, true], [PLAIN, false]].map(([slug, lead]) => ({ path: `content/forms/${slug}.md`, text: source(lead as boolean), pending: false, published_at: new Date().toISOString() }))), 'content')
    const anon = randomUUID()
    const send = async (slug: string) => {
      const fd = new FormData(); fd.set('_form', slug); fd.set('_slide', '0'); fd.set('_end', 'true'); fd.set('name', 'A reader')
      const r = await fetch(`${S.functions}/form`, { method: 'POST', headers: { 'x-form-anon': anon, apikey: S.anon }, body: fd, signal: AbortSignal.timeout(60000) })
      return (await r.json().catch(() => ({}))) as any
    }
    /* the function re-reads its forms within a few seconds: asked again until it has this one */
    let lead = await send(LEAD)
    for (let i = 0; i < 12 && lead.code === 'form'; i++) { await new Promise((r) => setTimeout(r, 1000)); lead = await send(LEAD) }
    records.push(['form_lead', String(lead.response_id)])
    const le = await eventsOf('form_lead', String(lead.response_id))
    ok('a lead form, sent, writes one lead with the form and the guest\'s browser id', lead.completed === true && le.length === 1 && le[0].props?.form === LEAD && le[0].anon_id === anon, { lead, le })
    const plain = await send(PLAIN)
    ok('a form that is not a lead writes none', plain.completed === true && (await db.from('events').select('id').eq('type', 'form_lead').eq('props->>form', PLAIN)).data?.length === 0, plain)
    must(await db.from('form_responses').update({ completed_at: new Date().toISOString() }).eq('id', lead.response_id), 'finish again')
    ok('finishing it again writes no second lead', (await eventsOf('form_lead', String(lead.response_id))).length === 1)
  }

  /* ---- a booking, moved and confirmed again ---- */
  if (await moduleOn('sessions')) {
    const uid = 'conversion-test-' + randomUUID()
    records.push(['booked', uid])
    must(await db.from('bookings').insert({ uid, user_id: userId, email, title: 'Intro call', status: 'pending', start_at: new Date(Date.now() + 86400e3).toISOString() }), 'booking')
    ok('a pending booking writes none', (await eventsOf('booked', uid)).length === 0)
    must(await db.from('bookings').update({ status: 'accepted' }).eq('uid', uid), 'accept')
    must(await db.from('bookings').update({ status: 'rescheduled' }).eq('uid', uid), 'move')
    must(await db.from('bookings').update({ status: 'accepted' }).eq('uid', uid), 'accept again')
    ok('an accepted booking writes one event', (await eventsOf('booked', uid)).length === 1)
  }

  /* ---- the dashboard's goals ---- */
  const sb: any = createClient(S.api, S.anon, { auth: { persistSession: false, autoRefreshToken: false } })
  must(await sb.auth.signInWithPassword({ email: 'admin@example.com', password: 'password123' }), 'sign in')
  const k = must(await sb.rpc('admin_kpis', { days: 1, audience: 'all', tz: 'UTC' }), 'admin_kpis')
  ok('the dashboard counts applications as a goal', (k?.goals?.applications?.n ?? 0) >= 1, k?.goals)
  if (await moduleOn('forms')) ok('and form leads', (k?.goals?.leads?.n ?? 0) >= 1, k?.goals)
  if (await moduleOn('sessions')) ok('and bookings', (k?.goals?.bookings?.n ?? 0) >= 1, k?.goals)
} finally {
  for (const [type, record] of records) await db.from('events').delete().eq('type', type).eq('source', 'server').eq('props->>record', record)
  await db.from('purchases').delete().eq('sku', 'conversion-test')
  await db.from('purchases').delete().in('id', records.filter(([t]) => t === 'purchased').map(([, r]) => r))
  await db.from('admissions').delete().in('id', records.filter(([t]) => t === 'applied').map(([, r]) => r))
  if (probeForms.length) { await db.from('form_responses').delete().in('form', probeForms); await db.from('content').delete().in('path', probeForms.map((slug) => `content/forms/${slug}.md`)); await db.from('compiled').upsert({ path: 'forms', data: formsBefore ?? {} }, { onConflict: 'path' }) }
  await db.from('bookings').delete().in('uid', records.filter(([t]) => t === 'booked').map(([, r]) => r))
  if (userId) { await db.from('events').delete().eq('type', 'signed_up').eq('props->>record', userId); await db.auth.admin.deleteUser(userId) }
}

console.log(`   conversion-events-db: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
