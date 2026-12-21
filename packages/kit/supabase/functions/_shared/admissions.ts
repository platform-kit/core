/*
 * ADMISSIONS: WHERE A PERSON STANDS WITH AN OFFER THAT GATES ITS CHECKOUT (openspec: applications-and-intro-calls).
 *
 * The record and its paths are in 47-admissions.sql; this is what the functions do around it: start one when an
 * application arrives, move one when a reviewer decides or a call is booked, and send the four emails (received,
 * to the applicant and to the reviewers; approved; declined). The reviewers are the site's administrators and the
 * hosts of the offer's call. The hourly sweep opens the admissions whose required call was held. Nothing here throws into the caller: an email that fails is logged, and the
 * admission stands.
 */
import { admin, appUrl } from './lib.ts'
import { offer } from './offers.ts'
import { of } from './compiled.ts'
import { sendEmail } from './email.ts'

export type Gate = { call: string | null; callRequired: boolean; apply: string | null; review: 'person' | 'none' | null; openDays: number; gated: boolean }
export const gateOf = (sku: string): Gate | null => ((offer(sku) as any)?.before as Gate) ?? null

/* the offer this application is for: the one the page named (the Apply page names it), or the only offer that asks for
   this form. A form two offers share, sent without naming one, applies to neither rather than to both. */
export function offersApplyingWith(form: string, named = ''): string[] {
  const all = Object.values<any>(of<Record<string, any>>('catalog').offers ?? {}).filter((o) => o?.before?.apply === form).map((o) => o.sku as string)
  if (named && all.includes(named)) return [named]
  return all.length === 1 ? all : []
}
/* whether a form is any offer's application, so it asks for an account */
export const isApplication = (form: string) => Object.values<any>(of<Record<string, any>>('catalog').offers ?? {}).some((o) => o?.before?.apply === form)
/* the offer whose call is this booking type */
export function offerCalling(type: string): string | null {
  const o = Object.values<any>(of<Record<string, any>>('catalog').offers ?? {}).find((x) => x?.before?.call === type)
  return o ? o.sku : null
}

async function person(userId: string): Promise<{ email: string; name: string } | null> {
  const { data } = await admin.from('profiles').select('email, display_name').eq('id', userId).maybeSingle()
  return data?.email ? { email: data.email, name: String(data.display_name ?? '').split(' ')[0] ?? '' } : null
}
/* who reviews an offer's applications: every administrator, and whoever hosts its call */
export async function reviewersOf(sku: string): Promise<string[]> {
  const { data } = await admin.from('profiles').select('email').eq('role', 'admin')
  const out = new Set<string>((data ?? []).map((r: any) => String(r.email || '').toLowerCase()).filter(Boolean))
  const call = gateOf(sku)?.call
  if (call) {
    const t = (of<Record<string, any>>('catalog').sessions ?? []).find((s: any) => s.slug === call)
    for (const h of t?.hosts ?? []) out.add(String(h).toLowerCase())
  }
  return [...out]
}
/* whether this person may review this offer's applications */
export async function mayReview(userId: string, sku: string): Promise<boolean> {
  const { data } = await admin.from('profiles').select('email, role').eq('id', userId).maybeSingle()
  if (!data) return false
  if (data.role === 'admin') return true
  return (await reviewersOf(sku)).includes(String(data.email || '').toLowerCase())
}

const title = (sku: string) => String((offer(sku) as any)?.title || sku)
const checkoutUrl = (sku: string) => `${appUrl()}/checkout/${encodeURIComponent(sku)}`
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '')

/* the email that says yes: checkout is open, or — where a required call is still to come — the call is next. An offer
   whose only gate is the call has no application to speak of, and the design says so ({{#if applied}}, {{#if call}}). */
async function tellOpen(a: any, note = '') {
  const who = await person(a.user_id)
  if (who) await sendEmail(who.email, 'application-approved', { name: who.name, what: title(a.sku), note, until: day(a.open_until ?? null), applied: !!a.response_id, call: a.status !== 'open', url: checkoutUrl(a.sku) }).catch(() => false)
}
/* whether the call this admission is on has taken place: over, not cancelled, and not a no-show (admissions_held, for one) */
async function callHeld(bookingId: string | null): Promise<'held' | 'ahead' | null> {
  if (!bookingId) return null
  const { data: b } = await admin.from('bookings').select('status, end_at, no_show').eq('uid', bookingId).maybeSingle()
  if (!b || b.no_show || !['pending', 'accepted', 'ended'].includes(String(b.status))) return null
  return b.status !== 'pending' && b.end_at && new Date(b.end_at) <= new Date() ? 'held' : 'ahead'
}
const move = (id: string, to: string, o: { by?: string; note?: string; days?: number } = {}) =>
  admin.rpc('admission_move', { p_id: id, p_to: to, p_by: o.by ?? null, p_note: o.note || null, p_open_days: o.days || 0 })
/* approved where a required call follows: it is booked already, held already, or still to book */
async function approve(cur: any, g: Gate, o: { by?: string; note?: string } = {}) {
  const call = await callHeld(cur.booking_id)
  if (call === 'held') return move(cur.id, 'open', { ...o, days: g.openDays })
  const yes = await move(cur.id, 'approved', o)
  return yes.error || call !== 'ahead' ? yes : move(cur.id, 'booked', o)
}

/* an application arrives: the admission starts, and the applicant and the reviewers hear of it */
export async function applied(userId: string, sku: string, responseId: string) {
  const g = gateOf(sku)
  if (!g || !g.apply) return null
  const open = g.review === 'none' && !g.callRequired
  const { data: a, error } = await admin.rpc('admission_apply', { p_user: userId, p_sku: sku, p_response: responseId, p_open: open, p_open_days: g.openDays || 0 })
  if (error) { console.warn('admission: apply', error.message); return null }
  /* no one reviews it, and a required call follows: straight on to the call */
  if (g.review === 'none' && g.callRequired && a?.status === 'applied') {
    const { data: on, error: e } = await approve(a, g)
    if (e) { console.warn('admission: apply', e.message); return a }
    await tellOpen(on)
    return on
  }
  if (a?.status === 'open') { await tellOpen(a); return a }
  if (a?.status !== 'applied') return a   /* applying again reopens nothing (admission_apply), so nobody is told it did */
  const who = await person(userId)
  if (who) await sendEmail(who.email, 'application-received', { name: who.name, what: title(sku), url: checkoutUrl(sku) }).catch(() => false)
  for (const r of await reviewersOf(sku)) await sendEmail(r, 'application-review', { who: who?.email ?? userId, what: title(sku), url: `${appUrl()}/admin/applications` }).catch(() => false)
  return a
}

/* a reviewer decides: approve (open, or on to the call where a required one is still ahead), decline, close or reopen.
   Approving somebody already waiting on their call opens checkout without it. Declining once a call is booked, or
   checkout is open, closes it (the host's "Not a fit"): the person is told no either way. */
export async function decide(id: string, act: 'approve' | 'decline' | 'close' | 'reopen', by: string, note = '') {
  const { data: cur } = await admin.from('admissions').select('*').eq('id', id).maybeSingle()
  if (!cur) return { error: 'no such application' }
  const g = gateOf(cur.sku)
  const { data: a, error } = act === 'approve' && g?.callRequired && cur.status === 'applied' ? await approve(cur, g, { by, note })
    : act === 'decline' ? await move(id, ['booked', 'open'].includes(cur.status) ? 'closed' : 'declined', { by, note })
    : act === 'close' ? await move(id, 'closed', { by, note })
    : await move(id, 'open', { by, note, days: g?.openDays })
  if (error) return { error: error.message }
  if (act === 'approve' || act === 'reopen') await tellOpen(a, note)
  if (act === 'decline') {
    const who = await person(cur.user_id)
    if (who) await sendEmail(who.email, 'application-declined', { name: who.name, what: title(cur.sku), note, applied: !!cur.response_id, url: `${appUrl()}/pricing` }).catch(() => false)
  }
  return { admission: a }
}

/* the hourly sweep: each required call that was held opens its admission, for as long as the offer says, and the person
   is sent the link. The move is refused to a second run, so nobody is told twice. */
export async function openHeld(): Promise<number> {
  const { data: due, error } = await admin.rpc('admissions_held')
  if (error) throw new Error('admissions_held: ' + error.message)
  let n = 0
  for (const d of due ?? []) {
    const { data: a, error: e } = await move(d.id, 'open', { days: gateOf(d.sku)?.openDays })
    if (e) { console.warn('admission: held', e.message); continue }
    await tellOpen(a)
    n++
  }
  return n
}

/* a call booked for an offer that names it: kept on the admission */
export async function callBooked(userId: string, type: string, bookingId: string) {
  const sku = offerCalling(type)
  if (!sku) return null
  const g = gateOf(sku)!
  const { data, error } = await admin.rpc('admission_booked', { p_user: userId, p_sku: sku, p_booking: bookingId, p_required: !!g.callRequired })
  if (error) { console.warn('admission: booked', error.message); return null }
  return data
}
/* the same, for a booking cal.com made outside the app: matched by its event type's slug */
export async function callBookedByEvent(userId: string, event: string, bookingUid: string) {
  const t = (of<Record<string, any>>('catalog').sessions ?? []).find((s: any) => s.event === event || s.slug === event)
  return t ? callBooked(userId, t.slug, bookingUid) : null
}
