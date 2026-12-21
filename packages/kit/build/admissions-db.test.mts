/*
 * WHAT COMES BEFORE AN OFFER'S CHECKOUT, AGAINST THE STACK (openspec: applications-and-intro-calls) — the served
 * functions, the database and the mail catcher, one scenario of the requirement at a time.
 *
 * The probe's offers, booking types and form are written where the functions read them (public.compiled, and the form's
 * own row of public.content), so no site has to sell a gated offer for this to be checked; the rows the stack had are
 * put back. A call is booked through book-session at one of the coach's own times and then moved into the past, which
 * is the one thing a test cannot wait for; the hourly job itself opens what was held.
 *
 *   npx platformkit test --e2e --only demo --run packages/kit/build/admissions-db.test.mts
 */
import fs from 'node:fs'
import path from 'node:path'
import pg from 'pg'
import { createClient } from '@supabase/supabase-js'
import { requireStack, moduleOn, notHere } from './test-stack.mjs'
import { parseForm, fieldContract } from '../src/lib/forms/parse.js'
import type { Database } from '../supabase/functions/_shared/database.types.js'

const S: any = requireStack('admissions-db')
for (const m of ['store', 'sessions', 'forms', 'emails', 'funnels']) if (!(await moduleOn(m))) { notHere('admissions-db', `the ${m} module is off`); process.exit(0) }
let pass = 0, fail = 0
const ok = (msg: string, cond: unknown, detail: unknown = '') => { if (cond) pass++; else { fail++; console.log('  FAIL  ' + msg + (detail ? ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 400) : '')) } }
const O = { auth: { persistSession: false, autoRefreshToken: false } }
const db: any = createClient<Database>(S.api, S.service, O)
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const until = async <T,>(read: () => Promise<T>, good: (v: T) => boolean, tries = 20): Promise<T> => { let v = await read(); for (let i = 0; i < tries && !good(v); i++) { await wait(1000); v = await read() } return v }

console.log("\nWHAT COMES BEFORE AN OFFER'S CHECKOUT\n")

const T = 'probe' + Date.now().toString(36)
const FORM = `${T}-form`, ROW = `content/forms/${FORM}.md`
const SOURCE = '#! page = form-slides\n\nwhy* = TextInput(| question = Why now?)\n'
const model = parseForm(SOURCE)
if (model.errors.length) { console.log('admissions-db: the probe form does not parse —', model.errors); process.exit(1) }

const { data: rows } = await db.from('compiled').select('path, data').in('path', ['catalog', 'forms'])
const had = Object.fromEntries((rows ?? []).map((r: any) => [r.path, r.data]))
const base = had.catalog ?? JSON.parse(fs.readFileSync(path.join(process.cwd(), 'supabase/functions/_shared/catalog.json'), 'utf8'))
const type = (slug: string) => ({ title: 'A probe call', slug, event: slug, scheduler: 'native', username: null, requires: 'anyone', below: null, weekly: 0, monthly: 0, sku: null, duration: 30, hosts: ['coach@example.com'], rota: [], team: null, assign: 'round-robin', confirm: false, repeat: null, lengths: [], name: null, page: {}, form: null, interval: 0, offset: 0, windowDays: 0, windowFrom: null, windowTo: null, limits: {}, seats: 0, buffer: 0, schedule: null, notice: 0, where: { kind: 'none' }, record: false, hours: null, repeats: null })
const offer = (sku: string, before: any) => ({ sku, key: sku, title: `Offer ${sku}`, kind: 'files', billing: 'once', period: null, unit_amount: 800, currency: 'usd', tier: null, rank: null, book: null, before: { call: null, callRequired: false, apply: null, review: null, openDays: 0, gated: true, ...before } })
/* one offer per way in */
const CALL = `${T}-call`, REVIEWED = `${T}-reviewed`, OPEN = `${T}-none`, BOTH = `${T}-both`, SEEN = `${T}-seen`
const offers = [
  offer(CALL, { call: `${T}-c1`, callRequired: true, openDays: 14 }),
  offer(REVIEWED, { apply: FORM, review: 'person', call: `${T}-c2`, openDays: 7 }),
  offer(OPEN, { apply: FORM, review: 'none' }),
  offer(BOTH, { apply: FORM, review: 'person', call: `${T}-c3`, callRequired: true }),
  offer(SEEN, { apply: FORM, review: 'none', call: `${T}-c4`, callRequired: true }),
]
const catalog = { ...base, offers: { ...base.offers, ...Object.fromEntries(offers.map((o) => [o.sku, o])) }, sessions: [...(base.sessions ?? []), ...['c1', 'c2', 'c3', 'c4'].map((c) => type(`${T}-${c}`))] }
const forms = { ...(had.forms ?? {}), [FORM]: { title: 'Probe', fields: fieldContract(model), kit: model.kit, settings: { page: model.settings.page }, api: {} } }

type Who = { id: string; email: string; token: string }
const people: Who[] = [], bookings: string[] = []
async function signedIn(email: string) {
  const c = createClient<Database>(S.api, S.anon, O)
  const { data, error } = await c.auth.signInWithPassword({ email, password: 'password123' })
  if (error || !data.session) throw new Error(`${email}: ${error?.message}`)
  return { id: data.user.id, email, token: data.session.access_token }
}
async function reader(name: string) {
  const email = `${T}-${name}@example.com`
  const { error } = await db.auth.admin.createUser({ email, password: 'password123', email_confirm: true })
  if (error) throw new Error(email + ': ' + error.message)
  const w = await signedIn(email); people.push(w); return w
}
const call = async (who: Who | null, name: string, body: unknown) => {
  const r = await fetch(`${S.functions}/${name}`, { method: 'POST', headers: { apikey: S.anon, 'content-type': 'application/json', ...(who ? { authorization: 'Bearer ' + who.token } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as any }
}
const apply = async (who: Who, sku: string) => {
  const fd = new FormData(); fd.set('_form', FORM); fd.set('_slide', '0'); fd.set('_end', 'true'); fd.set('_hidden', JSON.stringify({ offer: sku })); fd.set('why', 'Because it is time.')
  const r = await fetch(`${S.functions}/form`, { method: 'POST', headers: { apikey: S.anon, authorization: 'Bearer ' + who.token }, body: fd, signal: AbortSignal.timeout(60000) })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as any }
}
const row = async (who: Who, sku: string) => (await db.from('admissions').select('*').eq('user_id', who.id).eq('sku', sku).maybeSingle()).data
const checkout = (who: Who | null, sku: string) => call(who, 'create-checkout-session', { items: [{ sku, quantity: 1 }] })
/* refused by the gate, and nothing opened at a payment provider; or let past it, whatever the provider then says */
const shut = (r: any) => (r.status === 403 || r.status === 401) && r.body.code === 'admission' && !r.body.url && !r.body.checkoutId
const past = (r: any) => r.body.code !== 'admission'
/* the letters somebody has been sent whose subject matches, read whole */
const letters = async (to: string, re: RegExp) => {
  const { messages = [] } = await (await fetch(`${S.mail}/api/v1/search?limit=50&query=${encodeURIComponent('to:' + to)}`)).json() as any
  return Promise.all(messages.filter((m: any) => re.test(m.Subject)).map(async (m: any) => (await fetch(`${S.mail}/api/v1/message/${m.ID}`)).json())) as Promise<any[]>
}
const letter = async (to: string, re: RegExp) => (await until(() => letters(to, re), (l) => l.length > 0, 10))[0]
const says = (m: any, text: string) => !!m && (String(m.HTML) + String(m.Text)).includes(text)
/* the call, at the first of the coach's own times still open */
async function book(who: Who, slug: string) {
  const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
  const s = await call(who, 'session-slots', { event: slug, from: day(2), to: day(12), timeZone: 'UTC' })
  const start = Object.values<any>(s.body.slots ?? {}).flat()[0]
  if (!start) throw new Error('no open time: ' + JSON.stringify(s).slice(0, 300))
  const b = await call(who, 'book-session', { event: slug, start, timeZone: 'UTC' })
  if (b.status !== 200) throw new Error('book-session: ' + JSON.stringify(b).slice(0, 300))
  bookings.push(b.body.booking.uid); return b.body.booking.uid as string
}
const happened = (uid: string) => db.from('bookings').update({ start_at: new Date(Date.now() - 36e5).toISOString(), end_at: new Date(Date.now() - 18e5).toISOString() }).eq('uid', uid)
const sql = new pg.Client({ connectionString: S.db })
const hourly = () => sql.query('select public.run_admissions_sweep()')
const inAudience = async (who: Who, state: string, sku: string) => (await db.rpc('email_audience_match', { uid: who.id, rules: { admission: [state], abandoned_offer: [sku] } })).data === true

try {
  await sql.connect()
  for (const [p, data] of [['catalog', catalog], ['forms', forms]] as const) {
    const { error } = await db.from('compiled').upsert({ path: p, data }, { onConflict: 'path' })
    if (error) throw new Error('compiled: ' + error.message)
  }
  const { error: unwritten } = await db.from('content').insert({ path: ROW, text: SOURCE, pending: false, published_at: new Date().toISOString() })
  if (unwritten) throw new Error('content: ' + unwritten.message)
  const coach = await signedIn('coach@example.com'), admin = await signedIn('admin@example.com')
  const ada = await reader('ada'), ben = await reader('ben'), cy = await reader('cy')
  /* each function re-reads the compiled rows within a few seconds: asked until it knows the probe's offers */
  await until(() => checkout(ada, REVIEWED), (r) => r.body.code === 'admission')

  /* ---- a direct checkout request without approval ---- */
  for (const o of [CALL, REVIEWED, OPEN, BOTH]) { const r = await checkout(ada, o); ok(`checkout refuses ${o.slice(T.length + 1)} with no admission`, shut(r), r) }
  ok('and a visitor', shut(await checkout(null, REVIEWED)))

  /* ---- an application, reviewed ---- */
  const sent = await until(() => apply(ada, REVIEWED), (r) => r.body?.code !== 'form')
  ok('an application is taken', sent.status === 200 && (await row(ada, REVIEWED))?.status === 'applied', sent)
  ok('the applicant is told it arrived', await letter(ada.email, /application/i))
  ok('the administrators are told, with the way to the queue', says((await until(() => letters('admin@example.com', new RegExp(REVIEWED)), (l) => l.length > 0, 10))[0], '/admin/applications'))
  ok('and so is the host of its call', await letter('coach@example.com', new RegExp(REVIEWED)))
  ok('checkout stays shut while it waits', shut(await checkout(ada, REVIEWED)))
  ok('and the audience has them as applied, not open', await inAudience(ada, 'applied', REVIEWED) && !(await inAudience(ada, 'open', REVIEWED)))
  await apply(ben, REVIEWED)

  /* ---- the queue ---- */
  const queue = await call(coach, 'admissions', { op: 'list' })
  const listed = (queue.body.items ?? []).filter((x: any) => x.sku === REVIEWED)
  ok("the call's host sees both applications", listed.length === 2, queue.body)
  ok('with their answers', listed.every((x: any) => x.answers.some((a: any) => a.field === 'why' && a.value === 'Because it is time.')), listed)
  ok('an ordinary reader sees no queue', (await call(cy, 'admissions', { op: 'list' })).status === 403)
  const idOf = async (w: Who, sku: string) => (await row(w, sku)).id
  ok('nor decides on one', (await call(ada, 'admissions', { op: 'decide', id: await idOf(ada, REVIEWED), act: 'approve' })).status === 403)

  /* ---- approved ---- */
  const yes = await call(coach, 'admissions', { op: 'decide', id: await idOf(ada, REVIEWED), act: 'approve', note: 'We start in the spring.' })
  ok('the host approves it', yes.status === 200 && yes.body.admission?.status === 'open', yes)
  const approved = await letter(ada.email, /approved/i)
  ok('they are sent the note', says(approved, 'We start in the spring.'), approved?.Text)
  ok('and the link to checkout', says(approved, `/checkout/${REVIEWED}`), approved?.Text)
  ok('checkout lets them past', past(await checkout(ada, REVIEWED)))
  ok('and nobody else', shut(await checkout(ben, REVIEWED)))
  ok('the audience has them as open', await inAudience(ada, 'open', REVIEWED))

  /* ---- declined ---- */
  const no = await call(admin, 'admissions', { op: 'decide', id: await idOf(ben, REVIEWED), act: 'decline', note: 'Not this year.' })
  ok('an administrator declines the other', no.status === 200 && no.body.admission?.status === 'declined', no)
  ok('they are told, with the note', says(await letter(ben.email, /About your application/), 'Not this year.'))
  ok('and cannot check out', shut(await checkout(ben, REVIEWED)))
  const again = await apply(ben, REVIEWED)
  ok('applying again reopens nothing', again.status === 200 && (await row(ben, REVIEWED)).status === 'declined', again)

  /* ---- the time runs out, and a reviewer reopens it ---- */
  const days = (iso: string) => Math.round((Date.parse(iso) - Date.now()) / 864e5)
  ok("it opened for the offer's own seven days", days((await row(ada, REVIEWED)).open_until) === 7)
  await db.from('admissions').update({ open_until: new Date(Date.now() - 6e4).toISOString() }).eq('user_id', ada.id).eq('sku', REVIEWED)
  ok('past its time checkout refuses, before any sweep has run', shut(await checkout(ada, REVIEWED)))
  await hourly()
  ok('and the hourly job marks it expired', (await row(ada, REVIEWED)).status === 'expired')
  const back = await call(coach, 'admissions', { op: 'decide', id: await idOf(ada, REVIEWED), act: 'reopen' })
  ok('a reviewer reopens it', back.status === 200 && past(await checkout(ada, REVIEWED)), back)

  /* ---- paying uses it up, and the follow-up stops ---- */
  const { error: unpaid } = await db.from('purchases').insert({ user_id: ada.id, email: ada.email, sku: REVIEWED, key: REVIEWED, kind: 'files', amount_total: 800, currency: 'usd', status: 'paid', stripe_checkout_session_id: `cs_test_${T}` })
  ok('a payment is recorded', !unpaid, unpaid?.message)
  ok('it uses the admission up', (await row(ada, REVIEWED)).status === 'used')
  ok('and the audience lets them go', !(await inAudience(ada, 'open', REVIEWED)))

  /* ---- no review needed ---- */
  await apply(cy, OPEN)
  ok('with no review, sending the application opens checkout', (await row(cy, OPEN))?.status === 'open' && past(await checkout(cy, OPEN)))
  ok('and they are sent the link', says(await letter(cy.email, new RegExp(`${OPEN} is approved`)), `/checkout/${OPEN}`))

  /* ---- a required call, held ---- */
  const first = await book(ada, `${T}-c1`)
  ok('booking a required call starts the admission', (await row(ada, CALL))?.status === 'booked')
  await hourly(); await wait(1500)
  ok('a call still ahead opens nothing', (await row(ada, CALL)).status === 'booked' && shut(await checkout(ada, CALL)))
  await happened(first); await hourly()
  const held = await until(() => row(ada, CALL), (r: any) => r.status === 'open')
  ok('once it was held, the hourly job opens checkout', held.status === 'open' && past(await checkout(ada, CALL)), held)
  ok("for the offer's own fourteen days", held.open_until && days(held.open_until) === 14, held.open_until)
  const opened = await letter(ada.email, new RegExp(`Checkout for .*${CALL}`))
  ok('they are emailed the link', says(opened, `/checkout/${CALL}`), opened?.Text)
  ok('under a subject of its own', opened?.Subject === `Checkout for Offer ${CALL} is open`, opened?.Subject)
  ok('in words for a call, not an application', opened && !/you applied|your application/i.test(opened.HTML), opened?.Text)
  await hourly(); await wait(1500)
  ok('and only once', (await letters(ada.email, new RegExp(`Checkout for .*${CALL}`))).length === 1)
  ok('the sweep answers nobody but the service', (await call(ada, 'admissions', { op: 'sweep' })).status === 401)

  /* ---- not a fit, before the sweep and after it ---- */
  ok('the host says a reader is not a fit, once the sweep has opened it', (await call(coach, 'admissions', { op: 'not-a-fit', booking: first })).status === 200 && (await row(ada, CALL)).status === 'closed')
  ok('…which shuts checkout', shut(await checkout(ada, CALL)))
  ok('…and tells them', await letter(ada.email, new RegExp(`About .*${CALL}`)))
  const second = await book(ben, `${T}-c1`)
  await happened(second)
  const unfit = await call(coach, 'admissions', { op: 'not-a-fit', booking: second })
  ok('and before it has', unfit.status === 200 && (await row(ben, CALL)).status === 'closed', unfit)
  await hourly(); await wait(1500)
  ok('…which the sweep leaves shut', (await row(ben, CALL)).status === 'closed' && shut(await checkout(ben, CALL)))
  ok('…and tells them', await letter(ben.email, new RegExp(`About .*${CALL}`)))
  ok('nobody but the host or an administrator may say it', (await call(cy, 'admissions', { op: 'not-a-fit', booking: second })).status === 403)

  /* ---- apply, then talk, then pay ---- */
  await apply(ada, BOTH)
  const on = await call(admin, 'admissions', { op: 'decide', id: await idOf(ada, BOTH), act: 'approve' })
  ok('approval leads to the call, not to checkout', on.body.admission?.status === 'approved' && shut(await checkout(ada, BOTH)), on)
  ok('and the email says so', says(await letter(ada.email, new RegExp(`${BOTH} is approved`)), 'Checkout opens after your call'))
  const third = await book(ada, `${T}-c3`)
  ok('booking it keeps checkout shut', (await row(ada, BOTH)).status === 'booked' && shut(await checkout(ada, BOTH)))
  await happened(third); await hourly()
  ok('holding it opens checkout', (await until(() => row(ada, BOTH), (r: any) => r.status === 'open')).status === 'open' && past(await checkout(ada, BOTH)))
  /* the call booked before the application was read */
  await apply(ben, BOTH); await book(ben, `${T}-c3`)
  const early = await call(admin, 'admissions', { op: 'decide', id: await idOf(ben, BOTH), act: 'approve' })
  ok('approving somebody whose call is still ahead waits for the call', early.body.admission?.status === 'booked' && shut(await checkout(ben, BOTH)), early)
  /* no review, and a required call */
  await apply(cy, SEEN)
  ok('with no review and a required call, applying goes straight on to the call', (await row(cy, SEEN))?.status === 'approved' && shut(await checkout(cy, SEEN)))

  /* ---- who sees whose ---- */
  const mine = createClient<Database>(S.api, S.anon, { ...O, global: { headers: { Authorization: 'Bearer ' + ben.token } } })
  const { data: own } = await mine.from('admissions').select('user_id')
  ok('a reader reads their own rows and nobody else\'s', own && own.length === 3 && own.every((r) => r.user_id === ben.id), own)
  const boss = createClient<Database>(S.api, S.anon, { ...O, global: { headers: { Authorization: 'Bearer ' + admin.token } } })
  const { data: seen } = await boss.rpc('admin_person', { p_user: ben.id }) as any
  ok("a person's admin view shows their admissions, as they stand", (seen?.admissions ?? []).length === 3 && seen.admissions.some((a: any) => a.sku === REVIEWED && a.status === 'declined' && a.note === 'Not this year.'), seen?.admissions)
} catch (e: any) {
  fail++; console.log('  FAIL  ' + (e?.stack || e))
} finally {
  await sql.end().catch(() => {})
  if (bookings.length) await db.from('bookings').delete().in('uid', bookings)
  await db.from('purchases').delete().eq('sku', REVIEWED)
  for (const w of people) await db.auth.admin.deleteUser(w.id).catch(() => {})
  await db.from('form_responses').delete().eq('form', FORM)
  await db.from('content').delete().eq('path', ROW)
  for (const p of ['catalog', 'forms']) {
    if (had[p]) await db.from('compiled').upsert({ path: p, data: had[p] }, { onConflict: 'path' })
    else await db.from('compiled').delete().eq('path', p)
  }
}

console.log(`\nadmissions-db: ${pass} passed, ${fail} failed\n`)
process.exit(fail ? 1 : 0)
