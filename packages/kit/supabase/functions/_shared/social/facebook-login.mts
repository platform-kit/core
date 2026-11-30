/*
 * LOG IN WITH FACEBOOK, for Instagram (openspec: social-promotion). One consent screen asks for everything a site needs
 * to publish to an Instagram business account and to promote its posts — Meta's Instagram API with Facebook Login, the
 * setup Meta recommends for new integrations — and the accounts found are the Instagram business accounts linked to the
 * person's Facebook Pages. The token kept is the long-lived user token (sixty days, extended on refresh); each account
 * also keeps the Page it belongs to, which an ad made from its post names.
 */
const VERSION = 'v27.0'
const DIALOG = `https://www.facebook.com/${VERSION}/dialog/oauth`
const GRAPH = `https://graph.facebook.com/${VERSION}`

export const FACEBOOK_LOGIN_SCOPES = [
  'instagram_basic', 'instagram_content_publish', 'instagram_manage_comments', 'instagram_manage_insights',
  'pages_show_list', 'pages_read_engagement', 'business_management', 'ads_management', 'ads_read',
]

async function get(path: string, params: Record<string, string>) {
  const res = await fetch(`${GRAPH}${path}?${new URLSearchParams(params)}`)
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data?.error) throw new Error(`Facebook: ${data?.error?.message || res.status}`)
  return data
}

export function facebookAuthorizationUrl(input: { clientId: string; redirectUri: string; scopes: string[]; state: string }) {
  const q = new URLSearchParams({ client_id: input.clientId, redirect_uri: input.redirectUri, state: input.state, response_type: 'code', scope: (input.scopes.length ? input.scopes : FACEBOOK_LOGIN_SCOPES).join(',') })
  return `${DIALOG}?${q}`
}

/* the code for a token, the token for a long-lived one, and the Instagram business accounts behind the Pages */
export async function completeFacebookLogin(input: { callbackUrl: string; redirectUri: string; credentials: { clientId: string; clientSecret: string }; scopes: string[] }) {
  const u = new URL(input.callbackUrl)
  const err = u.searchParams.get('error_description') || u.searchParams.get('error')
  if (err) throw new Error(`Facebook: ${err}`)
  const code = u.searchParams.get('code')
  if (!code) throw new Error('Facebook returned no authorization code.')
  const short = await get('/oauth/access_token', { client_id: input.credentials.clientId, client_secret: input.credentials.clientSecret, redirect_uri: input.redirectUri, code })
  const long = await get('/oauth/access_token', { grant_type: 'fb_exchange_token', client_id: input.credentials.clientId, client_secret: input.credentials.clientSecret, fb_exchange_token: short.access_token })
  const token = String(long.access_token)
  const expiresAt = long.expires_in ? new Date(Date.now() + Number(long.expires_in) * 1000).toISOString() : null
  const pages = await get('/me/accounts', { access_token: token, fields: 'id,name,instagram_business_account{id,username,name,profile_picture_url}', limit: '100' })
  const out = []
  for (const p of pages.data ?? []) {
    const ig = p.instagram_business_account
    if (!ig?.id) continue
    out.push({
      account: { id: String(ig.id), providerId: 'instagram-business', name: String(ig.name || ig.username || p.name), username: String(ig.username || ig.id), avatarUrl: ig.profile_picture_url || null },
      tokens: { accessToken: token, refreshToken: null, expiresAt, scopes: [...input.scopes], providerData: { pageId: String(p.id), pageName: String(p.name ?? '') } },
    })
  }
  if (!out.length) throw new Error('No Instagram business account is linked to the Facebook Pages you chose. In Instagram, switch to a professional account and link it to a Facebook Page, then connect again.')
  return out
}

/* a long-lived token extended for another sixty days, while it still works */
export async function refreshFacebookLogin(input: { tokens: any; credentials: { clientId: string; clientSecret: string } }) {
  const next = await get('/oauth/access_token', { grant_type: 'fb_exchange_token', client_id: input.credentials.clientId, client_secret: input.credentials.clientSecret, fb_exchange_token: input.tokens.accessToken })
  return { ...input.tokens, accessToken: String(next.access_token), expiresAt: next.expires_in ? new Date(Date.now() + Number(next.expires_in) * 1000).toISOString() : input.tokens.expiresAt }
}
