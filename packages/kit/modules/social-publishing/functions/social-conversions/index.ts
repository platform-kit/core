/*
 * THE SITE'S CONVERSIONS TO META (openspec: meta-conversion-tracking). The Paid ads screen's Tracking tab, the Pixel's
 * configuration and the sends to Meta's Conversions API.
 *
 *   config     anyone, from every public page: the Pixel ID once tracking is set up (a public value — the Pixel shows it
 *              in every page's source), and the country the host reports, which the consent rules read before the
 *              browser's time zone. Nothing else.
 *   settings   an account manager: the Pixel ID, whether a token is saved (never the token), the conversions sent, the
 *              test event code, and the last seven days — sent, failed, the last error.
 *   save       an account manager: the same, the token written to Vault and never read back.
 *   send       the schedule (run_social_conversions), with the service key: what is due, in batches, each conversion
 *              checked against the person's answer again at the moment it goes — an opt-out after it was queued stops it.
 *
 * The queue is filled by a trigger on the events record (99-social.sql), so nothing here decides what a conversion is:
 * the modules that own the records do. Match data a conversion used is deleted once it is sent.
 */
import { admin, getUser, json, preflight, isServiceBearer, appUrl, staffHeld } from '@pk/core/lib.ts'
import { eventOf, send as sendToMeta, retryAt, BATCH, type Conversion } from '@pk/core/social/meta-conversions.mts'
import { serve } from '@pk/core/serve.ts'   /* every function starts through serve() (openspec: two-factor-auth) */

const EVENTS = ['signed_up', 'form_lead', 'applied', 'booked', 'purchased', 'subscribed']
const GEO = ['cf-ipcountry', 'x-vercel-ip-country', 'cloudfront-viewer-country', 'x-country']
const fail = (error: string, code: string, status = 400) => json({ error, code }, status)

async function settingsRow() {
  const { data } = await admin.from('social_tracking_settings').select('*').eq('id', true).maybeSingle()
  return data
}
async function tokenOf(id: string) {
  const { data, error } = await admin.rpc('social_vault_read', { p_secret_id: id })
  if (error || !data) throw new Error('The Conversions API access token could not be read; save it again.')
  return String(data)
}
const country = (req: Request) => {
  for (const h of GEO) { const v = (req.headers.get(h) ?? '').trim().toUpperCase(); if (/^[A-Z]{2}$/.test(v) && v !== 'XX' && v !== 'T1') return v }
  return null
}

/* the last seven days, for the Tracking tab */
async function status() {
  const since = new Date(Date.now() - 7 * 86400e3).toISOString()
  const [{ count: sent }, { count: failed }, { count: queued }, { data: last }] = await Promise.all([
    admin.from('social_conversion_queue').select('id', { count: 'exact', head: true }).eq('status', 'sent').gte('sent_at', since),
    admin.from('social_conversion_queue').select('id', { count: 'exact', head: true }).eq('status', 'failed').gte('created_at', since),
    admin.from('social_conversion_queue').select('id', { count: 'exact', head: true }).in('status', ['queued', 'sending']),
    admin.from('social_conversion_queue').select('last_error, meta_event, created_at').not('last_error', 'is', null).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ])
  return { sent: sent ?? 0, failed: failed ?? 0, queued: queued ?? 0, lastError: last ? { message: last.last_error, event: last.meta_event, at: last.created_at } : null }
}
async function settingsView() {
  const s = await settingsRow()
  return { pixelId: s?.pixel_id ?? null, hasToken: !!s?.token_secret_id, events: s?.events ?? EVENTS, testEventCode: s?.test_event_code ?? null, updatedAt: s?.updated_at ?? null, status: await status() }
}

async function sendDue() {
  const s = await settingsRow()
  if (!s?.pixel_id || !s?.token_secret_id) return json({ ok: true, sent: 0, reason: 'not_configured' })
  const token = await tokenOf(s.token_secret_id)
  const { data: due } = await admin.from('social_conversion_queue').select('*').eq('status', 'queued').lte('next_at', new Date().toISOString()).order('created_at').limit(BATCH)
  if (!due?.length) return json({ ok: true, sent: 0 })
  /* claimed, so a second run in the same minute does not send them too */
  const ids = due.map((r) => r.id)
  /* a run that dies mid-send leaves them for the schedule to hand back in ten minutes */
  await admin.from('social_conversion_queue').update({ status: 'sending', next_at: new Date(Date.now() + 600e3).toISOString() }).in('id', ids).eq('status', 'queued')

  const users = [...new Set(due.map((r) => r.user_id).filter(Boolean))] as string[]
  const anons = [...new Set(due.map((r) => r.anon_id).filter(Boolean))] as string[]
  const emails = new Map<string, string | null>()
  for (const u of users) { const { data } = await admin.auth.admin.getUserById(u); emails.set(u, data?.user?.email ?? null) }
  const { data: matches } = await admin.from('ad_match').select('*').or([users.length ? `user_id.in.(${users.join(',')})` : '', anons.length ? `anon_id.in.(${anons.join(',')})` : ''].filter(Boolean).join(',') || 'anon_id.is.null').order('updated_at', { ascending: false })
  const matchOf = (r: any) => (matches ?? []).find((m) => (r.user_id && m.user_id === r.user_id) || (r.anon_id && m.anon_id === r.anon_id)) ?? null

  const ready: any[] = [], dropped: string[] = []
  const tooOld = Date.now() - 7 * 86400e3 + 3600e3
  for (const r of due) {
    /* the answer again, now: an opt-out since it was queued, or a week gone, and it is not sent */
    const { data: yes } = await admin.rpc('tracking_consent_yes', { p_user: r.user_id, p_anon: r.anon_id })
    if (yes !== true || Date.parse(r.occurred_at) < tooOld) { dropped.push(r.id); continue }
    const m = matchOf(r)
    const c: Conversion = { key: r.event_key, metaEvent: r.meta_event, occurredAt: r.occurred_at, email: r.user_id ? emails.get(r.user_id) ?? null : null, userId: r.user_id, value: r.value, currency: r.currency, match: m }
    ready.push({ row: r, match: m, event: await eventOf(c, appUrl() + '/') })
  }
  if (dropped.length) await admin.from('social_conversion_queue').delete().in('id', dropped)
  if (!ready.length) return json({ ok: true, sent: 0, dropped: dropped.length })

  try {
    await sendToMeta({ pixelId: s.pixel_id, token, events: ready.map((x) => x.event), testEventCode: s.test_event_code })
    const now = new Date().toISOString()
    await admin.from('social_conversion_queue').update({ status: 'sent', sent_at: now, attempts: 0, last_error: null }).in('id', ready.map((x) => x.row.id))
    /* sent: the match data it used has done its job */
    const used = [...new Set(ready.map((x) => x.match?.anon_id).filter(Boolean))]
    if (used.length) await admin.from('ad_match').delete().in('anon_id', used)
    return json({ ok: true, sent: ready.length, dropped: dropped.length })
  } catch (e: any) {
    const message = String(e?.message ?? e).slice(0, 500)
    for (const x of ready) {
      const attempts = Number(x.row.attempts ?? 0) + 1
      const next = retryAt(attempts)
      await admin.from('social_conversion_queue').update(next ? { status: 'queued', attempts, next_at: next, last_error: message } : { status: 'failed', attempts, last_error: message }).eq('id', x.row.id)
    }
    return json({ ok: false, error: message, failed: ready.length })
  }
}

serve(async (req: Request) => {
  const pf = preflight(req); if (pf) return pf
  if (req.method !== 'POST') return fail('POST is required.', 'method', 405)
  let body: any = {}
  try { body = await req.json() } catch { return fail('A JSON body is required.', 'invalid_request') }

  if (body.action === 'config') {
    const s = await settingsRow()
    return json({ pixel: s?.pixel_id && s?.token_secret_id ? s.pixel_id : null, country: country(req) })
  }
  if (body.action === 'send') return (await isServiceBearer(req)) ? sendDue() : fail('Not allowed.', 'forbidden', 401)

  const user = await getUser(req)
  if (!user) return fail('Sign in to set up tracking.', 'unauthenticated', 401)
  const { data: manager } = await admin.rpc('social_user_can_manage_accounts', { p_user_id: user.id })
  if (manager !== true || staffHeld(user.id)) return fail('Only an account manager sets up tracking.', 'forbidden', 403)

  if (body.action === 'settings') return json(await settingsView())
  if (body.action === 'save') {
    const pixel = String(body.pixelId ?? '').trim()
    if (pixel && !/^[0-9]{5,20}$/.test(pixel)) return fail('A Pixel ID is the number Events Manager shows, digits only.', 'invalid_pixel')
    const test = String(body.testEventCode ?? '').trim()
    if (test && !/^[A-Za-z0-9]{1,40}$/.test(test)) return fail('A test event code is letters and digits, as Events Manager shows it.', 'invalid_test_code')
    const events = (Array.isArray(body.events) ? body.events : EVENTS).map(String).filter((e: string) => EVENTS.includes(e))
    const s = await settingsRow()
    let secret: string | null = s?.token_secret_id ?? null
    const token = typeof body.token === 'string' ? body.token.trim() : ''
    if (token) {
      if (token.length < 20 || /\s/.test(token)) return fail('That does not look like a Conversions API access token.', 'invalid_token')
      const { data: id, error } = await admin.rpc('social_vault_put', { p_secret: token, p_name: `social_conversions_token_${Date.now()}`, p_description: 'Meta Conversions API access token' })
      if (error || !id) return fail('The token could not be saved.', 'vault', 500)
      if (secret) await admin.rpc('social_vault_delete', { p_secret_id: secret })
      secret = String(id)
    } else if (body.clearToken === true && secret) {
      await admin.rpc('social_vault_delete', { p_secret_id: secret }); secret = null
    }
    const { error } = await admin.from('social_tracking_settings').upsert({ id: true, pixel_id: pixel || null, token_secret_id: secret, events, test_event_code: test || null, updated_by: user.id, updated_at: new Date().toISOString() }, { onConflict: 'id' })
    if (error) return fail(error.message, 'save_failed', 500)
    return json(await settingsView())
  }
  return fail('Unknown action.', 'unknown_action')
})
