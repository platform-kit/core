/*
 * AN OFFER SOLD ONCE PER PERSON, AT THE DOOR (openspec: offer-once-per-person) — through the real checkout function
 * on the test stack.
 *
 * What it proves before anybody pays: a guest is asked to sign in; more than one at a time is refused; an account
 * holding a paid or suspended purchase of the offer is refused; and a refunded one does not count. The purchase is
 * written with the service role, as a paid checkout's webhook would, and removed afterwards.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { supabaseUrl, localStack, serviceKey } from './supabase-env.mjs'
import { leave, notHere } from './test-stack.mjs'

const note = (m: string) => console.log('offer-once-checkout: ' + m)
const url = supabaseUrl()
const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || ''
if (!url || !anonKey || !localStack()) { note('skipped — no local stack in the environment'); leave(0) }

/* the site's own once-per-person offer, from the catalogue the stack serves */
let offers: Record<string, any> = {}
try { offers = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'supabase/functions/_shared/catalog.json'), 'utf8')).offers || {} } catch { /* none */ }
const once: any = Object.values(offers).find((o: any) => o && o.once === true)
if (!once) { notHere('offer-once-checkout', 'the site sells nothing once per person'); process.exit(0) }

let pass = 0, fail = 0
const ok = (msg: string, cond: unknown, detail: unknown = '') => { if (cond) { pass++; console.log('  ok  ' + msg) } else { fail++; console.log('  FAIL  ' + msg + (detail ? ' — ' + String(detail).slice(0, 300) : '')) } }
const O = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(url, serviceKey(), O)
const as = async (email: string) => { const c = createClient(url, anonKey, O); const { data, error } = await c.auth.signInWithPassword({ email, password: 'password123' }); return error ? null : { token: data.session.access_token, id: data.user.id } }
const checkout = async (body: any, token: string | null) => {
  const r = await fetch(`${url}/functions/v1/create-checkout-session`, { method: 'POST', headers: { apikey: anonKey, 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) })
  return { status: r.status, data: await r.json().catch(() => ({})) }
}

console.log(`\nAN OFFER SOLD ONCE PER PERSON (${once.sku})\n`)
const buyer = await as('free@example.com')
if (!buyer) { note('skipped — the seed has no free@'); leave(0) }
const clear = () => admin.from('purchases').delete().eq('user_id', buyer!.id).eq('key', once.key)
await clear()
const item = [{ sku: once.sku, quantity: 1 }]

const guest = await checkout({ items: item }, null)
ok('a guest is asked to sign in', guest.status === 401 && guest.data.code === 'signin', JSON.stringify(guest))

const two = await checkout({ items: [{ sku: once.sku, quantity: 2 }] }, buyer!.token)
ok('two at a time is refused', two.status === 400 && two.data.code === 'once_quantity', JSON.stringify(two))
const twice = await checkout({ items: [item[0], item[0]] }, buyer!.token)
ok('the same offer twice in one cart is refused', twice.status === 400 && twice.data.code === 'once_quantity', JSON.stringify(twice))

const first = await checkout({ items: item }, buyer!.token)
ok('an account that has never bought it is not refused as having had it', first.data.code !== 'once', JSON.stringify(first))

const { data: row, error: insErr } = await admin.from('purchases').insert({ user_id: buyer!.id, sku: once.sku, key: once.key, kind: once.kind, status: 'paid', amount_total: once.unit_amount, currency: once.currency, title: once.title }).select('id').single()
ok('a paid purchase is written for the buyer', !insErr && row, insErr?.message)
if (row) {
  const again = await checkout({ items: item }, buyer!.token)
  ok('a second purchase is refused', again.status === 409 && again.data.code === 'once', JSON.stringify(again))
  await admin.from('purchases').update({ status: 'suspended' }).eq('id', row.id)
  const suspended = await checkout({ items: item }, buyer!.token)
  ok('a suspended purchase still counts', suspended.status === 409 && suspended.data.code === 'once', JSON.stringify(suspended))
  await admin.from('purchases').update({ status: 'refunded' }).eq('id', row.id)
  const refunded = await checkout({ items: item }, buyer!.token)
  ok('a refunded purchase does not count', refunded.data.code !== 'once', JSON.stringify(refunded))
}
await clear()

console.log(`\n${pass} passed, ${fail} failed`)
if (fail) process.exit(1)
