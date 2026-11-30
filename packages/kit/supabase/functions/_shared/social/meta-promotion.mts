/*
 * PROMOTING AN INSTAGRAM POST through Meta's Marketing API (openspec: social-promotion) — the promotion capability of the
 * Instagram (Facebook login) adapter.
 *
 * Meta's documented route for an ad made from an existing Instagram post (developers.facebook.com, Instagram Ads API,
 * "Use posts as ads"): the ad account's connected Instagram user (GET /act_{id}/connected_instagram_accounts), whether the
 * post can be boosted (GET /{media-id}?fields=boost_eligibility_info), then an ad creative of `object_id` (the Page),
 * `instagram_user_id` and `source_instagram_media_id` (POST /act_{id}/adcreatives). Around it the ordinary chain: a
 * campaign, an ad set carrying the budget, dates and audience on Instagram's placements, and the ad. Everything is created
 * PAUSED; `activate` sets it running, and only once a person has confirmed the most it can spend (and an approver has
 * approved it, where the site asks for one) — the function holds that, never this module.
 *
 * Budgets are in the ad account's minor units (cents for USD), as Meta takes them. Results come from GET /{ad-id}/insights.
 *
 * META_MOCK=1 answers every call with made-up ids and figures and touches nothing — what the tests and a
 * local stack use, so no promotion is ever paid for by a test.
 */
const VERSION = 'v27.0'
const GRAPH = `https://graph.facebook.com/${VERSION}`
const mock = () => (Deno.env.get('META_MOCK') ?? '') === '1'

export type AdAccount = { externalId: string; name: string; currency: string; status: number }
export type PromotionInput = {
  adAccount: string            /* act_… */
  pageId: string
  instagramUserId: string
  mediaId: string
  objective: 'engagement' | 'reach' | 'traffic'
  budgetKind: 'daily' | 'total'
  budget: number               /* minor units */
  startsAt: string
  endsAt: string
  audience: { countries?: string[]; ageMin?: number; ageMax?: number }
  name: string
}
export type PromotionIds = { campaign: string; adset: string; creative: string; ad: string }
/* actions: what Meta counted, by its action type; values: what the counted purchases came to, in major units (action_values) */
export type PromotionResults = { spend: number | null; impressions: number | null; reach: number | null; clicks: number | null; actions: Record<string, number>; values: Record<string, number> }

export class MetaError extends Error {
  code: string
  constructor(code: string, message: string) { super(message); this.code = code }
}

async function graph(token: string, path: string, init: { method?: string; params?: Record<string, unknown> } = {}) {
  const method = init.method ?? 'GET'
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(init.params ?? {})) if (v !== undefined && v !== null) params.set(k, typeof v === 'string' ? v : JSON.stringify(v))
  params.set('access_token', token)
  const url = method === 'GET' ? `${GRAPH}${path}?${params}` : `${GRAPH}${path}`
  const res = await fetch(url, method === 'GET' ? {} : { method, headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: params })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data?.error) {
    const e = data?.error ?? {}
    throw new MetaError(String(e.code ?? res.status), String(e.error_user_msg || e.message || `Meta answered ${res.status}`))
  }
  return data
}

/* the ad accounts the person who connected can use */
export async function listAdAccounts(token: string): Promise<AdAccount[]> {
  if (mock()) return [{ externalId: 'act_1000000001', name: 'Mock ad account', currency: 'USD', status: 1 }]
  const out: AdAccount[] = []
  let next: string | null = '/me/adaccounts'
  let params: Record<string, unknown> = { fields: 'account_id,name,currency,account_status', limit: 100 }
  while (next && out.length < 500) {
    const page: any = await graph(token, next, { params })
    for (const a of page.data ?? []) out.push({ externalId: `act_${a.account_id}`, name: String(a.name ?? a.account_id), currency: String(a.currency ?? 'USD').toUpperCase(), status: Number(a.account_status ?? 0) })
    const after = page.paging?.cursors?.after
    next = page.paging?.next && after ? '/me/adaccounts' : null
    params = { ...params, after }
  }
  return out
}

/* the Instagram users this ad account may advertise as */
export async function advertisers(token: string, adAccount: string): Promise<string[]> {
  if (mock()) return ['17841400000000001']
  const page: any = await graph(token, `/${adAccount}/connected_instagram_accounts`, { params: { fields: 'id,username', limit: 100 } })
  return (page.data ?? []).map((a: any) => String(a.id))
}

/* whether Meta will boost this post, and why not when it won't */
export async function eligibility(token: string, mediaId: string): Promise<{ eligible: boolean; reason: string | null }> {
  if (mock()) return { eligible: true, reason: null }
  const m: any = await graph(token, `/${mediaId}`, { params: { fields: 'boost_eligibility_info' } })
  const info = m.boost_eligibility_info ?? {}
  const eligible = info.eligible_to_boost !== false
  return { eligible, reason: eligible ? null : String(info.boost_ineligible_reason ?? 'Meta will not promote this post.') }
}

const OBJECTIVE: Record<string, { objective: string; goal: string }> = {
  engagement: { objective: 'OUTCOME_ENGAGEMENT', goal: 'POST_ENGAGEMENT' },
  reach: { objective: 'OUTCOME_AWARENESS', goal: 'REACH' },
}

/* the campaign, the ad set, the creative from the post and the ad — all paused */
export async function create(token: string, p: PromotionInput): Promise<PromotionIds> {
  const plan = OBJECTIVE[p.objective]
  if (!plan) throw new MetaError('objective', 'Only engagement and reach can be promoted from a post; traffic needs a link the post does not carry.')
  if (mock()) { const n = Date.now().toString(); return { campaign: `c${n}`, adset: `s${n}`, creative: `k${n}`, ad: `a${n}` } }
  const campaign: any = await graph(token, `/${p.adAccount}/campaigns`, { method: 'POST', params: { name: p.name, objective: plan.objective, status: 'PAUSED', special_ad_categories: [],
    /* the budget is the ad set's, not the campaign's: said outright, as Meta's own examples do */
    is_adset_budget_sharing_enabled: false } })
  const targeting = {
    geo_locations: { countries: p.audience.countries?.length ? p.audience.countries : ['US'] },
    ...(p.audience.ageMin ? { age_min: p.audience.ageMin } : {}),
    ...(p.audience.ageMax ? { age_max: p.audience.ageMax } : {}),
    publisher_platforms: ['instagram'],
    instagram_positions: ['stream', 'story', 'explore', 'reels'],
  }
  const adset: any = await graph(token, `/${p.adAccount}/adsets`, { method: 'POST', params: {
    name: p.name, campaign_id: campaign.id, status: 'PAUSED',
    ...(p.budgetKind === 'daily' ? { daily_budget: String(p.budget) } : { lifetime_budget: String(p.budget) }),
    billing_event: 'IMPRESSIONS', optimization_goal: plan.goal, bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
    start_time: p.startsAt, end_time: p.endsAt, targeting,
  } })
  const creative: any = await graph(token, `/${p.adAccount}/adcreatives`, { method: 'POST', params: {
    name: p.name, object_id: p.pageId, instagram_user_id: p.instagramUserId, source_instagram_media_id: p.mediaId,
  } })
  const ad: any = await graph(token, `/${p.adAccount}/ads`, { method: 'POST', params: { name: p.name, adset_id: adset.id, creative: { creative_id: creative.id }, status: 'PAUSED' } })
  return { campaign: String(campaign.id), adset: String(adset.id), creative: String(creative.id), ad: String(ad.id) }
}

/* running or paused: the ad, its ad set and its campaign together */
export async function setStatus(token: string, ids: PromotionIds, status: 'ACTIVE' | 'PAUSED') {
  if (mock()) return
  for (const id of [ids.campaign, ids.adset, ids.ad]) if (id) await graph(token, `/${id}`, { method: 'POST', params: { status } })
}

/* what it has spent and what it brought, since it started */
export async function results(token: string, ids: PromotionIds): Promise<PromotionResults> {
  if (mock()) return { spend: 1234, impressions: 5678, reach: 4321, clicks: 89, actions: { post_engagement: 210, lead: 4, submit_application: 1, 'offsite_conversion.fb_pixel_purchase': 2 }, values: { 'offsite_conversion.fb_pixel_purchase': 98.5 } }
  const data: any = await graph(token, `/${ids.ad}/insights`, { params: { fields: 'spend,impressions,reach,clicks,actions,action_values', date_preset: 'maximum' } })
  const row = (data.data ?? [])[0] ?? {}
  const num = (v: unknown) => (v === undefined || v === null || v === '' ? null : Number(v))
  const actions: Record<string, number> = {}
  for (const a of row.actions ?? []) if (a?.action_type) actions[String(a.action_type)] = Number(a.value ?? 0)
  const values: Record<string, number> = {}
  for (const a of row.action_values ?? []) if (a?.action_type) values[String(a.action_type)] = Number(a.value ?? 0)
  /* spend comes back in the account's major units ("12.34"); kept in minor units like every amount here */
  const spend = num(row.spend)
  return { spend: spend === null ? null : Math.round(spend * 100), impressions: num(row.impressions), reach: num(row.reach), clicks: num(row.clicks), actions, values }
}
