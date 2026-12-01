/*
 * SENDING WHAT IS OWED. The ledger is the database's (payout_rules, payout_lines, payout_accounts,
 * payouts_sweep, payouts_reverse); this is the one place money actually moves, and it is
 * deliberately thin:
 *
 *   NOTHING HERE DECIDES WHAT ANYBODY IS OWED. It reads the lines the sweep wrote, sends their sum
 *   and writes back what was sent. A transfer that fails leaves every line exactly as it was, so the
 *   next run sends it again — and a transfer that succeeded is written down before anything else
 *   happens, because the one unrecoverable fault here is money sent and not recorded.
 *
 *   NO CARD AND NO BANK DETAIL EVER REACHES THIS DATABASE. The processor holds them; we keep its
 *   account reference and whether payout setup is complete. Individual payouts can still be refused.
 *
 * With no keys — or PAYOUTS_MOCK=1 locally — the site still earns, still keeps its ledger and says
 * which of the two it is doing; nothing is silently skipped.
 */
import { admin, getPaymentProvider, stripeLive, appUrl } from './lib.ts'
import { assertPaymentCapabilities, PaymentProviderError, payoutStatusIsSettled } from './payment-provider.mts'

export const payoutsMock = /^(1|true|yes|on)$/i.test(Deno.env.get('PAYOUTS_MOCK') ?? '')
const providerIsLive = (providerId: string) => !payoutsMock && (providerId !== 'stripe' || stripeLive)
export const payoutsLive = async () => providerIsLive((await getPaymentProvider()).id)

/* the site's two answers about paying people, read where the projection put them */
export async function payoutPolicy(): Promise<{ connect: 'own' | 'managed'; delay: number }> {
  const { data } = await admin.from('app_settings').select('key, value').in('key', ['provider_connect', 'provider_delay'])
  const at = (k: string) => (data ?? []).find((r) => r.key === k)?.value ?? null
  return { connect: at('provider_connect') === 'own' ? 'own' : 'managed', delay: Number(at('provider_delay') ?? 43200) }
}

/*
 * THE ACCOUNT. Two arrangements, and they are two legal positions rather than a preference: the
 * processor onboards the provider (an Express account — it holds the identity checks and files the
 * reporting), or the provider brings an account they already hold (a Standard one — theirs). The
 * third arrangement, where this site collects on their behalf and reports it, would make the
 * operator a payment facilitator; build/deploy-checks.mjs refuses it by name.
 */
export async function connectAccount(userId: string, email: string | null) {
  const provider: any = await getPaymentProvider()
  assertPaymentCapabilities(provider, ['payouts.connected-accounts'])
  if (!provider.createPayoutAccount) {
    throw new Error(`payment provider "${provider.id}" cannot onboard connected accounts`)
  }
  const { connect } = await payoutPolicy()
  const { data: row } = await admin.from('payout_accounts').select('*').eq('user_id', userId).maybeSingle()
  if (row && (row.provider ?? 'stripe') !== provider.id) {
    throw new Error(`connected payout account belongs to provider "${row.provider}", not "${provider.id}"`)
  }
  const live = providerIsLive(provider.id)
  if (!live) {
    /* the mock connects in one step and says so, so every surface can be walked with no account */
    const id = row?.account_id ?? 'acct_mock_' + userId.replace(/-/g, '').slice(0, 16)
    const { error } = await admin.from('payout_accounts').upsert({
      user_id: userId, provider: provider.id, account_id: id, kind: connect, ready: true, updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' })
    if (error) throw new Error(`mock payout account could not be saved: ${error.message}`)
    return { mock: true, url: null, account_id: id, ready: true }
  }
  const account = await provider.createPayoutAccount({
    ...(row?.account_id && !String(row.account_id).startsWith('acct_mock_') ? { accountId: row.account_id } : {}),
    userId,
    ...(email ? { email } : {}),
    kind: connect,
    refreshUrl: appUrl() + '/app/coaching?connect=again',
    returnUrl: appUrl() + '/app/coaching?connect=done',
  })
  const { error } = await admin.from('payout_accounts').upsert({
    user_id: userId,
    provider: provider.id,
    account_id: account.accountId,
    kind: connect,
    ready: account.ready,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' })
  if (error) throw new Error(`connected payout account could not be saved: ${error.message}`)
  return { mock: false, url: account.onboardingUrl, account_id: account.accountId, ready: account.ready }
}

/* WHETHER THE PROCESSOR SAYS THEY MAY BE PAID. Connecting is not the same as having finished, and
   somebody half way through should be told which of the two they are. */
export async function refreshAccount(userId: string) {
  const provider: any = await getPaymentProvider()
  const { data: row } = await admin.from('payout_accounts').select('*').eq('user_id', userId).maybeSingle()
  if (!row) return { connected: false, ready: false }
  if ((row.provider ?? 'stripe') !== provider.id) {
    throw new Error(`connected payout account belongs to provider "${row.provider}", not "${provider.id}"`)
  }
  if (!providerIsLive(provider.id) || String(row.account_id).startsWith('acct_mock_')) {
    return { connected: true, ready: row.ready, mock: true }
  }
  assertPaymentCapabilities(provider, ['payouts.connected-accounts'])
  if (!provider.retrievePayoutAccount) {
    throw new Error(`payment provider "${provider.id}" cannot retrieve connected-account status`)
  }
  const account = await provider.retrievePayoutAccount(row.account_id)
  const ready = account.ready
  if (ready !== row.ready) await admin.from('payout_accounts').update({ ready, updated_at: new Date().toISOString() }).eq('user_id', userId)
  return { connected: true, ready, details: account.detailsSubmitted }
}

/* WHO IS OWED SOMETHING NOW: the released, unpaid lines gathered per person, with what stands in the
   way of paying them said rather than implied. */
export async function whatIsDue() {
  const { data: lines } = await admin.from('payout_lines').select('user_id, amount, currency')
    .is('paid_at', null).lte('payable_at', new Date().toISOString())
  const by = new Map<string, { user_id: string; amount: number; currency: string }>()
  for (const l of lines ?? []) {
    const at = by.get(l.user_id) ?? { user_id: l.user_id, amount: 0, currency: l.currency ?? 'usd' }
    at.amount += Number(l.amount) || 0
    by.set(l.user_id, at)
  }
  const ids = [...by.keys()]
  if (!ids.length) return []
  const { data: people } = await admin.from('profiles').select('id, display_name, first_name, username, email').in('id', ids)
  const { data: accts } = await admin.from('payout_accounts').select('user_id, account_id, kind, ready').in('user_id', ids)
  return [...by.values()].map((d) => {
    const p = (people ?? []).find((x) => x.id === d.user_id)
    const a = (accts ?? []).find((x) => x.user_id === d.user_id)
    return {
      ...d,
      name: p?.display_name || p?.first_name || (p?.username ? '@' + p.username : null), email: p?.email ?? null,
      connected: !!a, ready: !!a?.ready, kind: a?.kind ?? null,
      /* A REVERSAL CAN LEAVE A PERSON OWED NOTHING OR LESS. Nothing is sent, and it is not a demand:
         it stands against whatever they earn next. */
      sendable: d.amount > 0 && !!a?.ready,
      why: d.amount <= 0 ? 'a reversal stands against what is earned next'
        : !a ? 'no account connected yet'
        : !a.ready ? 'the account is connected but the processor has not finished with it'
        : null,
    }
  }).sort((a, b) => b.amount - a.amount)
}

/*
 * SEND ONE PERSON WHAT IS DUE. The lines are claimed FIRST — stamped with a reference nothing has
 * sent yet — and only then is the transfer made. An uncertain Hyperswitch result keeps that
 * reference so a retry can retrieve the same payout instead of creating another one.
 */
export async function sendDue(userId: string) {
  const now = new Date().toISOString()
  const { data: lines } = await admin.from('payout_lines').select('id, amount, currency, payout_ref')
    .eq('user_id', userId).is('paid_at', null).lte('payable_at', now)
  const rows = lines ?? []
  if (!rows.length) return { sent: 0, amount: 0, reason: 'nothing is payable' }
  const existingRef = rows.find((line) => typeof line.payout_ref === 'string' && line.payout_ref)?.payout_ref ?? null
  const payoutRows = existingRef
    ? rows.filter((line) => line.payout_ref === existingRef)
    : rows.filter((line) => !line.payout_ref)
  const amount = payoutRows.reduce((n, line) => n + (Number(line.amount) || 0), 0)
  if (!payoutRows.length || amount <= 0) {
    return { sent: 0, amount, reason: payoutRows.length ? 'a reversal stands against what is earned next' : 'payout lines are already being reconciled' }
  }
  const provider: any = await getPaymentProvider()
  assertPaymentCapabilities(provider, ['payouts.connected-accounts'])
  if (!provider.createPayout) throw new Error(`payment provider "${provider.id}" cannot create payouts`)
  const { data: acct } = await admin.from('payout_accounts').select('*').eq('user_id', userId).maybeSingle()
  if (!acct || !acct.ready) return { sent: 0, amount, reason: acct ? 'the account is not ready' : 'no account connected' }
  if ((acct.provider ?? 'stripe') !== provider.id) {
    throw new Error(`connected payout account belongs to provider "${acct.provider}", not "${provider.id}"`)
  }
  /* an account the mock connected is never sent to the processor, as refreshAccount never asks it about one */
  const live = providerIsLive(provider.id) && !String(acct.account_id).startsWith('acct_mock_')
  const currency = payoutRows[0].currency ?? 'usd'
  const ref = existingRef ?? (live ? 'po_' : 'po_mock_') + crypto.randomUUID().replace(/-/g, '').slice(0, 16)
  const ids = payoutRows.map((line) => line.id)

  if (!existingRef) {
    const { data: claimed, error: claimErr } = await admin.from('payout_lines')
      .update({ payout_ref: ref })
      .in('id', ids)
      .is('paid_at', null)
      .is('payout_ref', null)
      .select('id')
    if (claimErr) return { sent: 0, amount, reason: 'the ledger refused the claim: ' + claimErr.message }
    if ((claimed ?? []).length !== ids.length) {
      if (claimed?.length) {
        const { error } = await admin.from('payout_lines')
          .update({ payout_ref: null })
          .in('id', claimed.map((line) => line.id))
          .is('paid_at', null)
        if (error) throw new Error(`partial payout claim could not be released: ${error.message}`)
      }
      return { sent: 0, amount, reason: 'another payout run already claimed these lines' }
    }
  }

  try {
    let result: { payoutId: string; status: string } | null = null
    if (live) {
      result = await provider.createPayout({
        accountId: acct.account_id,
        amountMinor: amount,
        currency,
        idempotencyKey: ref,
        metadata: { user_id: userId, lines: String(ids.length), ref },
      })
    }
    if (provider.id === 'hyperswitch' && result && !payoutStatusIsSettled(result.status)) {
      return {
        sent: 0,
        amount,
        currency,
        ref,
        status: result.status,
        reason: `Hyperswitch payout is ${result.status}; its ledger claim is retained for reconciliation`,
      }
    }
    const { error: paidError } = await admin.from('payout_lines')
      .update({ paid_at: new Date().toISOString() })
      .in('id', ids)
    if (paidError) {
      return { sent: 0, amount, reason: 'the payout was sent but the ledger could not record it: ' + paidError.message }
    }
    return { sent: ids.length, amount, currency, ref, mock: !live }
  } catch (e: any) {
    const uncertain = provider.id === 'hyperswitch' &&
      e instanceof PaymentProviderError && e.status >= 500
    if (!uncertain) {
      const { error } = await admin.from('payout_lines')
        .update({ payout_ref: null })
        .in('id', ids)
        .is('paid_at', null)
      if (error) throw new Error(`payout failed and its ledger claim could not be released: ${error.message}`)
    }
    return { sent: 0, amount, reason: 'the transfer was refused: ' + String((e as Error).message ?? e) }
  }
}

/*
 * HOW A PERSON IS PAID (openspec: payouts-per-person): by hand (an administrator's Send, as always) or automatically, and
 * their own hold where it differs from the site's. No row is by hand on the site's hold.
 */
export type Arrangement = { mode: 'manual' | 'automatic'; holdMinutes: number | null; setAt: string | null }
export async function arrangementOf(userId: string): Promise<Arrangement> {
  const { data } = await admin.from('payout_arrangements').select('mode, hold_minutes, set_at').eq('user_id', userId).maybeSingle()
  return { mode: data?.mode === 'automatic' ? 'automatic' : 'manual', holdMinutes: data?.hold_minutes ?? null, setAt: data?.set_at ?? null }
}
export async function lastAutomaticSend(userId: string) {
  const { data } = await admin.from('payout_send_attempts').select('outcome, amount, currency, message, at').eq('user_id', userId).order('at', { ascending: false }).limit(1).maybeSingle()
  return data ?? null
}

/*
 * THE SCHEDULE'S SEND (run_payouts_send, hourly): everybody paid automatically who has something payable, each through
 * the same sendDue an administrator's Send uses — which claims the lines before moving money, so a run that overlaps
 * another sends nothing twice. An account the processor has not finished with is left until it has; every send, and
 * every refusal in the processor's words, is kept, and a refused send is simply tried again next hour.
 */
export async function sendAutomatic() {
  const { data: auto } = await admin.from('payout_arrangements').select('user_id').eq('mode', 'automatic')
  const ids = (auto ?? []).map((a) => a.user_id)
  if (!ids.length) return { people: 0, sent: 0, results: [] as any[] }
  const due = (await whatIsDue()).filter((d) => ids.includes(d.user_id))
  const results: any[] = []
  for (const d of due) {
    if (!d.sendable) { results.push({ user: d.user_id, outcome: 'skipped', reason: d.why }); continue }
    let r: any
    try { r = await sendDue(d.user_id) } catch (e: any) { r = { sent: 0, amount: d.amount, reason: String(e?.message ?? e) } }
    const outcome = r.sent > 0 ? 'sent' : 'failed'
    await admin.from('payout_send_attempts').insert({ user_id: d.user_id, outcome, amount: Number(r.amount ?? d.amount) || 0, currency: r.currency ?? d.currency ?? null, payout_ref: r.ref ?? null, message: outcome === 'sent' ? null : String(r.reason ?? '').slice(0, 500) })
    results.push({ user: d.user_id, outcome, amount: r.amount, reason: r.reason ?? null })
  }
  return { people: due.length, sent: results.filter((r) => r.outcome === 'sent').length, results }
}

/*
 * EVERYBODY THE SITE PAYS, OR MIGHT (openspec: payouts-per-person): the staff (anybody holding a role), and anybody with a
 * pay rule, an arrangement or a line — each with what is payable now (often nothing yet), what stands in the way, and how
 * they are paid. The desk lists people from here, so somebody owed nothing yet can still be given rules and an arrangement.
 */
export async function everybodyPaid() {
  const [{ data: staff }, { data: rules }, { data: arr }, due] = await Promise.all([
    admin.from('profiles').select('id').not('roles', 'eq', '{}'),
    admin.from('payout_rules').select('user_id').eq('active', true),
    admin.from('payout_arrangements').select('user_id, mode, hold_minutes'),
    whatIsDue(),
  ])
  const ids = [...new Set([...(staff ?? []).map((p) => p.id), ...(rules ?? []).map((r) => r.user_id), ...(arr ?? []).map((a) => a.user_id), ...due.map((d) => d.user_id)])]
  if (!ids.length) return []
  const [{ data: people }, { data: accts }] = await Promise.all([
    admin.from('profiles').select('id, display_name, first_name, username, email').in('id', ids),
    admin.from('payout_accounts').select('user_id, ready').in('user_id', ids),
  ])
  const ruled = new Set((rules ?? []).map((r) => r.user_id))
  return ids.map((id) => {
    const d = due.find((x) => x.user_id === id)
    const p = (people ?? []).find((x) => x.id === id)
    const a = (accts ?? []).find((x) => x.user_id === id)
    const g = (arr ?? []).find((x) => x.user_id === id)
    return {
      user_id: id, amount: d?.amount ?? 0, currency: d?.currency ?? 'usd',
      name: p?.display_name || p?.first_name || (p?.username ? '@' + p.username : null), email: p?.email ?? null,
      connected: !!a, ready: !!a?.ready, sendable: !!d?.sendable, why: d?.why ?? null, rules: ruled.has(id),
      arrangement: { mode: g?.mode === 'automatic' ? 'automatic' : 'manual', holdMinutes: g?.hold_minutes ?? null },
    }
  }).sort((x, y) => (y.amount - x.amount) || String(x.name || x.email || '').localeCompare(String(y.name || y.email || '')))
}
