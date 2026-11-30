/*
 * CONVERSIONS TO META, under Node (openspec: meta-conversion-tracking): the event Meta's Conversions API is sent — the
 * stable event id, the hashed email and account id with no plain email anywhere, the browser ids, address and user agent
 * unhashed, the value in major units — the request itself (one batch, the test event code beside the data), Meta's
 * refusal kept as its message, the retry times, and a promotion's conversions read from Meta's actions. No network: the
 * one fetch is this test's own. The served flow is meta-conversions-db's.
 *
 *   node --import=./build/workspace-ts.mjs modules/social-publishing/tests/meta-conversions.test.mts
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

const env = new Map<string, string>()
;(globalThis as any).Deno = { env: { get: (k: string) => env.get(k) } }
const M = await import('../../../supabase/functions/_shared/social/meta-conversions.mjs')
const hash = (s: string) => createHash('sha256').update(s).digest('hex')

/* ---- one event ---- */
const user = '6f1d2c3b-4a59-4e6f-8a7b-9c0d1e2f3a4b'
const purchase = { key: 'purchased:5b2e8c1d-0000-4000-8000-000000000001', metaEvent: 'Purchase', occurredAt: '2026-11-28T10:00:00Z', email: '  Reader@Example.COM ', userId: user, value: 4900, currency: 'usd',
  match: { fbp: 'fb.1.1764000000000.1234567890', fbc: 'fb.1.1764000000000.IwAR2abc', ip: '203.0.113.9', ua: 'Mozilla/5.0 (Macintosh)' } }
const e: any = await M.eventOf(purchase, 'https://site.example/')
assert.equal(e.event_name, 'Purchase')
assert.equal(e.event_id, purchase.key, 'the event id is the record\'s, the same on every retry')
assert.equal(e.event_time, Date.parse('2026-11-28T10:00:00Z') / 1000, 'seconds')
assert.equal(e.action_source, 'website', 'a browser behind it: a website event')
assert.equal(e.event_source_url, 'https://site.example/')
assert.deepEqual(e.user_data.em, [hash('reader@example.com')], 'the email trimmed, lower-cased, then SHA-256')
assert.deepEqual(e.user_data.external_id, [hash(user)], 'the account id hashed')
assert.equal(e.user_data.fbp, purchase.match.fbp, 'browser ids as they are')
assert.equal(e.user_data.fbc, purchase.match.fbc)
assert.equal(e.user_data.client_ip_address, '203.0.113.9', 'the address never hashed')
assert.equal(e.user_data.client_user_agent, 'Mozilla/5.0 (Macintosh)')
assert.deepEqual(e.custom_data, { value: 49, currency: 'USD' }, 'minor units to major, the currency upper-cased')
const wire = JSON.stringify(e)
assert.ok(!/reader@example\.com/i.test(wire) && !wire.includes(user), 'no plain email or account id anywhere in what is sent')

/* no browser behind it (a subscription renewed, a signed-up account with no match data): system_generated, no URL */
const bare: any = await M.eventOf({ key: 'signed_up:' + user, metaEvent: 'CompleteRegistration', occurredAt: '2026-11-28T10:00:00Z', userId: user, email: 'a@b.co' }, 'https://site.example/')
assert.equal(bare.action_source, 'system_generated')
assert.equal(bare.event_source_url, undefined)
assert.equal(bare.custom_data, undefined, 'no value, no custom data')
assert.equal(bare.user_data.fbp, undefined)

/* ---- the request ---- */
let sent: any = null
;(globalThis as any).fetch = async (url: string, init: any) => { sent = { url, body: JSON.parse(init.body) }; return new Response(JSON.stringify({ events_received: 2 }), { status: 200 }) }
const r = await M.send({ pixelId: '1234567890', token: 'EAAtok', events: [e, bare], testEventCode: 'TEST123' })
assert.equal(r.received, 2)
assert.match(sent.url, /^https:\/\/graph\.facebook\.com\/v27\.0\/1234567890\/events\?access_token=EAAtok$/)
assert.equal(sent.body.data.length, 2)
assert.equal(sent.body.test_event_code, 'TEST123', 'beside the data, not in an event')
await M.send({ pixelId: '1234567890', token: 'EAAtok', events: [e] })
assert.equal('test_event_code' in sent.body, false, 'none when none is set')
await assert.rejects(M.send({ pixelId: '1', token: 't', events: Array.from({ length: M.BATCH + 1 }, () => e) }), /At most 500/)
;(globalThis as any).fetch = async () => new Response(JSON.stringify({ error: { code: 100, message: 'Invalid parameter', error_user_msg: 'The event time is too old.' } }), { status: 400 })
await assert.rejects(M.send({ pixelId: '1', token: 't', events: [e] }), (x: any) => x.code === '100' && x.message === 'The event time is too old.', 'Meta\'s own words kept')

/* ---- the mock sends nothing ---- */
let called = false
;(globalThis as any).fetch = async () => { called = true; return new Response('{}') }
env.set('META_MOCK', '1')
assert.deepEqual(await M.send({ pixelId: '1', token: 't', events: [e] }), { received: 1 })
await assert.rejects(M.send({ pixelId: '1', token: 't', events: [e], testEventCode: 'MOCKFAIL' }), /mock refusing/)
assert.equal(called, false, 'no request under the mock')
env.delete('META_MOCK')

/* ---- retries: 2, 4, 8 minutes, then failed ---- */
const now = Date.parse('2026-11-28T10:00:00Z')
assert.equal(M.retryAt(1, now), new Date(now + 2 * 60000).toISOString())
assert.equal(M.retryAt(3, now), new Date(now + 8 * 60000).toISOString())
assert.equal(M.retryAt(4, now), null, 'after the third retry, failed')

/* ---- a promotion's conversions, from Meta's actions ---- */
assert.deepEqual(M.conversionsOf({ post_engagement: 210, lead: 4, submit_application: 1, 'offsite_conversion.fb_pixel_purchase': 2 }, { 'offsite_conversion.fb_pixel_purchase': 98.5 }), { leads: 4, applications: 1, purchases: 2, purchaseValue: 9850 })
assert.deepEqual(M.conversionsOf({ 'offsite_conversion.fb_pixel_lead': 3 }), { leads: 3, applications: null, purchases: null, purchaseValue: null }, 'none counted is none, not zero')

console.log('✔ meta-conversions: the event, the hashing, the request, the mock, retries, promotion conversions')
