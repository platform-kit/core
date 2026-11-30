/*
 * META'S CONVERSIONS API (openspec: meta-conversion-tracking): the site's conversions, sent from the server.
 *
 * Meta's reference (developers.facebook.com, Conversions API, "Using the API" and "Customer information parameters"):
 * POST /{pixel-id}/events with the access token, `data` up to 1,000 events, each no older than seven days, and a
 * `test_event_code` beside `data` while testing in Events Manager. Each event: `event_name`, `event_time` (seconds),
 * `event_id` (what Meta deduplicates a server and a browser event by), `action_source`, `event_source_url`, `user_data`
 * and `custom_data` (value in major units, currency). In `user_data` the email and the account id are SHA-256 hashes —
 * the email trimmed and lower-cased first — and the browser ids (`fbp`, `fbc`), the address and the user agent are sent
 * as they are, never hashed. A website event needs the user agent; a conversion with no browser behind it is
 * `system_generated`.
 *
 * META_MOCK=1 sends nothing: it answers as Meta does, and a test event code of MOCKFAIL answers as Meta refusing — what
 * the tests and a local stack use.
 */
const VERSION = 'v27.0'
const GRAPH = `https://graph.facebook.com/${VERSION}`
const env = (k: string) => { try { return (globalThis as any).Deno?.env.get(k) ?? (globalThis as any).process?.env?.[k] ?? '' } catch { return '' } }
export const metaMock = () => env('META_MOCK') === '1'
export const BATCH = 500

export type Conversion = {
  key: string                  /* <type>:<record> — the event id */
  metaEvent: string            /* CompleteRegistration, Lead, SubmitApplication, Schedule, Purchase, Subscribe */
  occurredAt: string
  email?: string | null
  userId?: string | null
  value?: number | null        /* minor units */
  currency?: string | null
  match?: { fbp?: string | null; fbc?: string | null; ip?: string | null; ua?: string | null } | null
}

export async function sha256(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}
export const normalEmail = (e: string) => e.trim().toLowerCase()

/* one event as Meta takes it: no plain email or id anywhere in it */
export async function eventOf(c: Conversion, sourceUrl: string | null) {
  const m = c.match ?? {}
  const user: Record<string, unknown> = {}
  if (c.email && c.email.includes('@')) user.em = [await sha256(normalEmail(c.email))]
  if (c.userId) user.external_id = [await sha256(c.userId)]
  if (m.fbp) user.fbp = m.fbp
  if (m.fbc) user.fbc = m.fbc
  if (m.ip) user.client_ip_address = m.ip
  if (m.ua) user.client_user_agent = m.ua
  const web = !!m.ua
  const e: Record<string, unknown> = {
    event_name: c.metaEvent,
    event_time: Math.floor(Date.parse(c.occurredAt) / 1000),
    event_id: c.key,
    action_source: web ? 'website' : 'system_generated',
    user_data: user,
  }
  if (web && sourceUrl) e.event_source_url = sourceUrl
  if (c.value != null && c.currency) e.custom_data = { value: Math.round(Number(c.value)) / 100, currency: String(c.currency).toUpperCase() }
  return e
}

export class MetaConversionsError extends Error {
  code: string
  constructor(code: string, message: string) { super(message); this.code = code }
}

/* one request of up to BATCH events; Meta's own message when it refuses */
export async function send(input: { pixelId: string; token: string; events: Record<string, unknown>[]; testEventCode?: string | null }) {
  if (!input.events.length) return { received: 0 }
  if (input.events.length > BATCH) throw new MetaConversionsError('batch', `At most ${BATCH} events a request.`)
  if (metaMock()) {
    if (input.testEventCode === 'MOCKFAIL') throw new MetaConversionsError('100', 'Invalid parameter (the mock refusing, as Meta would)')
    return { received: input.events.length }
  }
  const body: Record<string, unknown> = { data: input.events }
  if (input.testEventCode) body.test_event_code = input.testEventCode
  const res = await fetch(`${GRAPH}/${encodeURIComponent(input.pixelId)}/events?access_token=${encodeURIComponent(input.token)}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
  const data: any = await res.json().catch(() => ({}))
  if (!res.ok || data?.error) {
    const e = data?.error ?? {}
    throw new MetaConversionsError(String(e.code ?? res.status), String(e.error_user_msg || e.message || `Meta answered ${res.status}`))
  }
  return { received: Number(data.events_received ?? input.events.length) }
}

/* when a failed send is tried again: 2, 4, 8 minutes; after the third retry it is failed */
export const RETRIES = 3
export const retryAt = (attempts: number, now = Date.now()) => attempts > RETRIES ? null : new Date(now + 2 ** attempts * 60000).toISOString()

/* Meta's insights actions as a promotion's conversions: leads, applications, purchases and what the purchases came to */
export function conversionsOf(actions: Record<string, number>, values: Record<string, number> = {}) {
  const first = (keys: string[], from: Record<string, number>) => { for (const k of keys) if (from[k] != null) return Number(from[k]); return null }
  return {
    leads: first(['lead', 'offsite_conversion.fb_pixel_lead', 'onsite_conversion.lead_grouped'], actions),
    applications: first(['submit_application', 'offsite_conversion.fb_pixel_submit_application'], actions),
    purchases: first(['purchase', 'offsite_conversion.fb_pixel_purchase', 'omni_purchase'], actions),
    purchaseValue: (() => { const v = first(['purchase', 'offsite_conversion.fb_pixel_purchase', 'omni_purchase'], values); return v == null ? null : Math.round(v * 100) })(),
  }
}
