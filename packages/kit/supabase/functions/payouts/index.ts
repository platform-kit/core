/*
 * THE LEDGER'S DOOR. POST { action }:
 *
 *   a person about themselves — `status` (what they have earned, what is payable and when, what has
 *   been sent, and whether they can be paid at all), `connect` (an onboarding link), `refresh`
 *   (asking the processor whether it has finished with them);
 *
 *   an administrator — `due` (everybody with something payable, and what stands in the way of each),
 *   `send` (one person, or everybody sendable), `sweep` (write the lines the calls since the last
 *   sweep earned; the cron does this hourly and this is for looking now), `arrangement` (how one person is paid:
 *   by hand or automatically, and their own hold; never about themselves);
 *
 *   the schedule — `send_automatic`, with the service key: what is payable to everybody paid automatically, sent
 *   (run_payouts_send, hourly; openspec: payouts-per-person).
 *
 * Nothing here decides what anybody is owed: that is payout_rules and payouts_sweep, and this reads
 * what they wrote. Nobody may send themselves anything.
 */
import { admin, appUrl, getPaymentProvider, json, preflight, getUser, isServiceBearer } from '../_shared/lib.ts'
import { rolesOf, isAdmin } from '../_shared/roles.ts'
import { connectAccount, refreshAccount, whatIsDue, sendDue, payoutPolicy, payoutsLive, arrangementOf, lastAutomaticSend, sendAutomatic, everybodyPaid } from '../_shared/payouts.ts'
import { assertPaymentCapabilities } from '../_shared/payment-provider.mts'
import { hyperswitchClientUrl } from '../_shared/hyperswitch-api.mts'
import { serve } from '../_shared/serve.ts'   /* every function starts through serve() (openspec: two-factor-auth) */

serve(async (req: Request) => {
  const pf = preflight(req); if (pf) return pf
  if (req.method !== 'POST') return json({ error: 'method' }, 405)
  let body: any
  try { body = await req.json() } catch { body = {} }
  const action = String(body?.action ?? 'status')
  /* the schedule's, and nobody else's */
  if (action === 'send_automatic') return (await isServiceBearer(req)) ? json(await sendAutomatic()) : json({ error: 'not allowed' }, 401)
  const user = await getUser(req)
  if (!user) return json({ error: 'sign in' }, 401)
  const roles = await rolesOf(user.id)
  const staff = isAdmin(roles)
  /* ASKING ABOUT SOMEBODY ELSE IS REFUSED, not quietly answered about yourself: a page that shows
     the wrong person's earnings without saying so is worse than one that says no. */
  if (body?.user && String(body.user) !== user.id && !staff) return json({ error: 'administrators only' }, 403)

  if (action === 'status') {
    const who = staff && body?.user ? String(body.user) : user.id
    const [{ data: balance }, acct, policy] = await Promise.all([
      admin.rpc('payout_balance', { p_user: who }),
      refreshAccount(who),
      payoutPolicy(),
    ])
    const { data: lines } = await admin.from('payout_lines')
      .select('id, amount, currency, about, earned_at, payable_at, paid_at, payout_ref, reverses, rule_id')
      .eq('user_id', who).order('earned_at', { ascending: false }).limit(200)
    const { data: rules } = await admin.from('payout_rules').select('*').eq('user_id', who).eq('active', true)
    const [arrangement, lastSend] = await Promise.all([arrangementOf(who), lastAutomaticSend(who)])
    return json({ balance, account: acct, lines: lines ?? [], rules: rules ?? [], connect: policy.connect, delay: policy.delay, live: await payoutsLive(), arrangement, lastSend })
  }

  if (action === 'connect') {
    /* only ever for themselves: an onboarding link is an identity check, and nobody may start
       somebody else's. A processor that refuses says so in words — Connect not enabled on the
       account is the usual one, and a 500 would leave a person pressing a button that does nothing. */
    try { return json(await connectAccount(user.id, user.email ?? null)) }
    catch (e) { return json({ error: 'the payment processor refused to open an account: ' + String((e as Error).message ?? e), code: 'connect_refused' }, 502) }
  }

  if (action === 'refresh') return json(await refreshAccount(staff && body?.user ? String(body.user) : user.id))

  if (action === 'payout_method_session') {
    try {
      const provider: any = await getPaymentProvider()
      assertPaymentCapabilities(provider, ['payouts.connected-accounts'])
      if (provider.id !== 'hyperswitch' || !provider.createPaymentMethodSession) {
        return json({ error: 'this payment provider does not support saved payout-method setup' }, 422)
      }
      const { data: account, error } = await admin.from('payout_accounts')
        .select('provider, account_id')
        .eq('user_id', user.id)
        .maybeSingle()
      if (error) throw new Error(`payout account could not be loaded: ${error.message}`)
      if (!account || (account.provider ?? 'stripe') !== provider.id) {
        return json({ error: 'connect a payout account before adding a payout method' }, 409)
      }
      const site = new URL(appUrl())
      const returnUrl = new URL(String(body?.return_url ?? ''), site.origin)
      const payoutReturn = returnUrl.searchParams.get('payout_return') ?? ''
      const payoutReturnUrl = new URL(payoutReturn, site.origin)
      if (returnUrl.origin !== site.origin ||
          !['/billing', '/app/usage'].includes(returnUrl.pathname) ||
          returnUrl.searchParams.get('payout_setup') !== '1' ||
          returnUrl.searchParams.get('payment_method') !== 'updated' ||
          !payoutReturn.startsWith('/') || payoutReturn.startsWith('//') ||
          payoutReturn.includes('\\') || payoutReturnUrl.origin !== site.origin) {
        return json({ error: 'invalid payout-method return URL' }, 400)
      }
      const session = await provider.createPaymentMethodSession({
        customerId: account.account_id,
        returnUrl: returnUrl.toString(),
      })
      const publishableKey = Deno.env.get('HYPERSWITCH_PUBLISHABLE_KEY')
      const apiBaseUrl = Deno.env.get('HYPERSWITCH_BASE_URL')
      if (!publishableKey || !apiBaseUrl) {
        throw new Error('Hyperswitch payment-method management is missing its public SDK configuration')
      }
      return json({
        payment_method_management: {
          provider: provider.id,
          sdk_authorization: session.sdkAuthorization,
          profile_id: session.profileId,
          publishable_key: publishableKey,
          api_base_url: apiBaseUrl,
          client_url: hyperswitchClientUrl(Deno.env.get('HYPERSWITCH_CLIENT_URL')),
        },
      })
    } catch (error) {
      console.error('payout-method session failed', error)
      return json({
        error: 'payout-method setup could not be opened: ' + String((error as Error).message ?? error),
        code: 'payout_method_session_failed',
      }, 502)
    }
  }

  if (!staff) return json({ error: 'administrators only' }, 403)

  if (action === 'due') return json({ due: await whatIsDue(), live: await payoutsLive() })
  /* everybody paid here, or who might be — the desk's list, so somebody owed nothing yet can still be set up */
  if (action === 'people') return json({ people: await everybodyPaid(), live: await payoutsLive(), delay: (await payoutPolicy()).delay })

  /* HOW ONE PERSON IS PAID (openspec: payouts-per-person): by hand or automatically, and their own hold in whole days (blank
     is the site's). An administrator's decision about somebody else — never about themselves. */
  if (action === 'arrangement') {
    const who = String(body?.user ?? '')
    if (!/^[0-9a-f-]{36}$/i.test(who)) return json({ error: 'name the person' }, 400)
    if (who === user.id) return json({ error: 'how you are paid is another administrator\'s to set', code: 'self' }, 400)
    const mode = body?.mode === 'automatic' ? 'automatic' : body?.mode === 'manual' ? 'manual' : null
    if (!mode) return json({ error: 'paid by hand (manual) or automatically (automatic)' }, 400)
    const days = body?.holdDays === null || body?.holdDays === undefined || body?.holdDays === '' ? null : Number(body.holdDays)
    if (days !== null && !(Number.isInteger(days) && days >= 0 && days <= 365)) return json({ error: 'the hold is whole days, 0 to 365, or blank for the site\'s' }, 400)
    const { error } = await admin.from('payout_arrangements').upsert({ user_id: who, mode, hold_minutes: days === null ? null : days * 1440, set_by: user.id, set_at: new Date().toISOString() }, { onConflict: 'user_id' })
    if (error) return json({ error: error.message }, 500)
    return json({ arrangement: await arrangementOf(who) })
  }

  if (action === 'sweep') {
    const { data, error } = await admin.rpc('payouts_sweep')
    if (error) return json({ error: error.message }, 500)
    return json({ written: Number(data) || 0 })
  }

  if (action === 'send') {
    if (body?.user) return json(await sendDue(String(body.user)))
    const out = []
    for (const d of await whatIsDue()) if (d.sendable) out.push({ user_id: d.user_id, ...(await sendDue(d.user_id)) })
    return json({ runs: out, sent: out.filter((r) => r.sent).length })
  }

  return json({ error: 'unknown action' }, 400)
})
