/*
 * Shared by every Edge Function: the Stripe client, a service-role Supabase
 * client (bypasses RLS — server-side only, never shipped), CORS, a JSON reply,
 * and the caller resolved from their JWT.
 *
 * SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are injected by the platform (and by
 * `supabase functions serve` locally). STRIPE_*, CAL_* and APP_URL come from
 * function secrets (`supabase secrets set`, which build/deploy.mjs does from the
 * deploy environment); locally `npm run db:serve` hands the functions the root
 * .env, the one file every secret lives in.
 */
import Stripe from 'npm:stripe@23'
import { createClient } from 'npm:@supabase/supabase-js@2'
import type { Database } from './database.types.ts'
import { createSitePaymentProvider } from './payment-provider-registry.ts'
import type { PaymentProviderAdapter } from './payment-provider.d.ts'
import { requestContext, setErrorReporter, TwoFactorRequired } from './serve.ts'
import { authAnswer, mustRead, policyReader } from './caller.ts'
import { aalOf, requirementsOf, functionRequired, coversAdmin } from './two-factor.ts'
/* every function starts through serve() (openspec: two-factor-auth) */
export { serve } from './serve.ts'

/* Stripe is OPTIONAL in local dev: with no STRIPE_SECRET_KEY the store, cart,
   gating and everything else still work; only a real Checkout / Portal / catalog
   sync needs it, and those answer with a clear, coded 503 instead. The client is
   still constructed (the SDK wants a string) but never called unless configured. */
const STRIPE_KEY = Deno.env.get('STRIPE_SECRET_KEY') ?? ''
/* STRIPE_MOCK=1 (local only; the deploy refuses it): no Stripe at all — checkout
   completes on the spot and writes the ledger as the webhook would, the portal
   cancels the mock subscription at once, the catalog push is a no-op. Opt-in, so a
   checkout with no key and no mock still says "not configured". */
/* an id the mock made up (cus_mock_…, sub_mock_…, cs_mock_…): never sent to Stripe */
export const isMockId = (id: unknown) => /^(cus|sub|cs|pi|price)_mock_/.test(String(id ?? ''))
export const stripeMock = /^(1|true|yes|on)$/i.test(Deno.env.get('STRIPE_MOCK') ?? '')
export const stripeConfigured = STRIPE_KEY.length > 0 || stripeMock
/* whether a call would REALLY reach Stripe: the key is set and the mock is not standing in for it.
   Anything that moves money outward asks this rather than stripeConfigured, which is true under the
   mock on purpose. */
export const stripeLive = STRIPE_KEY.length > 0 && !stripeMock
/* THE STRIPE API VERSION every call is made at, here and only here (openspec: stripe-current-api). The
   library's major version pins the same one, so its types describe what arrives. */
export const STRIPE_API_VERSION = '2026-10-28.endive'
export const stripe = new Stripe(STRIPE_KEY || 'sk_test_unconfigured', {
  apiVersion: STRIPE_API_VERSION as Stripe.LatestApiVersion,
  httpClient: Stripe.createFetchHttpClient(),
})
let paymentProviderPromise: Promise<PaymentProviderAdapter> | null = null
export const getPaymentProvider = (): Promise<PaymentProviderAdapter> =>
  (paymentProviderPromise ??= createSitePaymentProvider(Deno.env.toObject(), { stripe }))
export const stripeUnconfigured = () =>
  json({ error: 'Payments are not configured in this environment (no STRIPE_SECRET_KEY).', code: 'stripe_unconfigured' }, 503)

export const admin = createClient<Database>(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  { auth: { persistSession: false, autoRefreshToken: false } },
)

const trim = (s: unknown, n = 4000) => String(s ?? '').slice(0, n)
const hash = (parts: Array<string | null | undefined>) => {
  let x = 0x811c9dc5
  const text = parts.filter(Boolean).join('|')
  for (let i = 0; i < text.length; i++) { x ^= text.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0 }
  return x.toString(16).padStart(8, '0')
}
setErrorReporter(async ({ req, fn, error }) => {
  const e = error instanceof Error ? error : new Error(trim(error, 1000))
  const stack = trim(e.stack || '', 12000)
  const message = trim(e.message || String(error), 2000)
  const route = (() => { try { return new URL(req.url).pathname } catch { return '' } })()
  const fingerprint = hash([fn, route, e.name, message, stack.split('\n').slice(0, 4).join('\n')])
  const payload = {
    name: trim(e.name || 'Error', 200),
    method: req.method,
    route,
    buildId: trim(Deno.env.get('PLATFORMKIT_BUILD_ID') || '', 120),
    commitSha: trim(Deno.env.get('PLATFORMKIT_COMMIT') || Deno.env.get('GITHUB_SHA') || Deno.env.get('VERCEL_GIT_COMMIT_SHA') || '', 120),
    userAgent: trim(req.headers.get('user-agent') || '', 500),
    at: new Date().toISOString(),
  }
  await (admin as any).rpc('record_bug_report', {
    p_fingerprint: fingerprint,
    p_source: 'edge',
    p_message: message,
    p_stack: stack,
    p_function: trim(fn, 200),
    p_route: trim(route, 500),
    p_payload: payload,
  })
})

export { cors } from './cors.ts'
import { cors } from './cors.ts'

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

export const preflight = (req: Request) =>
  req.method === 'OPTIONS' ? new Response('ok', { headers: cors }) : null

/* is the bearer the project's service key? Never by comparing strings: the key the deploy holds and
   the one the runtime injects may be the same secret in two forms (the legacy JWT, the newer
   sb_secret_… key), so the bearer is tried against the admin API — only the service role may list
   users — and is the service key if that answers */
export async function isServiceBearer(req: Request) {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return false
  if (token === (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')) return true
  try {
    const probe = createClient<Database>(Deno.env.get('SUPABASE_URL') ?? '', token, { auth: { persistSession: false, autoRefreshToken: false } })
    const { error } = await probe.auth.admin.listUsers({ page: 1, perPage: 1 })
    return !error
  } catch { return false }
}
/* the person a token is, or null when the auth service refuses it; no answer ends the request as 503 (caller.ts) */
export const userOfToken = async (token: string) => (await authAnswer(() => admin.auth.getUser(token)))?.user ?? null

/* the signed-in caller, or null */
export async function getUser(req: Request) {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return null
  const user = await userOfToken(token)
  if (user) await twoFactorCheck(user.id, token)
  return user
}

/*
 * TWO-STEP SIGN-IN, WHERE THE CALLER IS IDENTIFIED (openspec: two-factor-auth). Nothing is asked of a session that has
 * passed the second step, or on a site without the module (its policy row is absent; read at most twice a minute).
 * Otherwise, for a session that has not passed it:
 *   - somebody who turned it on, or whom a requirement covers everywhere, is refused outright (serve() answers
 *     403 two_factor_required) — as the database API refuses them before every request (two_factor_pre_request);
 *   - a function a requirement covering them names refuses them the same way;
 *   - a requirement covering them that reaches the admin holds their staff roles for this request, so rolesOf answers
 *     none and they act as a reader — the answer the database's staff checks give them too (two_factor_staff_ok).
 * When the policy or what they owe cannot be read, nobody is let through on a guess: the request ends as 503.
 */
const twoFactorOn = policyReader(() => admin.from('app_settings').select('key').eq('key', 'two_factor_policy').maybeSingle())
async function twoFactorCheck(userId: string, token: string) {
  if (aalOf(token) === 'aal2') return
  const ctx = requestContext()
  if (!ctx || !(await twoFactorOn())) return
  const data = await mustRead(() => admin.rpc('two_factor_caller', { p_user: userId }), 'the second step')
  const caller = (data ?? {}) as { owed?: boolean; requirements?: unknown }
  if (caller.owed) throw new TwoFactorRequired()
  const reqs = requirementsOf(caller.requirements)
  if (!reqs.length) return
  if (functionRequired(reqs, ctx.fn)) throw new TwoFactorRequired()
  if (coversAdmin(reqs)) ctx.staffHeld.add(userId)
}
/* may this person use a staff role on this request — false while the second step is owed (the check above) */
export const staffHeld = (userId: string | null | undefined) => !!userId && !!requestContext()?.staffHeld.has(userId)

export const appUrl = () => (Deno.env.get('APP_URL') ?? Deno.env.get('VITE_APP_URL') ?? 'http://localhost:5173').replace(/\/+$/, '')
