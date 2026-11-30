/*
 * PROMOTING A PUBLISHED POST (openspec: social-promotion). A network that can promote says so with a `promotion` block on
 * its adapter (Instagram through Facebook login, first); every other network is refused before anything is called.
 *
 * The life of a promotion: a DRAFT is made from a published post, with a budget (daily or total, in the ad account's minor
 * units), dates and an audience — checked against what the network will promote and against the site's limits. It is
 * CONFIRMED by a person who is shown the most it can spend and sends that figure back; nothing reaches the network before
 * then. Where the site or the account asks for an approver, it waits (AWAITING_APPROVAL) until one approves. Then it is
 * SUBMITTED: the network makes it paused and it is set running (ACTIVE). It can be PAUSED and resumed, and is FINISHED once
 * its end has passed. Every call is kept as an attempt. Spend is billed by the network to the ad account's own payment
 * method — this function never sees card details.
 *
 * Who may: an account manager on every account; a publisher only on an account where they were given `promote`. Choosing
 * the ad account and setting the limits are a manager's. The schedule (run_social_promotions) asks `collect` with the
 * service key: the running promotions' results as snapshots.
 */
import { admin, getUser, json, preflight, isServiceBearer, staffHeld } from '@pk/core/lib.ts'
import { SOCIAL_ADAPTERS } from '@pk/core/social/registry.ts'
import { capPassed, maxSpendOf, perDayOf, type Budgeted } from '@pk/core/social/promotion-rules.mts'
import { conversionsOf } from '@pk/core/social/meta-conversions.mts'
import { serve } from '@pk/core/serve.ts'   /* every function starts through serve() (openspec: two-factor-auth) */

const STATUS_LIVE = ['active', 'paused']
const fail = (error: string, code: string, status = 400) => json({ error, code }, status)

async function access(userId: string, accountId: string | null) {
  /* nothing a publisher or a manager may do, while the caller owes two-step sign-in (openspec: two-factor-auth) */
  if (staffHeld(userId)) return { manager: false, promote: false }
  const { data: manage } = await admin.rpc('social_user_can_manage_accounts', { p_user_id: userId })
  if (manage === true) return { manager: true, promote: true }
  if (!accountId) return { manager: false, promote: false }
  const { data: grant } = await admin.from('social_publisher_grants').select('id').eq('user_id', userId).eq('status', 'active').maybeSingle()
  if (!grant) return { manager: false, promote: false }
  const { data: perm } = await admin.from('social_publisher_account_permissions').select('promote').eq('grant_id', grant.id).eq('account_id', accountId).maybeSingle()
  return { manager: false, promote: perm?.promote === true }
}

async function accountOf(accountId: string) {
  const { data } = await admin.from('social_accounts').select('id, provider_id, external_id, name, username, credential_secret_id, status, approval_required').eq('id', accountId).maybeSingle()
  return data
}
/* the network's promotion block, or null where it has none — the capability matrix's refusal */
function promoterFor(providerId: string): any {
  if (!SOCIAL_ADAPTERS.has(providerId)) return null
  return (SOCIAL_ADAPTERS.get(providerId) as any).promotion ?? null
}
async function tokensOf(account: { credential_secret_id: string | null }) {
  if (!account.credential_secret_id) throw new Error('This account has no credential; connect it again.')
  const { data, error } = await admin.rpc('social_vault_read', { p_secret_id: account.credential_secret_id })
  if (error || !data) throw new Error('Could not read the account credential; connect it again.')
  return JSON.parse(String(data))
}
async function policy() {
  const { data } = await admin.from('social_promotion_policy').select('max_per_promotion, max_per_day, approval_required').eq('id', true).maybeSingle()
  return { max_per_promotion: data?.max_per_promotion ?? null, max_per_day: data?.max_per_day ?? null, approval_required: data?.approval_required === true }
}
/* the site's limits, with what is already committed each day read from the database; a promotion already counted
   (re-checked at approval) is not counted twice. The cap that is passed is named. */
async function overCap(p: Budgeted & { id?: string }) {
  let counted = false
  if (p.id) { const { data: self } = await admin.from('social_promotions').select('status').eq('id', p.id).maybeSingle(); counted = !!self && ['awaiting_approval', 'submitting', 'active', 'paused'].includes(self.status) }
  return capPassed(p, await policy(), async (day) => {
    const { data } = await admin.rpc('social_promotion_committed_on', { p_day: day })
    return Number(data ?? 0) - (counted ? perDayOf(p) : 0)
  })
}

/* what each delivery published: its words and its first image or video (the admin signs a preview of it) */
async function postsOf(deliveries: Array<{ id: string; post_id: string }>) {
  const pids = [...new Set(deliveries.map((d) => d.post_id))]
  const [{ data: posts }, { data: media }] = await Promise.all([
    pids.length ? admin.from('social_posts').select('id, body').in('id', pids) : Promise.resolve({ data: [] as any[] }),
    pids.length ? admin.from('social_attachments').select('post_id, object_path, kind, position').in('post_id', pids).order('position', { ascending: true }) : Promise.resolve({ data: [] as any[] }),
  ])
  const body = new Map((posts ?? []).map((p: any) => [p.id, String(p.body ?? '')]))
  const first = new Map<string, { path: string; kind: string }>()
  for (const m of media ?? []) if (!first.has(m.post_id)) first.set(m.post_id, { path: m.object_path, kind: m.kind })
  return new Map(deliveries.map((d) => [d.id, { body: (body.get(d.post_id) ?? '').slice(0, 600), media: first.get(d.post_id) ?? null }]))
}

async function attempt(promotionId: string, action: string, outcome: 'ok' | 'failed' | 'refused', by: string | null, e?: { code?: string; message?: string }) {
  await admin.from('social_promotion_attempts').insert({ promotion_id: promotionId, action, outcome, by, code: e?.code ?? null, message: e?.message ?? null })
}
async function update(id: string, patch: Record<string, unknown>) {
  await admin.from('social_promotions').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
}

/* to the network: made paused, then set running */
async function submit(p: any, by: string | null) {
  const account = await accountOf(p.account_id)
  const promoter = account ? promoterFor(account.provider_id) : null
  if (!account || !promoter) { await update(p.id, { status: 'failed', last_error: 'This network cannot promote posts.' }); return }
  await update(p.id, { status: 'submitting', last_error: null })
  try {
    const tokens = await tokensOf(account)
    const { data: ad } = await admin.from('social_ad_accounts').select('external_id, provider_data').eq('id', p.ad_account_id).single()
    const pd = (ad?.provider_data ?? {}) as Record<string, string>
    const ids = await promoter.create(tokens.accessToken, {
      adAccount: ad!.external_id, pageId: pd.pageId, instagramUserId: pd.instagramUserId || account.external_id, mediaId: p.provider_post_id,
      objective: p.objective, budgetKind: p.budget_kind, budget: Number(p.budget), startsAt: p.starts_at, endsAt: p.ends_at,
      audience: p.audience ?? {}, name: `Promotion ${String(p.id).slice(0, 8)} — ${account.username}`,
    })
    await update(p.id, { provider_ids: ids })
    await promoter.setStatus(tokens.accessToken, ids, 'ACTIVE')
    await update(p.id, { status: 'active' })
    await attempt(p.id, 'submit', 'ok', by)
  } catch (e: any) {
    await update(p.id, { status: 'failed', last_error: String(e?.message ?? e) })
    await attempt(p.id, 'submit', 'failed', by, { code: e?.code, message: String(e?.message ?? e) })
  }
}

async function collect() {
  const { data: live } = await admin.from('social_promotions').select('*').in('status', STATUS_LIVE)
  let n = 0
  for (const p of live ?? []) {
    const account = await accountOf(p.account_id)
    const promoter = account ? promoterFor(account.provider_id) : null
    const ids = (p.provider_ids ?? null) as { campaign: string; adset: string; creative: string; ad: string } | null
    if (!account || !promoter || !ids?.ad) continue
    try {
      const tokens = await tokensOf(account)
      const r = await promoter.results(tokens.accessToken, ids)
      await admin.from('social_promotion_snapshots').insert({ promotion_id: p.id, spend: r.spend, impressions: r.impressions, reach: r.reach, clicks: r.clicks, actions: r.actions ?? {}, action_values: r.values ?? {} })
      n++
      if (Date.parse(p.ends_at) <= Date.now()) await update(p.id, { status: 'finished' })
    } catch (e: any) { await attempt(p.id, 'collect', 'failed', null, { code: e?.code, message: String(e?.message ?? e) }) }
  }
  return json({ ok: true, collected: n })
}

serve(async (req: Request) => {
  const pf = preflight(req); if (pf) return pf
  if (req.method !== 'POST') return fail('POST is required.', 'method', 405)
  let body: any = {}
  try { body = await req.json() } catch { return fail('A JSON body is required.', 'invalid_request') }
  if (body.action === 'collect') return (await isServiceBearer(req)) ? collect() : fail('Not allowed.', 'forbidden', 401)
  const user = await getUser(req)
  if (!user) return fail('Sign in to promote posts.', 'unauthenticated', 401)
  const accountId = typeof body.accountId === 'string' ? body.accountId : null

  /* ---- the limits ---- */
  /* the networks that can promote, so the admin offers Promote only there — the capability matrix, as the browser sees it */
  if (body.action === 'policy') return json({ policy: await policy(), canManage: (await access(user.id, null)).manager, promoters: SOCIAL_ADAPTERS.ids().filter((id: string) => !!promoterFor(id)) })
  if (body.action === 'save_policy') {
    if (!(await access(user.id, null)).manager) return fail('Only an account manager sets the spending limits.', 'forbidden', 403)
    const amount = (v: unknown) => (v === null || v === '' || v === undefined ? null : Math.round(Number(v)))
    const row = { id: true, max_per_promotion: amount(body.maxPerPromotion), max_per_day: amount(body.maxPerDay), approval_required: body.approvalRequired === true, updated_by: user.id, updated_at: new Date().toISOString() }
    if ([row.max_per_promotion, row.max_per_day].some((v) => v !== null && !(v > 0))) return fail('A limit is a positive amount, or none.', 'invalid_policy')
    const { error } = await admin.from('social_promotion_policy').upsert(row, { onConflict: 'id' })
    return error ? fail(error.message, 'policy_failed', 500) : json({ policy: await policy() })
  }

  /* ---- the posts that can be promoted, most engaging first: published, on an account whose network promotes and
     that this person may promote ---- */
  if (body.action === 'promotable') {
    const promoters = SOCIAL_ADAPTERS.ids().filter((id: string) => !!promoterFor(id))
    const { data: accts } = await admin.from('social_accounts').select('id, provider_id, name, username').in('provider_id', promoters.length ? promoters : ['-']).eq('status', 'connected')
    const mine = []
    for (const a of accts ?? []) if ((await access(user.id, a.id)).promote) mine.push(a)
    if (!mine.length) return json({ posts: [], accounts: [] })
    const { data: ds } = await admin.from('social_deliveries').select('id, post_id, account_id, provider_post_id, published_at').in('account_id', mine.map((a) => a.id)).eq('status', 'published').not('provider_post_id', 'is', null).order('published_at', { ascending: false }).limit(100)
    const dids = (ds ?? []).map((d) => d.id)
    const [shown, { data: snaps }] = await Promise.all([
      postsOf(ds ?? []),
      dids.length ? admin.from('social_metrics_snapshots').select('delivery_id, collected_at, views, likes, comments').in('delivery_id', dids).order('collected_at', { ascending: false }) : Promise.resolve({ data: [] as any[] }),
    ])
    const latest = new Map<string, any>()
    for (const sn of snaps ?? []) if (!latest.has(sn.delivery_id)) latest.set(sn.delivery_id, sn)
    const out = (ds ?? []).map((d) => { const m = latest.get(d.id) ?? {}; return { deliveryId: d.id, accountId: d.account_id, publishedAt: d.published_at, body: shown.get(d.id)?.body ?? '', media: shown.get(d.id)?.media ?? null, views: m.views ?? null, likes: m.likes ?? null, comments: m.comments ?? null, engagement: Number(m.likes ?? 0) + Number(m.comments ?? 0) } })
    out.sort((x, y) => y.engagement - x.engagement || String(y.publishedAt).localeCompare(String(x.publishedAt)))
    const { data: chosen } = await admin.from('social_ad_accounts').select('account_id, external_id, name, currency').in('account_id', mine.map((a) => a.id))
    const adOf = new Map((chosen ?? []).map((c: any) => [c.account_id, { externalId: c.external_id, name: c.name, currency: c.currency }]))
    return json({ posts: out, accounts: mine.map((a) => ({ ...a, adAccount: adOf.get(a.id) ?? null })) })
  }

  /* ---- the ad account behind a connected account ---- */
  if (body.action === 'ad_accounts' || body.action === 'choose_ad_account') {
    if (!accountId) return fail('Name the account.', 'invalid_request')
    const who = await access(user.id, accountId)
    if (!who.promote) return fail('You cannot promote this account\'s posts.', 'forbidden', 403)
    const account = await accountOf(accountId)
    if (!account) return fail('No such account.', 'not_found', 404)
    const promoter = promoterFor(account.provider_id)
    if (!promoter) return fail(`${account.provider_id} cannot promote posts.`, 'unsupported')
    const tokens = await tokensOf(account).catch((e) => ({ error: e.message }))
    if ((tokens as any).error) return fail((tokens as any).error, 'reconnect')
    if (body.action === 'ad_accounts') {
      const { data: chosen } = await admin.from('social_ad_accounts').select('id, external_id, name, currency').eq('account_id', accountId).maybeSingle()
      try { return json({ adAccounts: await promoter.listAdAccounts((tokens as any).accessToken), chosen }) }
      catch (e: any) { return fail(String(e?.message ?? e), 'provider') }
    }
    if (!who.manager) return fail('Only an account manager chooses the ad account.', 'forbidden', 403)
    const ext = String(body.externalId ?? '')
    const list = await promoter.listAdAccounts((tokens as any).accessToken)
    const pick = list.find((a: any) => a.externalId === ext)
    if (!pick) return fail('That ad account is not one this login can use.', 'not_found', 404)
    const igs = await promoter.advertisers((tokens as any).accessToken, ext)
    if (!igs.includes(account.external_id)) return fail('This Instagram account is not connected to that ad account. In Meta Business settings, add it to the ad account, then choose it again.', 'not_connected')
    const pd = (tokens as any).providerData ?? {}
    const { data, error } = await admin.from('social_ad_accounts').upsert({ account_id: accountId, provider_id: account.provider_id, external_id: ext, name: pick.name, currency: pick.currency, provider_data: { pageId: pd.pageId ?? null, instagramUserId: account.external_id }, chosen_by: user.id, chosen_at: new Date().toISOString() }, { onConflict: 'account_id' }).select('id, external_id, name, currency').single()
    return error ? fail(error.message, 'choose_failed', 500) : json({ chosen: data })
  }

  /* ---- the promotions ---- */
  if (body.action === 'list') {
    const who = await access(user.id, accountId)
    let q = admin.from('social_promotions').select('*').order('created_at', { ascending: false }).limit(200)
    if (accountId) { if (!who.promote) return fail('You cannot see this account\'s promotions.', 'forbidden', 403); q = q.eq('account_id', accountId) }
    else if (!who.manager) return fail('Name the account.', 'invalid_request')
    const { data, error } = await q
    if (error) return fail(error.message, 'list_failed', 500)
    const ids = (data ?? []).map((p) => p.id)
    const { data: snaps } = ids.length ? await admin.from('social_promotion_snapshots').select('promotion_id, collected_at, spend, impressions, reach, clicks, actions, action_values').in('promotion_id', ids).order('collected_at', { ascending: false }) : { data: [] }
    const latest = new Map<string, any>(); for (const s of snaps ?? []) if (!latest.has(s.promotion_id)) latest.set(s.promotion_id, s)
    const dids = [...new Set((data ?? []).map((p) => p.delivery_id))]
    const { data: ds } = dids.length ? await admin.from('social_deliveries').select('id, post_id').in('id', dids) : { data: [] as any[] }
    const shown = await postsOf(ds ?? [])
    return json({ promotions: (data ?? []).map((p) => ({ ...p, max_spend_now: maxSpendOf(p), results: latest.get(p.id) ? { ...latest.get(p.id), conversions: conversionsOf(latest.get(p.id).actions ?? {}, latest.get(p.id).action_values ?? {}) } : null, post: shown.get(p.delivery_id) ?? null })), policy: await policy() })
  }

  if (body.action === 'draft') {
    const deliveryId = String(body.deliveryId ?? '')
    const { data: d } = await admin.from('social_deliveries').select('id, account_id, provider_post_id, status').eq('id', deliveryId).maybeSingle()
    if (!d) return fail('No such post.', 'not_found', 404)
    const who = await access(user.id, d.account_id)
    if (!who.promote) return fail('You cannot promote this account\'s posts.', 'forbidden', 403)
    if (d.status !== 'published' || !d.provider_post_id) return fail('Only a published post can be promoted.', 'not_published')
    const account = await accountOf(d.account_id)
    const promoter = account ? promoterFor(account.provider_id) : null
    if (!account || !promoter) return fail(`${account?.provider_id ?? 'This network'} cannot promote posts.`, 'unsupported')
    const { data: ad } = await admin.from('social_ad_accounts').select('id, currency').eq('account_id', account.id).maybeSingle()
    if (!ad) return fail('Choose the ad account for this account first.', 'no_ad_account')
    const budgetKind = body.budgetKind === 'total' ? 'total' : 'daily'
    const budget = Math.round(Number(body.budget))
    const objective = ['engagement', 'reach'].includes(body.objective) ? body.objective : 'engagement'
    const startsAt = new Date(body.startsAt ?? Date.now()).toISOString(), endsAt = new Date(body.endsAt ?? '').toISOString()
    if (!(budget > 0)) return fail('The budget is a positive amount.', 'invalid_budget')
    if (!(Date.parse(endsAt) > Date.parse(startsAt))) return fail('The end comes after the start.', 'invalid_dates')
    const countries = (Array.isArray(body.audience?.countries) ? body.audience.countries : []).map((c: unknown) => String(c).toUpperCase()).filter((c: string) => /^[A-Z]{2}$/.test(c))
    const ageMin = body.audience?.ageMin ? Math.max(18, Math.min(65, Number(body.audience.ageMin))) : undefined
    const ageMax = body.audience?.ageMax ? Math.max(18, Math.min(65, Number(body.audience.ageMax))) : undefined
    const draft = { budget_kind: budgetKind, budget, starts_at: startsAt, ends_at: endsAt }
    const cap = await overCap(draft)
    if (cap) return json({ error: cap.cap === 'per_day' ? 'This would pass the site\'s limit per day.' : 'This would pass the site\'s limit per promotion.', code: 'over_cap', cap }, 400)
    const tokens = await tokensOf(account).catch((e) => ({ error: e.message }))
    if ((tokens as any).error) return fail((tokens as any).error, 'reconnect')
    const ok = await promoter.eligibility((tokens as any).accessToken, d.provider_post_id).catch((e: any) => ({ eligible: false, reason: String(e?.message ?? e) }))
    if (!ok.eligible) return fail(ok.reason || 'The network will not promote this post.', 'not_eligible')
    const { data: p, error } = await admin.from('social_promotions').insert({ delivery_id: d.id, account_id: account.id, ad_account_id: ad.id, provider_id: account.provider_id, provider_post_id: d.provider_post_id, objective, ...draft, currency: ad.currency, audience: { countries, ...(ageMin ? { ageMin } : {}), ...(ageMax ? { ageMax } : {}) }, created_by: user.id }).select('*').single()
    if (error) return fail(error.message, 'draft_failed', 500)
    return json({ promotion: p, maxSpend: maxSpendOf(p), currency: ad.currency })
  }

  /* the rest act on one promotion */
  const id = String(body.promotionId ?? '')
  const { data: p } = await admin.from('social_promotions').select('*').eq('id', id).maybeSingle()
  if (!p) return fail('No such promotion.', 'not_found', 404)
  const who = await access(user.id, p.account_id)
  if (!who.promote) return fail('You cannot act on this account\'s promotions.', 'forbidden', 403)

  if (body.action === 'confirm') {
    if (p.status !== 'draft') return fail('Only a draft is confirmed.', 'not_draft')
    const max = maxSpendOf(p)
    /* the figure the person was shown, sent back: a draft changed since cannot be confirmed on an old number */
    if (Math.round(Number(body.maxSpend)) !== max) return json({ error: 'Confirm the most it can spend, as shown.', code: 'confirm_amount', maxSpend: max }, 400)
    const cap = await overCap(p)
    if (cap) { await attempt(p.id, 'confirm', 'refused', user.id, { code: 'over_cap', message: cap.cap }); return json({ error: 'This would pass the site\'s spending limit.', code: 'over_cap', cap }, 400) }
    const account = await accountOf(p.account_id)
    const needsApproval = (await policy()).approval_required || account?.approval_required === true
    await update(p.id, { max_spend: max, confirmed_by: user.id, confirmed_at: new Date().toISOString(), status: needsApproval ? 'awaiting_approval' : 'submitting' })
    await attempt(p.id, 'confirm', 'ok', user.id)
    if (!needsApproval) await submit({ ...p, max_spend: max }, user.id)
    const { data: now } = await admin.from('social_promotions').select('*').eq('id', p.id).single()
    return json({ promotion: now })
  }
  if (body.action === 'approve' || body.action === 'reject') {
    if (!who.manager) return fail('Only an account manager approves a promotion.', 'forbidden', 403)
    if (p.status !== 'awaiting_approval') return fail('This promotion is not waiting for approval.', 'not_waiting')
    if (body.action === 'reject') { await update(p.id, { status: 'rejected' }); await attempt(p.id, 'reject', 'ok', user.id) }
    else {
      const cap = await overCap(p)
      if (cap) return json({ error: 'This would pass the site\'s spending limit.', code: 'over_cap', cap }, 400)
      await update(p.id, { approved_by: user.id, approved_at: new Date().toISOString() })
      await attempt(p.id, 'approve', 'ok', user.id)
      await submit(p, user.id)
    }
    const { data: now } = await admin.from('social_promotions').select('*').eq('id', p.id).single()
    return json({ promotion: now })
  }
  if (body.action === 'pause' || body.action === 'resume') {
    const want = body.action === 'pause' ? 'active' : 'paused'
    if (p.status !== want) return fail(`Only a promotion that is ${want} can be ${body.action}d.`, 'wrong_status')
    const account = await accountOf(p.account_id)
    const promoter = account ? promoterFor(account.provider_id) : null
    if (!account || !promoter) return fail('This network cannot promote posts.', 'unsupported')
    try {
      const tokens = await tokensOf(account)
      await promoter.setStatus(tokens.accessToken, p.provider_ids, body.action === 'pause' ? 'PAUSED' : 'ACTIVE')
      await update(p.id, { status: body.action === 'pause' ? 'paused' : 'active' })
      await attempt(p.id, body.action, 'ok', user.id)
    } catch (e: any) { await attempt(p.id, body.action, 'failed', user.id, { code: e?.code, message: String(e?.message ?? e) }); return fail(String(e?.message ?? e), 'provider') }
    const { data: now } = await admin.from('social_promotions').select('*').eq('id', p.id).single()
    return json({ promotion: now })
  }
  if (body.action === 'discard') {
    if (p.status !== 'draft') return fail('Only a draft is discarded.', 'not_draft')
    await admin.from('social_promotions').delete().eq('id', p.id)
    return json({ ok: true })
  }
  return fail('Unknown action.', 'unknown_action')
})
