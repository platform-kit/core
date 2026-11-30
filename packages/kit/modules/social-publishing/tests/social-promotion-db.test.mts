/*
 * PROMOTING A POST, against the served social-promote function (openspec: social-promotion). Meta is the module's mock
 * (META_MOCK=1, set on every end-to-end run's functions), so no ad is ever made or paid for; everything on
 * this side of the network is real: the access rules, the ad account, the draft, the confirmation by amount, the site's
 * limits, approval, pause and resume, the schedule's results and the attempts kept.
 *
 * Seeded and removed again: an Instagram account connected through Facebook login (with its credential in Vault) and
 * a Reddit account, each with a published post. The spending limits the stack had are put back.
 *
 *   npx platformkit test --e2e --only demo --run packages/kit/modules/social-publishing/tests/social-promotion-db.test.mts
 */
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { requireStack, moduleOn, notHere } from '../../../build/test-stack.mjs'
import type { Database } from '../../../supabase/functions/_shared/database.types.js'

const S: any = requireStack('social-promotion-db')
if (!(await moduleOn('social-publishing'))) { notHere('social-promotion-db', 'the social-publishing module is off'); process.exit(0) }
let pass = 0, fail = 0
const ok = (msg: string, cond: unknown, detail: unknown = '') => { if (cond) pass++; else { fail++; console.log('  FAIL  ' + msg + (detail ? ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 500) : '')) } }
const db: any = createClient<Database>(S.api, S.service, { auth: { persistSession: false, autoRefreshToken: false } })

console.log('\nPROMOTING A POST\n')

const signIn = async (email: string) => {
  const sb = createClient<Database>(S.api, S.anon, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await sb.auth.signInWithPassword({ email, password: 'password123' })
  if (error || !data.session) throw new Error(email + ': ' + (error?.message ?? 'no session'))
  return { token: data.session.access_token, id: data.user.id }
}
const call = async (bearer: string, action: string, fields: Record<string, unknown> = {}) => {
  const r = await fetch(`${S.functions}/social-promote`, { method: 'POST', headers: { Authorization: 'Bearer ' + bearer, apikey: S.anon, 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...fields }), signal: AbortSignal.timeout(60000) })
  return { status: r.status, body: (await r.json().catch(() => null)) as any }
}
const row = async (id: string) => (await db.from('social_promotions').select('*').eq('id', id).single()).data
const attempts = async (id: string) => ((await db.from('social_promotion_attempts').select('action, outcome').eq('promotion_id', id).order('at', { ascending: true })).data ?? []).map((a: any) => `${a.action}:${a.outcome}`)

const admin = await signIn('admin@example.com')
const member = await signIn('member@example.com')
const IG_ID = '17841400000000001'   /* the Instagram user the mock's ad account may advertise as */
const ig = randomUUID(), reddit = randomUUID(), igPost = randomUUID(), rdPost = randomUUID(), igDelivery = randomUUID(), rdDelivery = randomUUID()
const day = 86400e3
const window = (fromDays: number, days: number) => ({ startsAt: new Date(Date.now() + fromDays * day).toISOString(), endsAt: new Date(Date.now() + (fromDays + days) * day).toISOString() })
const { data: policyBefore } = await db.from('social_promotion_policy').select('*').eq('id', true).maybeSingle()
const made: string[] = []
let secretId: string | null = null

try {
  const { data: sid, error: ve } = await db.rpc('social_vault_put', { p_secret: JSON.stringify({ accessToken: 'mock-token', refreshToken: null, expiresAt: null, scopes: ['ads_management'], providerData: { pageId: 'page-1', pageName: 'Test Page' } }), p_name: `social-promotion-test-${ig}`, p_description: 'social-promotion-db fixture' })
  if (ve) throw new Error('vault: ' + ve.message)
  secretId = sid
  const ins = async (t: string, v: Record<string, unknown>) => { const { error } = await db.from(t).insert(v); if (error) throw new Error(`${t}: ${error.message}`) }
  await ins('social_accounts', { id: ig, provider_id: 'instagram-business', external_id: IG_ID, name: 'Promotion test', username: 'promotion-test', connected_by: admin.id, credential_secret_id: secretId })
  await ins('social_accounts', { id: reddit, provider_id: 'reddit', external_id: `promotion-test-${reddit}`, name: 'Reddit test', username: 'reddit-test', connected_by: admin.id })
  await ins('social_posts', { id: igPost, body: 'A post that did well', created_by: admin.id })
  await ins('social_posts', { id: rdPost, body: 'A Reddit post', created_by: admin.id })
  const published = new Date(Date.now() - 2 * day).toISOString()
  await ins('social_deliveries', { id: igDelivery, post_id: igPost, account_id: ig, scheduled_at: published, status: 'published', provider_post_id: 'media-1', published_at: published })
  await ins('social_deliveries', { id: rdDelivery, post_id: rdPost, account_id: reddit, scheduled_at: published, status: 'published', provider_post_id: 't3_x', published_at: published })
  await call(admin.token, 'save_policy', { maxPerPromotion: null, maxPerDay: null, approvalRequired: false })

  /* who and what */
  const pol = await call(admin.token, 'policy')
  ok('the networks that can promote: Instagram through Facebook login, and only it', pol.status === 200 && JSON.stringify(pol.body?.promoters) === '["instagram-business"]', pol)
  ok('an admin manages', pol.body?.canManage === true)
  const list = await call(admin.token, 'promotable')
  const ids = (list.body?.posts ?? []).map((p: any) => p.deliveryId)
  ok('the published Instagram post can be promoted', ids.includes(igDelivery), list)
  ok('the Reddit post is not offered', !ids.includes(rdDelivery))
  ok('a member with no grant is offered nothing', ((await call(member.token, 'promotable')).body?.posts ?? []).length === 0)
  const rd = await call(admin.token, 'draft', { deliveryId: rdDelivery, budgetKind: 'daily', budget: 1000, ...window(0, 3) })
  ok('a network without promotion is refused before anything is called', rd.status === 400 && rd.body?.code === 'unsupported', rd)
  const early = await call(admin.token, 'draft', { deliveryId: igDelivery, budgetKind: 'daily', budget: 1000, ...window(0, 3) })
  ok('no ad account yet: the draft says to choose one', early.body?.code === 'no_ad_account', early)

  /* the ad account */
  const ads = await call(admin.token, 'ad_accounts', { accountId: ig })
  ok('the login\'s ad accounts are listed', ads.status === 200 && ads.body?.adAccounts?.[0]?.externalId === 'act_1000000001' && ads.body?.chosen === null, ads)
  ok('a member cannot list them', (await call(member.token, 'ad_accounts', { accountId: ig })).status === 403)
  const bad = await call(admin.token, 'choose_ad_account', { accountId: ig, externalId: 'act_999' })
  ok('an ad account the login cannot use is refused', bad.status === 404, bad)
  const chose = await call(admin.token, 'choose_ad_account', { accountId: ig, externalId: 'act_1000000001' })
  ok('the ad account is chosen', chose.status === 200 && chose.body?.chosen?.currency === 'USD', chose)
  const { data: adRow } = await db.from('social_ad_accounts').select('provider_data').eq('account_id', ig).single()
  ok('it keeps the Page and the Instagram user the ad will name', adRow?.provider_data?.pageId === 'page-1' && adRow?.provider_data?.instagramUserId === IG_ID, adRow)

  /* a draft, and the confirmation by amount */
  const d1 = await call(admin.token, 'draft', { deliveryId: igDelivery, objective: 'engagement', budgetKind: 'daily', budget: 2000, ...window(0, 7), audience: { countries: ['us', 'gb', 'nope'], ageMin: 16 } })
  const p1 = d1.body?.promotion
  if (p1) made.push(p1.id)
  ok('a draft says the most it can spend: a daily budget every day', d1.status === 200 && d1.body?.maxSpend === 14000 && d1.body?.currency === 'USD', d1)
  ok('the audience is cleaned: real country codes, ages from 18', JSON.stringify(p1?.audience?.countries) === '["US","GB"]' && p1?.audience?.ageMin === 18, p1?.audience)
  ok('a draft sends nothing to the network', p1 && !(await row(p1.id)).provider_ids?.ad)
  const wrong = await call(admin.token, 'confirm', { promotionId: p1?.id, maxSpend: 2000 })
  ok('confirming any other amount is refused', wrong.status === 400 && wrong.body?.code === 'confirm_amount' && wrong.body?.maxSpend === 14000, wrong)
  ok('and still nothing is sent', (await row(p1.id)).status === 'draft' && !(await row(p1.id)).provider_ids?.ad)
  ok('a member cannot confirm it', (await call(member.token, 'confirm', { promotionId: p1?.id, maxSpend: 14000 })).status === 403)
  const c1 = await call(admin.token, 'confirm', { promotionId: p1?.id, maxSpend: 14000 })
  ok('confirmed: made on the network and running', c1.status === 200 && c1.body?.promotion?.status === 'active' && !!c1.body?.promotion?.provider_ids?.ad, c1)
  ok('the confirmation is kept: who, when and the most', c1.body?.promotion?.confirmed_by === admin.id && c1.body?.promotion?.max_spend === 14000)
  ok('every call is kept as an attempt', JSON.stringify(await attempts(p1.id)) === '["confirm:ok","submit:ok"]', await attempts(p1.id))

  /* the site's limits */
  await call(admin.token, 'save_policy', { maxPerPromotion: 10000, maxPerDay: null, approvalRequired: false })
  const over = await call(admin.token, 'draft', { deliveryId: igDelivery, budgetKind: 'daily', budget: 2000, ...window(0, 7) })
  ok('over the limit per promotion: refused, and the limit named', over.status === 400 && over.body?.cap?.cap === 'per_promotion' && over.body?.cap?.limit === 10000, over)
  await call(admin.token, 'save_policy', { maxPerPromotion: null, maxPerDay: 3000, approvalRequired: false })
  const perDay = await call(admin.token, 'draft', { deliveryId: igDelivery, budgetKind: 'daily', budget: 2000, ...window(1, 2) })
  ok('over the limit per day with the running promotion: refused, and the day named', perDay.status === 400 && perDay.body?.cap?.cap === 'per_day' && perDay.body?.cap?.would === 4000 && !!perDay.body?.cap?.day, perDay)
  const fits = await call(admin.token, 'draft', { deliveryId: igDelivery, budgetKind: 'daily', budget: 1000, ...window(1, 2) })
  if (fits.body?.promotion) made.push(fits.body.promotion.id)
  ok('within it: drafted', fits.status === 200, fits)
  ok('a limit of nothing or less is refused', (await call(admin.token, 'save_policy', { maxPerPromotion: 0 })).body?.code === 'invalid_policy')
  ok('a member cannot set the limits', (await call(member.token, 'save_policy', { maxPerPromotion: null })).status === 403)
  const discard = await call(admin.token, 'discard', { promotionId: fits.body?.promotion?.id })
  ok('a draft can be discarded', discard.status === 200 && !(await db.from('social_promotions').select('id').eq('id', fits.body?.promotion?.id).maybeSingle()).data)

  /* approval */
  await call(admin.token, 'save_policy', { maxPerPromotion: null, maxPerDay: null, approvalRequired: true })
  const d2 = await call(admin.token, 'draft', { deliveryId: igDelivery, objective: 'reach', budgetKind: 'total', budget: 5000, ...window(0, 5) })
  const p2 = d2.body?.promotion
  if (p2) made.push(p2.id)
  ok('a total budget is the most it can spend', d2.body?.maxSpend === 5000, d2)
  const c2 = await call(admin.token, 'confirm', { promotionId: p2?.id, maxSpend: 5000 })
  ok('where the site asks for approval, a confirmed promotion waits', c2.body?.promotion?.status === 'awaiting_approval' && !c2.body?.promotion?.provider_ids?.ad, c2)
  ok('a member cannot approve', (await call(member.token, 'approve', { promotionId: p2?.id })).status === 403)
  const a2 = await call(admin.token, 'approve', { promotionId: p2?.id })
  ok('approved: made and running', a2.body?.promotion?.status === 'active' && a2.body?.promotion?.approved_by === admin.id, a2)

  /* pause, resume */
  const pz = await call(admin.token, 'pause', { promotionId: p1?.id })
  ok('paused', pz.body?.promotion?.status === 'paused', pz)
  ok('a paused one cannot be paused again', (await call(admin.token, 'pause', { promotionId: p1?.id })).body?.code === 'wrong_status')
  const rs = await call(admin.token, 'resume', { promotionId: p1?.id })
  ok('resumed', rs.body?.promotion?.status === 'active', rs)

  /* the schedule's results */
  ok('collect is the schedule\'s only: a person is refused', (await call(admin.token, 'collect')).status === 401)
  const col = await call(S.service, 'collect')
  ok('the schedule collects every running promotion', col.status === 200 && col.body?.collected >= 2, col)
  const listed = await call(admin.token, 'list', { accountId: ig })
  const one = (listed.body?.promotions ?? []).find((p: any) => p.id === p1?.id)
  ok('the results are shown with the promotion: spend, impressions, reach, clicks', one?.results?.spend === 1234 && one?.results?.impressions === 5678 && one?.results?.reach === 4321 && one?.results?.clicks === 89, one)
  /* what Meta attributes to it (openspec: meta-conversion-tracking): the mock answers 4 leads, 1 application, 2 purchases worth 98.50 */
  ok('the results carry the leads, applications and purchases Meta attributes to it, with what the purchases came to', one?.results?.conversions?.leads === 4 && one?.results?.conversions?.applications === 1 && one?.results?.conversions?.purchases === 2 && one?.results?.conversions?.purchaseValue === 9850, one?.results)
  ok('and the most it can spend beside them', one?.max_spend_now === 14000, one)
} catch (e: any) {
  fail++; console.log('  FAIL  ' + (e?.stack ?? e))
} finally {
  if (made.length) await db.from('social_promotions').delete().in('id', made)
  await db.from('social_promotions').delete().in('account_id', [ig, reddit])
  await db.from('social_ad_accounts').delete().in('account_id', [ig, reddit])
  await db.from('social_deliveries').delete().in('id', [igDelivery, rdDelivery])
  await db.from('social_posts').delete().in('id', [igPost, rdPost])
  await db.from('social_accounts').delete().in('id', [ig, reddit])
  if (secretId) await db.rpc('social_vault_delete', { p_secret_id: secretId }).then(() => null, () => null)
  if (policyBefore) await db.from('social_promotion_policy').upsert(policyBefore, { onConflict: 'id' })
  else await db.from('social_promotion_policy').delete().eq('id', true)
}

console.log(`\nsocial-promotion-db: ${pass} passed, ${fail} failed\n`)
process.exit(fail ? 1 : 0)
