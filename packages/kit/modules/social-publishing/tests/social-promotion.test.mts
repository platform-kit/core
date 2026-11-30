/*
 * PAID PROMOTION, under Node (openspec: social-promotion): the adapter contract's promotion capability, the money rules a
 * person confirms against, what is sent to Meta's Marketing API, and the Facebook login that connects for it. No network:
 * every Meta call is answered by a fetch of this test's own. The served flow — draft, confirm, approval, the caps and the
 * results — is social-promotion-db's.
 *
 *   node packages/kit/modules/social-publishing/tests/social-promotion.test.mts
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createSocialAdapterRegistry, defineSocialAdapter, SOCIAL_PROMOTION_METHODS } from '../../../supabase/functions/_shared/social/adapter.mjs'
import { capPassed, daysCovered, daysOf, maxSpendOf, perDayOf } from '../../../supabase/functions/_shared/social/promotion-rules.mjs'
import { createDeterministicSocialAdapter } from '../../../build/fixtures/social-adapter.mjs'

/* Deno's env, as the edge runtime has it, before the Meta module reads it */
const env = new Map<string, string>()
;(globalThis as any).Deno = { env: { get: (k: string) => env.get(k) } }
const meta = await import('../../../supabase/functions/_shared/social/meta-promotion.mjs')
const fb = await import('../../../supabase/functions/_shared/social/facebook-login.mjs')

/* ---- the capability is declared, checked and optional ---- */
const base = createDeterministicSocialAdapter()
assert.deepEqual([...SOCIAL_PROMOTION_METHODS], ['listAdAccounts', 'advertisers', 'eligibility', 'create', 'setStatus', 'results'])
const full = Object.fromEntries(SOCIAL_PROMOTION_METHODS.map((m) => [m, async () => null]))
assert.equal(defineSocialAdapter(base).promotion, undefined, 'a network without promotion has none')
assert.ok(defineSocialAdapter({ ...base, promotion: full }).promotion, 'a complete promotion block is kept')
assert.ok(Object.isFrozen(defineSocialAdapter({ ...base, promotion: full }).promotion), 'and frozen like the rest')
assert.throws(() => defineSocialAdapter({ ...base, promotion: { ...full, results: undefined } }), /promotion must implement results/)
assert.throws(() => defineSocialAdapter({ ...base, promotion: 'yes' }), /invalid promotion capability/)
const reg = createSocialAdapterRegistry([base, { ...base, id: 'promoter', promotion: full }])
assert.deepEqual(reg.ids().filter((id: string) => !!reg.get(id).promotion), ['promoter'])
/* the shipped registry: Instagram through Facebook login promotes, and only it */
const direct = fs.readFileSync(new URL('../../../supabase/functions/_shared/social/direct-sdk.mts', import.meta.url), 'utf8')
assert.match(direct, /createAdapter\('instagram-business', 'Instagram \(Facebook login\)'\), promotion: metaPromotion/)
assert.equal((direct.match(/promotion:/g) || []).length, 1, 'no other network claims promotion')
for (const m of SOCIAL_PROMOTION_METHODS) assert.equal(typeof (meta as any)[m], 'function', `the Meta module implements ${m}`)

/* ---- the money rules ---- */
const week = { starts_at: '2026-12-01T00:00:00Z', ends_at: '2026-12-08T00:00:00Z' }
assert.equal(daysOf(week.starts_at, week.ends_at), 7)
assert.equal(daysOf('2026-12-01T10:00:00Z', '2026-12-01T11:00:00Z'), 1, 'never less than a day')
assert.equal(daysOf('2026-12-01T15:00:00Z', '2026-12-08T23:59:00Z'), 8, 'a part day counts as a day')
assert.equal(maxSpendOf({ ...week, budget_kind: 'daily', budget: 2000 }), 14000, 'a daily budget every day it runs')
assert.equal(maxSpendOf({ ...week, budget_kind: 'total', budget: 5000 }), 5000, 'a total budget once')
assert.equal(perDayOf({ ...week, budget_kind: 'total', budget: 5000 }), 715, 'a total budget as an even share of each day, rounded up')
assert.deepEqual(daysCovered('2026-12-01T22:00:00Z', '2026-12-02T03:00:00Z'), ['2026-12-01', '2026-12-02'], 'the UTC dates it touches, as the database counts them')
assert.deepEqual(daysCovered(week.starts_at, '2026-12-03T23:59:00Z'), ['2026-12-01', '2026-12-02', '2026-12-03'])
const none = async () => 0
assert.equal(await capPassed({ ...week, budget_kind: 'daily', budget: 2000 }, { max_per_promotion: null, max_per_day: null }, none), null, 'no limits, nothing passed')
assert.deepEqual(await capPassed({ ...week, budget_kind: 'daily', budget: 2000 }, { max_per_promotion: 10000, max_per_day: null }, none), { cap: 'per_promotion', limit: 10000, would: 14000 })
assert.equal(await capPassed({ ...week, budget_kind: 'daily', budget: 2000 }, { max_per_promotion: 14000, max_per_day: 2000 }, none), null, 'exactly at a limit is within it')
const busy = await capPassed({ ...week, budget_kind: 'daily', budget: 2000 }, { max_per_promotion: null, max_per_day: 3000 }, async (d) => (d === '2026-12-04' ? 1500 : 0))
assert.deepEqual(busy, { cap: 'per_day', limit: 3000, would: 3500, day: '2026-12-04' }, 'the day already committed is the one named')

/* ---- what is sent to Meta ---- */
type Call = { url: string; method: string; params: URLSearchParams }
let calls: Call[] = []
let answer: (c: Call) => unknown = () => ({})
;(globalThis as any).fetch = async (url: string, init: any = {}) => {
  const u = new URL(url)
  const params = init.body ? new URLSearchParams(String(init.body)) : u.searchParams
  const c = { url: u.origin + u.pathname, method: init.method ?? 'GET', params }
  calls.push(c)
  const body: any = answer(c)
  return new Response(JSON.stringify(body), { status: body?.error ? 400 : 200, headers: { 'content-type': 'application/json' } })
}
const input = { adAccount: 'act_42', pageId: 'page-1', instagramUserId: 'ig-1', mediaId: 'media-1', objective: 'engagement' as const, budgetKind: 'daily' as const, budget: 2000, startsAt: week.starts_at, endsAt: week.ends_at, audience: { countries: ['GB', 'US'], ageMin: 25 }, name: 'Promotion test' }
let n = 0
answer = () => ({ id: `id-${++n}` })
const ids = await meta.create('tok', input)
assert.deepEqual(ids, { campaign: 'id-1', adset: 'id-2', creative: 'id-3', ad: 'id-4' })
assert.deepEqual(calls.map((c) => `${c.method} ${c.url.replace(/^.*v27\.0/, '')}`), ['POST /act_42/campaigns', 'POST /act_42/adsets', 'POST /act_42/adcreatives', 'POST /act_42/ads'])
const [campaign, adset, creative, ad] = calls.map((c) => c.params)
assert.equal(campaign.get('objective'), 'OUTCOME_ENGAGEMENT')
assert.equal(campaign.get('special_ad_categories'), '[]'); assert.equal(campaign.get('is_adset_budget_sharing_enabled'), 'false', 'the budget is on the ad set')
for (const p of [campaign, adset, ad]) assert.equal(p.get('status'), 'PAUSED', 'everything is made paused')
assert.equal(adset.get('daily_budget'), '2000'); assert.equal(adset.get('lifetime_budget'), null)
assert.equal(adset.get('optimization_goal'), 'POST_ENGAGEMENT')
const targeting = JSON.parse(adset.get('targeting') || '{}')
assert.deepEqual(targeting.geo_locations.countries, ['GB', 'US']); assert.equal(targeting.age_min, 25); assert.deepEqual(targeting.publisher_platforms, ['instagram'])
assert.equal(creative.get('object_id'), 'page-1'); assert.equal(creative.get('instagram_user_id'), 'ig-1'); assert.equal(creative.get('source_instagram_media_id'), 'media-1')
assert.equal(JSON.parse(ad.get('creative') || '{}').creative_id, 'id-3')
for (const c of calls) assert.equal(c.params.get('access_token'), 'tok')

calls = []; n = 0
await meta.create('tok', { ...input, objective: 'reach', budgetKind: 'total', budget: 5000 })
assert.equal(calls[0].params.get('objective'), 'OUTCOME_AWARENESS'); assert.equal(calls[1].params.get('lifetime_budget'), '5000'); assert.equal(calls[1].params.get('optimization_goal'), 'REACH')
calls = []
await assert.rejects(meta.create('tok', { ...input, objective: 'traffic' }), /traffic/)
assert.equal(calls.length, 0, 'a goal it cannot run sends nothing')

calls = []
await meta.setStatus('tok', ids, 'ACTIVE')
assert.deepEqual(calls.map((c) => [c.url.replace(/^.*v27\.0/, ''), c.params.get('status')]), [['/id-1', 'ACTIVE'], ['/id-2', 'ACTIVE'], ['/id-4', 'ACTIVE']])

answer = () => ({ data: [{ spend: '12.34', impressions: '5000', reach: '4100', clicks: '77', actions: [{ action_type: 'post_engagement', value: '210' }, { action_type: 'offsite_conversion.fb_pixel_purchase', value: '2' }], action_values: [{ action_type: 'offsite_conversion.fb_pixel_purchase', value: '98.50' }] }] })
assert.deepEqual(await meta.results('tok', ids), { spend: 1234, impressions: 5000, reach: 4100, clicks: 77, actions: { post_engagement: 210, 'offsite_conversion.fb_pixel_purchase': 2 }, values: { 'offsite_conversion.fb_pixel_purchase': 98.5 } }, 'spend kept in minor units; what the purchases came to beside the actions')
assert.equal(calls.at(-1)?.params.get('fields'), 'spend,impressions,reach,clicks,actions,action_values', 'action_values are asked for')
answer = () => ({ boost_eligibility_info: { eligible_to_boost: false, boost_ineligible_reason: 'The post uses copyrighted music.' } })
assert.deepEqual(await meta.eligibility('tok', 'media-1'), { eligible: false, reason: 'The post uses copyrighted music.' })
answer = () => ({ data: [{ id: 'ig-1', username: 'me' }] })
assert.deepEqual(await meta.advertisers('tok', 'act_42'), ['ig-1'])
answer = () => ({ data: [{ account_id: '42', name: 'Main', currency: 'usd', account_status: 1 }] })
assert.deepEqual(await meta.listAdAccounts('tok'), [{ externalId: 'act_42', name: 'Main', currency: 'USD', status: 1 }])
answer = () => ({ error: { code: 200, message: 'raw', error_user_msg: 'The ad account has no payment method.' } })
await assert.rejects(meta.create('tok', input), (e: any) => e instanceof meta.MetaError && e.code === '200' && /no payment method/.test(e.message), 'Meta\'s own words for the person')

/* the mock: what the tests and a local stack use, and never a request */
env.set('META_MOCK', '1'); calls = []
assert.ok((await meta.create('tok', input)).ad); await meta.setStatus('tok', ids, 'PAUSED'); assert.ok((await meta.results('tok', ids)).spend! > 0)
assert.equal(calls.length, 0, 'the mock touches nothing')
env.delete('META_MOCK')

/* ---- log in with Facebook ---- */
const auth = new URL(fb.facebookAuthorizationUrl({ clientId: 'app', redirectUri: 'https://site.test/cb', scopes: [], state: 's' }))
assert.equal(auth.origin + auth.pathname, 'https://www.facebook.com/v27.0/dialog/oauth')
for (const s of ['instagram_content_publish', 'pages_show_list', 'ads_management', 'ads_read', 'business_management']) assert.ok(auth.searchParams.get('scope')!.split(',').includes(s), `asks for ${s}`)
calls = []
answer = (c) => c.url.endsWith('/oauth/access_token')
  ? (c.params.get('grant_type') === 'fb_exchange_token' ? { access_token: 'long', expires_in: 5184000 } : { access_token: 'short' })
  : { data: [{ id: 'page-1', name: 'DL Page', instagram_business_account: { id: 'ig-1', username: 'me', name: 'Me' } }, { id: 'page-2', name: 'No IG' }] }
const found = await fb.completeFacebookLogin({ callbackUrl: 'https://site.test/cb?code=abc&state=s', redirectUri: 'https://site.test/cb', credentials: { clientId: 'app', clientSecret: 'sec' }, scopes: ['ads_management'] })
assert.equal(found.length, 1, 'only Pages with an Instagram business account')
assert.equal(found[0].account.id, 'ig-1'); assert.equal(found[0].account.providerId, 'instagram-business')
assert.equal(found[0].tokens.accessToken, 'long', 'the long-lived token is kept'); assert.deepEqual(found[0].tokens.providerData, { pageId: 'page-1', pageName: 'DL Page' })
answer = (c) => (c.url.endsWith('/oauth/access_token') ? { access_token: 't' } : { data: [{ id: 'page-2', name: 'No IG' }] })
await assert.rejects(fb.completeFacebookLogin({ callbackUrl: 'https://site.test/cb?code=abc', redirectUri: 'x', credentials: { clientId: 'a', clientSecret: 'b' }, scopes: [] }), /link it to a Facebook Page/)
await assert.rejects(fb.completeFacebookLogin({ callbackUrl: 'https://site.test/cb?error=access_denied', redirectUri: 'x', credentials: { clientId: 'a', clientSecret: 'b' }, scopes: [] }), /access_denied/)

/* ---- the function holds the line: confirmation by amount, the capability refusal, no card details ---- */
const fn = fs.readFileSync(new URL('../functions/social-promote/index.ts', import.meta.url), 'utf8')
assert.match(fn, /Math\.round\(Number\(body\.maxSpend\)\) !== max/, 'confirm needs the exact most it can spend')
assert.match(fn, /SOCIAL_ADAPTERS\.get\(providerId\) as any\)\.promotion \?\? null/, 'a network without promotion is refused')
assert.doesNotMatch(fn, /card_number|cvc|payment_method/i, 'never card details')

console.log('social-promotion: passed')
