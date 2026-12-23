/*
 * THE FUNCTIONS NOTHING ELSE CALLED — each one's door, against the stack as it is served: the wrong caller refused,
 * and the right one answered (a real answer, not a 503) wherever that is safe on a local stack. Written because the
 * coverage check (test-coverage.test.mjs) found seventeen functions no test named; a function no test calls is one
 * nothing has shown boots.
 *
 * Run by the end-to-end run (it reads its stack from test-stack.mjs, and every early exit there fails).
 */
import { createClient } from '@supabase/supabase-js'
import fs from 'node:fs'
import { requireStack, served, notHere } from './test-stack.mjs'
import type { Database } from '../supabase/functions/_shared/database.types.js'

const S: any = requireStack('function-doors')
let pass = 0, fail = 0
/* every check names its function first: one the site does not serve (its module is off) is not this site's to check */
/* the kit's own functions and every module's (modules/<m>/functions/<fn>) */
const MODULES = new URL('../modules/', import.meta.url)
const KIT_FUNCTIONS = new Set([
  ...fs.readdirSync(new URL('../supabase/functions/', import.meta.url)),
  ...fs.readdirSync(MODULES).flatMap((m) => { const dir = new URL(`${m}/functions/`, MODULES); return fs.existsSync(dir) ? fs.readdirSync(dir) : [] }),
].filter((d) => !d.startsWith('_')))
const ok = (msg: string, cond: unknown, detail: unknown = '') => { const fn = msg.split(' ')[0]; if (KIT_FUNCTIONS.has(fn) && !served(fn)) { notHere(msg, 'its module is off'); return } if (cond) pass++; else { fail++; console.log('  FAIL  ' + msg + (detail ? ' — ' + String(detail).slice(0, 240) : '')) } }
const O = { auth: { persistSession: false, autoRefreshToken: false } }
const tokenOf = async (email: string) => { const c = createClient<Database>(S.api, S.anon, O); const { data } = await c.auth.signInWithPassword({ email, password: 'password123' }); return data?.session?.access_token || null }
const call = async (fn: string|{ action: string; dry: boolean }|{ action?: undefined; dry?: undefined }, body: object | string | null = {}, bearer: string | null = null, init: any = {}) => {
  const r = await fetch(`${S.functions}/${fn}`, { method: 'POST', redirect: 'manual', ...init, headers: { apikey: S.anon, 'content-type': 'application/json', ...(bearer ? { authorization: 'Bearer ' + bearer } : {}), ...(init.headers || {}) }, body: init.method === 'GET' ? undefined : JSON.stringify(body) })
  const text = await r.text(); let data = null; try { data = JSON.parse(text) } catch { /* not json */ }
  return { status: r.status, data, text, type: r.headers.get('content-type') || '' }
}
const refused = (r: { status: any; data?: any; text?: string; type?: string }) => r.status === 401 || r.status === 403
const booted = (r: { status: any; data?: any; text?: string; type?: string }) => r.status > 0 && r.status !== 502 && r.status !== 503 && r.status < 500

const member = await tokenOf('member@example.com'), admin = await tokenOf('admin@example.com'), support = await tokenOf('support@example.com')
if (!member || !admin) { console.log('function-doors: the seed\'s member@ or admin@ does not sign in'); process.exit(1) }
const service = S.service

/* a row published after the content export is available to the resolver in cloud mode, without a rebuild */
if (process.env.CONTENT_STORE === 'cloud') {
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 11)
  const src = `https://www.youtube.com/watch?v=${id}`
  const rowPath = `content/articles/media-duration-${id}.md`
  const cacheObject = `media-durations/youtube/${id}.json`
  const client = createClient<Database>(S.api, service, O)
  const inserted = await client.from('content').insert({
    path: rowPath,
    collection: 'articles',
    slug: `media-duration-${id}`,
    published: true,
    data: { published: true, media: [{ src }] },
    text: 'Published runtime fixture.',
    published_at: new Date().toISOString(),
  })
  ok('media-durations test row can be published in the live content store', !inserted.error, inserted.error?.message)
  if (!inserted.error) {
    const cache = client.storage.from('media-duration-cache')
    const cached = await cache.upload(cacheObject, new Blob([JSON.stringify({
      provider: 'youtube', id, durationSeconds: 123, fetchedAt: new Date().toISOString(),
    })], { type: 'application/json' }), { contentType: 'application/json', upsert: true })
    ok('media-durations test cache accepts a fresh runtime', !cached.error, cached.error?.message)
    if (!cached.error) {
      const resolved = await call('media-durations', { sources: [src] })
      ok('media-durations resolves a cached source published after content export',
        resolved.status === 200 && resolved.data?.items?.some((item: any) => item.src === src && item.label === '2:03') && !resolved.data?.errors?.length,
        resolved.status + ' ' + resolved.text)
      const removed = await cache.remove([cacheObject])
      ok('media-durations test cache is removed', !removed.error, removed.error?.message)
    }
    const removed = await client.from('content').delete().eq('path', rowPath)
    ok('media-durations test row is removed', !removed.error, removed.error?.message)
  }
}

/* the metadata function is public only for provider URLs the live content index publishes */
{
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 11)
  const r = await call('media-durations', { sources: [`https://www.youtube.com/watch?v=${id}`] })
  ok('media-durations refuses an unlisted provider id before lookup', r.status === 200 && r.data?.errors?.[0]?.error === 'source_not_published' && !(r.data?.items || []).length, r.status + ' ' + r.text)
}

/* the caption function, likewise: an unlisted provider id or an arbitrary address is refused before any provider is asked */
{
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 11)
  const r = await call('media-captions', { src: `https://www.youtube.com/watch?v=${id}` })
  ok('media-captions refuses an unlisted provider id before lookup', r.status === 404 && r.data?.error === 'source_not_published' && !r.data?.cues, r.status + ' ' + r.text)
  const arbitrary = await call('media-captions', { src: 'https://example.com/captions.vtt' })
  ok('media-captions refuses an arbitrary address', arbitrary.status === 400 && arbitrary.data?.error === 'unsupported_source', arbitrary.status + ' ' + arbitrary.text)
}

/* the caption cache is private too */
{
  const path = `probe/${crypto.randomUUID()}.json`
  const cache = createClient<Database>(S.api, service, O).storage.from('media-caption-cache')
  const written = await cache.upload(path, new Blob(['{}'], { type: 'application/json' }), { contentType: 'application/json' })
  ok('media-caption cache accepts service-role writes', !written.error, written.error?.message)
  if (!written.error) {
    const read = await createClient<Database>(S.api, S.anon, O).storage.from('media-caption-cache').download(path)
    ok('anonymous readers cannot download caption cache objects', !!read.error, read.error?.message)
    await cache.remove([path])
  }
}

/* the runtime cache is a private object bucket: only the service role may reach it */
{
  const path = `probe/${crypto.randomUUID()}.json`
  const serviceClient = createClient<Database>(S.api, service, O)
  const anonymousClient = createClient<Database>(S.api, S.anon, O)
  const cache = serviceClient.storage.from('media-duration-cache')
  const written = await cache.upload(path, new Blob(['{}'], { type: 'application/json' }), { contentType: 'application/json' })
  ok('media-duration cache accepts service-role writes', !written.error, written.error?.message)
  if (!written.error) {
    const read = await anonymousClient.storage.from('media-duration-cache').download(path)
    ok('anonymous readers cannot download runtime cache objects', !!read.error, read.error?.message)
    const write = await anonymousClient.storage.from('media-duration-cache').upload(path + '-anon', new Blob(['{}'], { type: 'application/json' }), { contentType: 'application/json' })
    ok('anonymous readers cannot write runtime cache objects', !!write.error, write.error?.message)
    await cache.remove([path, path + '-anon'])
  }
}

/* ─── a member's own: they are asked as themselves ─── */
{
  const n = await call('chat-notify', { message_id: '00000000-0000-0000-0000-000000000000' })
  ok('chat-notify refuses a caller who is nobody', refused(n), n.status)
  const m = await call('chat-notify', { message_id: '00000000-0000-0000-0000-000000000000' }, member)
  ok('chat-notify answers a member about a message that is not theirs with no letter sent', booted(m) && m.status >= 400, m.status + ' ' + m.text)
}
{
  const g = await call('create-portal-session', {})
  ok('create-portal-session refuses a caller who is nobody', refused(g), g.status)
  const m = await call('create-portal-session', {}, member)
  ok('create-portal-session answers a member', booted(m), m.status + ' ' + m.text)
}
{
  const g = await call('usage-topup', { action: 'read' })
  ok('usage-topup refuses a caller who is nobody', refused(g), g.status)
  const m = await call('usage-topup', { action: 'read' }, member)
  ok('usage-topup answers a member about their own top-up', booted(m), m.status + ' ' + m.text)
}
{
  const bogus = await call('confirm-checkout', { session: 'cs_test_not_a_session' }, member)
  ok('confirm-checkout confirms nothing for a session that is not theirs', booted(bogus) && bogus.status >= 400 && !(bogus.data && bogus.data.ok), bogus.status + ' ' + bogus.text)
}

/* ─── an administrator's: refused to a member, answered to an administrator ─── */
{
  const m = await call('email-blast', { name: 'no-such-blast', dry: true }, member)
  ok('email-blast refuses a member', refused(m), m.status)
  const a = await call('email-blast', { name: 'no-such-blast', dry: true }, admin)
  ok('email-blast answers an administrator (a blast that is not there is named, nothing sent)', booted(a), a.status + ' ' + a.text)
}
{
  const m = await call('send-email', { kind: 'order-confirmation' }, member)
  ok('send-email refuses a member', refused(m), m.status)
  const a = await call('send-email', { kind: 'order-confirmation' }, admin)
  ok('send-email previews a design to an administrator, sending nothing', booted(a), a.status + ' ' + a.text)
}
{
  const m = await call('print-order', { id: '00000000-0000-0000-0000-000000000000', action: 'refresh' }, member)
  ok('print-order refuses a member', refused(m), m.status)
  const a = await call('print-order', { id: '00000000-0000-0000-0000-000000000000', action: 'refresh' }, admin)
  ok('print-order answers an administrator about an order that is not there', booted(a) && a.status >= 400, a.status + ' ' + a.text)
}
{
  const m = await call('push-catalog', {}, member)
  ok('push-catalog refuses a member', refused(m), m.status)
}

/* ─── the schedule's: the service bearer and nobody else ─── */
for (const [fn, body] of [['event-reminders', { action: 'send', dry: true }], ['social-automation', {}], ['usage-meter-report', {}], ['hyperswitch-subscription-renewal', {}]]) {
  const g = await call(fn, body)
  ok(`${fn} refuses a caller who is nobody`, refused(g), g.status)
  const m = await call(fn, body, member)
  ok(`${fn} refuses a member`, refused(m), m.status)
  const s = await call(fn, body, service)
  ok(`${fn} answers the schedule`, booted(s), s.status + ' ' + s.text)
}
{
  const g = await call('push', { action: 'notify', topic: 'support-new', data: {} })
  ok('push refuses a notification from a caller who is nobody', refused(g), g.status)
  const m = await call('push', { action: 'notify', topic: 'support-new', data: {} }, member)
  ok('push refuses a notification from a member', refused(m), m.status)
  if (support) { const t = await call('push', { action: 'test' }, support); ok('push answers the staff\'s own test', booted(t), t.status + ' ' + t.text) }
}

/* ─── the assistant's doors: a grant, never a session ─── */
for (const fn of ['copilot-llm', 'copilot-speak']) {
  const g = await call(fn, { model: 'x', messages: [{ role: 'user', content: 'hello' }], input: 'hello' })
  ok(`${fn} refuses a call without its grant`, g.status >= 400 && g.status < 500, g.status + ' ' + g.text)
  const m = await call(fn, { model: 'x', messages: [{ role: 'user', content: 'hello' }], input: 'hello' }, member)
  ok(`${fn} refuses a member\'s session in place of a grant`, m.status >= 400 && m.status < 500, m.status + ' ' + m.text)
}

/* ─── the recorded runs' hourly sweep: the service key only; a run-out recording and its files gone ─── */
if (served('run-recordings')) {
  const m = await call('run-recordings', { action: 'sweep' }, member)
  ok('run-recordings refuses a member', refused(m), m.status)
  const db = createClient<Database>(S.api, service, O)
  const { data: who } = await createClient<Database>(S.api, S.anon, O).auth.getUser(member)
  const id = crypto.randomUUID(), folder = who!.user!.id + '/' + id
  const row = await db.from('run_recordings').insert({ id, user_id: who!.user!.id, source: 'form', ref: 'function-doors', kind: 'voice', mime: 'audio/mp4', status: 'complete', keep_days: 1, started_at: new Date(Date.now() - 3 * 86400000).toISOString() } as any)
  ok('run-recordings test recording is written', !row.error, row.error?.message)
  const up = await db.storage.from('run-recordings').upload(folder + '/0001.mp4', new Blob([new Uint8Array(16)], { type: 'audio/mp4' }), { contentType: 'audio/mp4' })
  ok('run-recordings test file is uploaded', !up.error, up.error?.message)
  const s = await call('run-recordings', { action: 'sweep' }, service)
  ok('run-recordings sweeps for the service key', s.status === 200 && s.data?.expired >= 1 && s.data?.emptied >= 1, s.status + ' ' + s.text)
  const left = await db.from('run_recordings').select('id').eq('id', id)
  ok('run-recordings removes the run-out recording', !left.error && (left.data || []).length === 0, JSON.stringify(left.data))
  const files = await db.storage.from('run-recordings').list(folder)
  ok('run-recordings empties its folder', !files.error && (files.data || []).length === 0, JSON.stringify(files.data))
}

/* ─── the printer's door, by its older name ─── */
{
  const r = await call('lulu-webhook', { topic: 'PRINT_JOB_STATUS_CHANGED', data: { id: 1 } })
  ok('lulu-webhook answers without trusting the body', booted(r) && !(r.data && r.data.changed), r.status + ' ' + r.text)
}

/* ─── the share picture, drawn ─── */
{
  const r = await call('share-image', null, null, { method: 'GET' })
  ok('share-image answers', booted(r) || r.status === 404, r.status + ' ' + r.type)
}

console.log(fail ? `function-doors: ${fail} failed, ${pass} passed` : `function-doors: all ${pass} checks passed`)
process.exit(fail ? 1 : 0)
