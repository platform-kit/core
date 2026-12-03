/*
 * POST { items: [{ sku, quantity?, variant? }], country?, return?, success?, booking? } → { url }
 * `country` is where a cart that ships goes (chosen on the site first, since Checkout prices a
 * rate by a flat list, not by the address it collects): the session allows that country alone
 * and offers the store's methods priced for it.
 * to send the buyer to the selected provider's checkout. Paid, they land on the app (`success`, a
 * path on this site, else /app; with ?checkout=success — the client reads it,
 * refreshes the entitlements and says thank you); cancelled, back where they
 * started (`return`, likewise, else the pricing page). `booking` — { event, start,
 * timeZone, notes } — is a session paid as it is booked: it rides in the session's
 * metadata, and the selected provider's webhook books it through cal.com the moment the
 * payment lands.
 *
 * Sign-in is required (a purchase always attaches to a known user). Every sku is
 * looked up in OUR catalog (catalog.json, from the product files) — amounts and
 * products are never taken from the client, and nothing can be bought that a file
 * does not declare. The selected provider is then made to match the file (offers.ts):
 * the price Checkout charges is the one the markdown says. The mode follows the offers: subscriptions go one at a time
 * through subscription mode, everything else together through payment mode. The
 * selected provider customer is created once and remembered in provider-scoped references,
 * so subscriptions, the Billing Portal and later purchases all share it. Physical
 * goods add address capture. A subscriber choosing another membership is SWITCHED —
 * the live subscription's price changed in place, prorated — and answered
 * { switched }, never sent to Checkout for a second subscription; the webhook's
 * customer.subscription.updated then moves the tier.
 */
import { stripeConfigured, stripeMock, isMockId, stripeUnconfigured, admin, json, preflight, getUser, appUrl, getPaymentProvider } from '../_shared/lib.ts'
import { sessionParams, lineQuantity, trialDaysFor } from '../_shared/checkout-params.ts'
import {
  assertPaymentCapabilities,
  normalizePaymentCheckoutResult,
  normalizePaymentSubscriptionChange,
  PaymentProviderError,
  paymentCapabilitiesForCheckout,
  paymentCapabilitiesForSubscriptionChange,
  providerScopedId,
} from '../_shared/payment-provider.mts'
import type { PaymentCheckoutLine, PaymentProviderAdapter } from '../_shared/payment-provider.d.ts'
import { checkVariant } from '../_shared/variants.ts'
import { offer, offerByKey, ensureOffer, offerMetadata, ships, printVariant, TIERS, WORDS, LISTS, PROMOTIONS } from '../_shared/offers.ts'
import { usageStripeMetadata } from '../_shared/usage-stripe.mts'
import { shipsTo, ratesFor } from '../_shared/shipping.ts'
import { throughDoor } from '../_shared/doors.ts'
import { buyable, stockKey } from '../_shared/stock.ts'   /* the one sold-out rule, the page's own */
import { guestSessionSku, mayBookAsGuest } from '../_shared/sessions/guest-booking.ts'
import { priceOf } from '../_shared/prices.ts'            /* and the one price rule, likewise */
import { apply as applyPromotions } from '../_shared/promotions.ts'   /* and the one discount rule */
import { checkoutCompleted, subscriptionChanged, subscriptionDeleted, iso } from '../_shared/ledger.ts'
import { findProviderExternalIds, linkProviderEntity } from '../_shared/payment-provider-refs.ts'
import { judge } from '../_shared/cal.ts'
import { coaching as siteCoaching } from '../_shared/pipe/site.js'
import { fresh } from '../_shared/compiled.ts'
import { commitmentOf, binding } from '../_shared/commitments.ts'   /* the compiled artefacts, re-read within a few seconds of a publish */

serve(async (req: Request) => {
  await fresh()
  const pre = preflight(req); if (pre) return pre
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405)

  /* a guest may buy print or downloads, or one public paid session when this site opted in;
     an account made later can claim the purchase only after proving its email. */
  const user = await getUser(req)
  /* checkouts from one visitor in an hour: each makes a provider session and holds stock and promotion budget */
  { const d = await throughDoor(req, 'checkout', user?.id); if (d.over) return json({ error: 'slow down', code: 'rate' }, 429) }

  let body: any
  try { body = await req.json() } catch { return json({ error: 'bad request' }, 400) }
  const items: Array<{ sku: string; quantity?: number; variant?: string }> = Array.isArray(body?.items) ? body.items : []
  if (!items.length) return json({ error: 'empty cart' }, 400)
  /* a path on this site only — never an address the client chose */
  const path = (v: unknown, dflt: string) => (typeof v === 'string' && /^\/(?!\/)[^\s]*$/.test(v) ? v.split('#')[0] : dflt)
  const back = path(body?.return, '/pricing'), done = path(body?.success, user ? '/app' : '/store')
  /* a session paid as it is booked: what to book once the payment lands */
  const bk = body?.booking && typeof body.booking === 'object' ? body.booking : null
  const booking = bk && typeof bk.event === 'string' && typeof bk.start === 'string' && !Number.isNaN(Date.parse(bk.start))
    ? JSON.stringify({ event: bk.event, start: bk.start, timeZone: typeof bk.timeZone === 'string' ? bk.timeZone : 'UTC', notes: typeof bk.notes === 'string' ? bk.notes.slice(0, 300) : '', phone: typeof bk.phone === 'string' ? bk.phone.trim().slice(0, 40) : '' }).slice(0, 500) : null

  /*
   * A PROVIDER'S OWN OFFERING IS PRICED BY ITS ROW, not by the catalog — because it is a row and
   * not a file, and the catalog is built from files. The price is read here, on the server, from the
   * offering itself: a client never sends an amount, exactly as it never does for anything else.
   *
   * Everything after this treats it as an offer like any other: one line, one purchase, one credit,
   * and book-session spends that credit. The provider receives the price inline rather than a
   * catalog price id, since there is no catalog entry to make.
   */
  const dynamic = new Map<string, any>()
  for (const it of items) {
    const sku = String(it.sku ?? '')
    if (!sku.startsWith('offering:') || dynamic.has(sku) || offer(sku)) continue
    const { data: off } = await admin.from('provider_offerings').select('id, title, price_cents, currency, state, provider_id').eq('id', sku.slice('offering:'.length)).maybeSingle()
    if (!off || off.state !== 'live') return json({ error: 'that is not for sale', code: 'gone' }, 404)
    const { data: may } = await admin.rpc('provider_may_sell', { p_user: off.provider_id })
    if (may === false) return json({ error: 'that is not for sale', code: 'gone' }, 404)
    if (!(Number(off.price_cents) > 0)) return json({ error: 'that one is free — book it without paying', code: 'free' }, 400)
    dynamic.set(sku, { sku, key: off.id, kind: 'session', billing: 'once', title: off.title, unit_amount: Number(off.price_cents), currency: String(off.currency || 'usd'), tier: null, book: null })
  }
  const offerOf = (sku: string) => offer(sku) ?? dynamic.get(sku) ?? null

  /* one line per sku (a size is a variant of one offer, not an offer of its own),
     quantities merged; which sizes were chosen rides in the session's metadata
     for the order to be fulfilled from */
  const merged = new Map<string, number>()
  const variants: string[] = []
  const shapes = new Map<string, string>()
  let needsShipping = false, subscriptions = 0, once = 0
  for (const it of items) {
    const sku = String(it.sku ?? '')
    const o = offerOf(sku)
    if (!o) return json({ error: `unknown offer ${sku}` }, 400)
    if (o.billing === 'subscription') subscriptions++; else once++
    const goods = ships(o)
    if (goods) needsShipping = true
    const qty = goods ? Math.max(1, Math.min(10, Number(it.quantity) || 1)) : 1
    merged.set(sku, goods ? Math.min(10, (merged.get(sku) ?? 0) + qty) : 1)
    /* a book in print: the choices on the line must be ones the offer sells */
    if (o.kind === 'print' || o.kind === 'download') {
      const v = printVariant(o, String(it.variant ?? '')); if (!v) return json({ error: `${sku}: not offered that way` }, 400)
      const key = [v.contents, v.cloth, v.foil].filter(Boolean).join('.')
      if (shapes.has(sku) && shapes.get(sku) !== key) return json({ error: `${sku}: one choice of this per order — check out the other on its own`, code: 'one_shape', sku }, 400)
      shapes.set(sku, key); variants.push(`${sku}:${key}x${qty}`); continue
    }
    /*
     * A GARMENT: its product type is its supplier's fact, so an offer that names none, or whose
     * axes were typed rather than taken from a catalogue, has had its type invented somewhere and
     * is not sellable. Both facts are in the catalog, so this waits on nothing — the rule a
     * product page lives by applies at the door as well.
     */
    if (o.kind === 'apparel') {
      if (!o.blueprint) return json({ error: `${sku}: no product type — it has to come from the supplier's catalogue` }, 400)
      if (!(o.options ?? []).some((x: { from: any }) => x && x.from)) return json({ error: `${sku}: its shapes were not taken from the supplier's catalogue` }, 400)
    }
    const key = shapeOf(o, String(it.variant ?? ''))
    if (key === null) return json({ error: o.kind === 'apparel' ? `${sku}: not made in that` : `${sku}: not offered that way` }, 400)
    /* ONE SHAPE OF A THING PER CHECKOUT: the line is priced, held and fulfilled per sku, so a second shape
       of the same sku would be charged and shipped as the first */
    if (shapes.has(sku) && shapes.get(sku) !== key) return json({ error: `${sku}: one choice of this per order — check out the other on its own`, code: 'one_shape', sku }, 400)
    shapes.set(sku, key)
    if (key) variants.push(`${sku}:${key}x${qty}`)
  }
  /*
   * AN OFFER THAT GATES ITS CHECKOUT (openspec: applications-and-intro-calls): one whose `before` block requires an
   * application or a call sells only to somebody with an open admission for it. A term or a plan is admitted by the
   * offer it pays for. The page shows Apply or Book a call in place of the button; this is the door for a request
   * made any other way.
   */
  for (const sku of merged.keys()) {
    const of = commitmentOf(offerOf(sku))?.of ?? sku
    const gate = offerOf(of)?.before
    if (!gate || !gate.gated) continue
    if (!user) return json({ error: `${of}: sign in first — this offer opens after an application or a call`, code: 'admission', sku: of }, 401)
    const { data: open, error: gateErr } = await admin.rpc('admission_open', { p_user: user.id, p_sku: of })
    if (gateErr) return json({ error: 'checkout could not be opened — try again in a moment' }, 500)
    if (!open) return json({ error: `${of}: checkout opens once your application is approved`, code: 'admission', sku: of }, 403)
  }
  /*
   * AND THE SHOP MUST STILL HAVE IT. The page already refused — the button is dead and the chip
   * is dimmed — but a page is a picture of a moment and this is the door. Somebody with the tab
   * open since this morning, a second buyer a second behind the first, a request made by hand:
   * all of them arrive here, and here is where a payment is or is not taken for a thing that
   * does not exist.
   *
   * The same rule the page used, from the same module, so the two cannot drift. It is advisory
   * about everything it does not know: an untracked offer, a backordered one, a count with no
   * row — all sell, as they do everywhere else.
   */
  /* the shape a sku was added at, out of the metadata line the cart built ("sku:variantxN") */
  /* the shape a sku was added at, out of the metadata line the cart built ("sku:variantxN") */
  const variantOfSku = (list: string[], sku: string) => variantIn(list, sku)

  {
    const tracked = [...merged.keys()].filter((sku) => offerOf(sku)?.tracked === true)
    if (tracked.length) {
      const { data: rows } = await admin.from('inventory').select('sku, variant, stocked, reserved').in('sku', tracked)
      const counts: Record<string, { stocked: number; reserved: number }> = {}
      for (const r of rows ?? []) counts[stockKey(r.sku, r.variant)] = { stocked: r.stocked, reserved: r.reserved }
      for (const sku of tracked) {
        const o = offerOf(sku)!
        if (!buyable(o, variantOfSku(variants, sku), counts)) return json({ error: `${sku}: sold out`, code: 'sold_out', sku }, 409)
      }
    }
  }
  const guestSessionSkuValue = !user && merged.size === 1
    ? guestSessionSku(items, booking, siteCoaching.requireAuthToBook, offerOf)
    : null
  const guestSessionOffer = guestSessionSkuValue ? offerOf(guestSessionSkuValue) : null
  const guestSessionBooking = !!guestSessionOffer
  if (!user && booking && !guestSessionBooking) return json({ error: 'guest checkout can only book one paid session', code: 'guest_session_cart' }, 400)
  if (!user && items.some((it) => {
    const o = offerOf(String(it.sku ?? ''))
    return !o || (o.kind !== 'print' && o.kind !== 'download' && !(guestSessionBooking && o.kind === 'session'))
  })) return json({ error: 'sign in to buy', code: 'signin' }, 401)
  /*
   * AN OFFER SOLD ONCE PER PERSON (openspec: offer-once-per-person). Read from the catalogue, never the request; the
   * limit is the account's, so a guest is asked to sign in (the guest paid-session path included); one unit at a
   * time; and an account already holding a paid or suspended purchase of the offer's key is refused. A refunded one
   * does not count. Every way of paying for an offer comes through here, so this is the one check.
   */
  for (const sku of merged.keys()) {
    const o = offerOf(sku)
    if (!o || o.once !== true) continue
    if (!user) return json({ error: 'Sign in to buy this — it can be bought once per person.', code: 'signin', sku }, 401)
    const asked = items.filter((it) => String(it.sku ?? '') === sku).reduce((n, it) => n + Math.max(1, Number(it.quantity) || 1), 0)
    if (asked > 1) return json({ error: 'This can be bought once per person — one at a time.', code: 'once_quantity', sku }, 400)
    const { data: had, error: hadErr } = await admin.from('purchases').select('id').eq('user_id', user.id).eq('key', o.key).in('status', ['paid', 'suspended']).limit(1)
    if (hadErr) return json({ error: 'checkout could not be opened — try again in a moment' }, 500)
    if (had && had.length) return json({ error: 'This can be bought once per person, and this account already has.', code: 'once', sku }, 409)
  }
  /*
   * A PLAN OR A TERM IS A COMMITMENT (openspec: payment-plans): bought on its own, and only once the
   * buyer has said yes to all of it — the page shows the payments, that they can't be stopped
   * part-way, what a missed one does and what follows. A membership sold in terms alone is bought
   * through one of its terms, never as itself.
   */
  for (const sku of merged.keys()) {
    const o = offerOf(sku)
    if (o?.terms_only) return json({ error: `${sku}: choose one of its terms`, code: 'choose_term' }, 400)
    if (commitmentOf(o)) {
      if (merged.size > 1) return json({ error: 'a plan is bought on its own', code: 'plan_alone' }, 400)
      if (body?.accept !== true) return json({ error: 'agree to the plan first', code: 'accept' }, 400)
    }
  }
  if (subscriptions && once) return json({ error: 'a membership is bought on its own' }, 400)
  if (subscriptions > 1) return json({ error: 'one membership at a time' }, 400)
  const mode = subscriptions ? 'subscription' : 'payment'
  /* where it ships, and what that costs by method */
  const country = String(body?.country ?? '').toUpperCase()
  if (needsShipping && !shipsTo(country)) return json({ error: country ? `we do not ship to ${country}` : 'choose where it ships', code: 'ship_to' }, 400)
  const rates = needsShipping ? ratesFor(country) : []
  const inCart = [...merged.keys()].map((sku) => offerOf(sku)).filter(Boolean) as any[]
  const { trial: offered, automaticTax: wantsAutoTax, taxId: wantsTaxId, methods } = sessionParams(inCart, mode)
  let trialDays = offered
  if (offered && user) {
    const { data: past } = await admin.from('subscriptions').select('key').eq('user_id', user.id).eq('trialed', true)
    const taken = (past || []).map((r) => r.key).filter(Boolean)
    const withTrial = inCart.find((o) => o?.trial)
    trialDays = trialDaysFor(withTrial, taken, (k: string) => (offerByKey(k)?.tier ?? null))
  }
  let selectedPaymentProvider: PaymentProviderAdapter
  try {
    selectedPaymentProvider = await getPaymentProvider()
    assertPaymentCapabilities(selectedPaymentProvider, paymentCapabilitiesForCheckout({
      mode,
      trialDays,
      automaticTax: wantsAutoTax,
      collectTaxId: wantsTaxId,
      allowedPaymentMethods: methods,
      lines: [...merged.keys()].map((sku) => ({ adjustable: !!lineQuantity(offerOf(sku)) })),
      ...(needsShipping ? { shippingAddress: 'required', shippingOptions: rates } : {}),
    }))
  } catch (error: any) {
    if (error instanceof PaymentProviderError) {
      return json({ error: error.message, code: error.code }, error.status)
    }
    throw error
  }
  /* already a subscriber: the plan is switched, not doubled */
  /* a plan for a course or a programme is its own subscription beside a membership, never switched into it */
  const targetOffer = offerOf([...merged.keys()][0])
  const intoMembership = (targetOffer?.kind === 'membership')
  let { data: live } = mode === 'subscription' && user && intoMembership
    ? await (async () => {
      const { data: rows } = await admin.from('subscriptions').select('id, sku, key, next_sku, next_key, plan_amount, current_period_start, current_period_end').eq('user_id', user.id).in('status', ['active', 'trialing', 'past_due']).order('updated_at', { ascending: false }).limit(10)
      const ids = (rows ?? []).map((r) => r.id)
      const { data: plans } = ids.length ? await admin.from('commitments').select('subscription_id').in('subscription_id', ids).eq('membership', false) : { data: [] }
      const apart = new Set((plans ?? []).map((p: any) => p.subscription_id))
      return { data: (rows ?? []).find((r) => !apart.has(r.id)) ?? null }
    })()
    : { data: null }
  /*
   * PARTWAY THROUGH A TERM, a change of plan follows the membership's policy: an upgrade or a
   * downgrade each any time, at the end of the term, or never. Another term can't be started over
   * one still owing payments. A change deferred to the end of the term is kept on the commitment
   * and made, through the ordinary subscription change, after its last payment.
   */
  if (live && user) {
    const held = await binding(live.id)
    if (held) {
      const to = offer([...merged.keys()][0])!
      if (commitmentOf(to)) return json({ error: 'finish this term before starting another', code: 'committed', ends_at: held.ends_at }, 409)
      const parent = offer(held.of_sku)
      const from = (live.key ? offerByKey(live.key) : null) ?? offer(live.sku ?? '')
      const up = (TIERS[to.tier ?? ''] ?? 0) >= (TIERS[from?.tier ?? ''] ?? 0)
      const rule = (parent?.changes ?? { upgrade: 'anytime', downgrade: 'anytime' })[up ? 'upgrade' : 'downgrade']
      if (rule === 'never') return json({ error: up ? 'this term can\'t be upgraded' : 'this term can\'t be downgraded', code: 'committed', ends_at: held.ends_at }, 409)
      if (rule === 'term-end') {
        await admin.from('commitments').update({ change_to_sku: to.sku, updated_at: new Date().toISOString() }).eq('id', held.id)
        await admin.from('subscriptions').update({ next_sku: to.sku, next_key: to.key, next_at: held.ends_at }).eq('id', live.id)
        return json({ switched: true, from: live.sku, to: to.sku, at: held.ends_at, deferred: true })
      }
    }
  }
  if (live && user) {
    const targetSku = [...merged.keys()][0]
    const target = offer(targetSku)!
    const from = (live.key ? offerByKey(live.key) : null) ?? offer(live.sku ?? '')
    const up = !from?.tier || !target.tier || (TIERS[target.tier] ?? 0) >= (TIERS[from.tier] ?? 0)
    try {
      assertPaymentCapabilities(selectedPaymentProvider, paymentCapabilitiesForSubscriptionChange({
        proration: from?.key === target.key ? 'none' : up ? 'immediate' : 'next-cycle',
      }))
    } catch (error: any) {
      if (error instanceof PaymentProviderError) {
        return json({ error: error.message, code: error.code }, error.status)
      }
      throw error
    }
  }
  if (selectedPaymentProvider.id === 'stripe' && !stripeConfigured) return stripeUnconfigured()
  /* a subscription the mock made, met with Stripe switched on: Stripe never heard of it,
     so it is ended in the ledger here and the person subscribes for real */
  if (selectedPaymentProvider.id === 'stripe' && live && !stripeMock && isMockId(live.id)) { await subscriptionDeleted(live.id, 'stripe'); live = null }
  if (live && user) {
    const sku = [...merged.keys()][0]
    const o = offer(sku)!, from = (live.key ? offerByKey(live.key) : null) ?? offer(live.sku ?? '')
    /* up or down: by the tiers' ranks (a switch between offers of one tier counts as up — now, prorated) */
    const up = !from?.tier || !o.tier || (TIERS[o.tier] ?? 0) >= (TIERS[from.tier] ?? 0)
    /* their own plan again while a step down is pending: the step down is called off */
    const keep = from?.key === o.key
    if (keep && !live.next_key) return json({ error: 'already on this plan', code: 'same-plan' }, 400)
    if (selectedPaymentProvider.id === 'stripe' && stripeMock) {
      if (keep || !up) { await admin.from('subscriptions').update(keep ? { next_sku: null, next_key: null, next_at: null } : { next_sku: sku, next_key: o.key, next_at: live.current_period_end }).eq('id', live.id); return json({ switched: true, from: live.sku, to: sku, kept: keep, at: keep ? null : live.current_period_end, mock: true }) }
      await subscriptionChanged({ id: live.id, status: 'active', customer: 'cus_mock_' + user.id.slice(0, 8), metadata: { user_id: user.id }, items: { data: [{ quantity: 1, price: { id: 'price_mock_' + sku, lookup_key: o.key, unit_amount: o.unit_amount, currency: o.currency, metadata: { key: o.key, sku, tier: o.tier } } }] }, current_period_end: Math.floor(Date.now() / 1000) + (o.period === 'weekly' ? 7 : 30) * 86400, cancel_at_period_end: false }, 'stripe')
      return json({ switched: true, from: live.sku, to: sku, mock: true })
    }
    try {
      if (selectedPaymentProvider.capabilities.includes('catalog.sync')) await ensureOffer(sku)
      if (!selectedPaymentProvider.changeSubscription) {
        throw new PaymentProviderError('subscription_change_unavailable', `Payment provider "${selectedPaymentProvider.id}" does not implement subscription changes.`, 500)
      }
      const linkedSubscriptions = await findProviderExternalIds(
        selectedPaymentProvider.id, 'subscription', 'subscriptions', live.id,
      )
      if (linkedSubscriptions.length > 1) {
        throw new PaymentProviderError('subscription_reference_ambiguous', `Payment provider "${selectedPaymentProvider.id}" has multiple subscription references for this membership.`, 409)
      }
      const providerSubscriptionId = linkedSubscriptions[0] ??
        (selectedPaymentProvider.id === 'stripe' ? live.id : null)
      if (!providerSubscriptionId) {
        throw new PaymentProviderError('subscription_reference_missing', `Payment provider "${selectedPaymentProvider.id}" has no external subscription reference for this membership.`, 409)
      }
      const changed = normalizePaymentSubscriptionChange(selectedPaymentProvider.id, await selectedPaymentProvider.changeSubscription({
        subscriptionId: providerSubscriptionId,
        offerKey: o.key,
        offer: {
          offerKey: o.key,
          sku: o.sku,
          name: o.title,
          kind: 'subscription',
          currency: o.currency,
          unitAmountMinor: o.unit_amount,
          interval: o.period === 'weekly' ? 'week' : 'month',
          metadata: offerMetadata(o),
        },
        ...(live.plan_amount != null ? { currentAmountMinor: Number(live.plan_amount) } : {}),
        ...(live.current_period_start ? { currentPeriodStart: Math.floor(new Date(live.current_period_start).getTime() / 1000) } : {}),
        ...(live.current_period_end ? { currentPeriodEnd: Math.floor(new Date(live.current_period_end).getTime() / 1000) } : {}),
        proration: keep ? 'none' : up ? 'immediate' : 'next-cycle',
        idempotencyKey: `subscription-change:${providerSubscriptionId}:${live.current_period_end ?? 'current'}:${o.key}`,
        userId: user.id,
      }))
      if (keep) {
        await admin.from('subscriptions').update({ next_sku: null, next_key: null, next_at: null }).eq('id', live.id)
        return json({ switched: true, from: live.sku, to: sku, kept: true })
      }
      if (up) {
        /* now: the rest of the period on the new plan, less the rest on the old, invoiced and
           charged at once; a card that fails leaves the plan as it was */
        await subscriptionChanged(changed.subscription, selectedPaymentProvider.id)
        return json({ switched: true, from: live.sku, to: sku })
      }
      /* down: the paid period runs to its end, then the new plan begins */
      if (!changed.nextAt) {
        throw new PaymentProviderError('subscription_schedule_missing', 'Payment provider did not return the scheduled change time.', 502)
      }
      const at = iso(changed.nextAt)
      await admin.from('subscriptions').update({ next_sku: sku, next_key: o.key, next_at: at }).eq('id', live.id)
      return json({ switched: true, from: live.sku, to: sku, at })
    } catch (e: any) {
      const message = e instanceof Error ? e.message : String(e)
      const status = e instanceof PaymentProviderError ? e.status : 502
      return json({
        error: `${selectedPaymentProvider.id}: ${message}`,
        ...(e instanceof PaymentProviderError ? { code: e.code } : {}),
      }, status)
    }
  }

  /* a session paid as it is booked is judged BEFORE anyone pays — the tier, the
     week's or month's allowance — so a refusal never comes after the money; only
     "unpaid" is expected here, since paying is what happens next */
  if (booking && user) {
    const bk = JSON.parse(booking)
    if (Date.parse(bk.start) < Date.now()) return json({ error: 'that time has passed', code: 'past' }, 400)
    const v = await judge(bk.event, user.id, user.email ?? null, null)
    if (!v.ok && v.reason !== 'unpaid') return json({ error: v.reason, code: v.reason, next: v.next ?? null, allowance: v.allowance ?? null }, 403)
    if (v.ok || !v.session || !v.session.sku || !merged.has(v.session.sku)) return json({ error: 'the session being booked is not the one being paid for', code: 'mismatch' }, 400)
  }
  if (booking && guestSessionBooking) {
    const bk = JSON.parse(booking)
    if (Date.parse(bk.start) < Date.now()) return json({ error: 'that time has passed', code: 'past' }, 400)
    const v = await judge(bk.event, null, null, null)
    if (!v.session || v.session.sku !== guestSessionSkuValue || !mayBookAsGuest(siteCoaching.requireAuthToBook, v.session.requires) || (!v.ok && v.reason !== 'unpaid')) {
      return json({ error: v.ok ? 'the session being booked is not the one being paid for' : v.reason, code: v.ok ? 'mismatch' : v.reason }, 403)
    }
  }

  /*
   * WHAT THIS BUYER PAYS, decided here and nowhere else.
   *
   * The client never sends an amount, so this is not about trusting it. It is that the lists
   * carry windows and audiences, and the answer for THIS person at THIS moment is the server’s
   * to give: a sale that ended while the tab was open must not still be honoured, and a
   * members’ price must not be had by asking for it.
   *
   * The same function the page called, over the same lists, so the amount shown and the amount
   * charged cannot differ — which is the worst bug this change could ship.
   */
  /* who they are, as a rule may ask: their live tiers come from the entitlements, never from
     anything the client said about itself */
  const myTiers: string[] = await (async () => {
    if (!user) return []
    const { data } = await admin.from('entitlements').select('key').eq('user_id', user.id).eq('kind', 'class').eq('active', true)
    return (data ?? []).map((r) => String(r.key)).filter((k: string) => k !== 'paid')
  })()
  const who = {
    customer: { class: user ? (myTiers.length ? 'subscribed' : 'authenticated') : 'guest', tiers: myTiers },
    /* where it ships is asked only of a cart that ships: claimed for a download, it would buy a country's price */
    shipping_address: { country: needsShipping ? country : '' },
  }

  /* WHAT EACH LINE STANDS AT, before any discount: the price lists, by the same rule the page
     used. A caller must name the sku, or the resolver answers nothing rather than guessing. */
  const standing = (sku: string, variant: string, quantity: number) => {
    const o = offerOf(sku)!
    const r = priceOf(LISTS, { sku, variant, currency: o.currency || 'usd', quantity, context: who })
    return r ? r.amount : o.unit_amount
  }

  /*
   * AND THEN THE DISCOUNTS, over the cart as a whole.
   *
   * This has to happen after every line has a standing price, because a promotion may depend on
   * the cart's total — "£10 off orders over £50" is the commonest discount there is. An earlier
   * version passed `item_total: 0` as a literal, which made every `gte` rule dead and every
   * `lte` rule match ALWAYS: a discount meant for small baskets was given to every basket, and
   * nothing said so. The total is computed here, from the same prices the buyer was shown.
   */
  const cart = [...merged].map(([sku, quantity]) => {
    const variant = variantOfSku(variants, sku)
    return { sku, variant, quantity, unit_price: standing(sku, variant, quantity) }
  })
  /*
   * A BUDGET IS TAKEN BEFORE THE DISCOUNT IS GIVEN, not after.
   *
   * A promotion with a limit is a promise about how much it may cost, and a promise nothing
   * counts is a decoration. The take and the check are one statement in the database, so two
   * checkouts finishing together cannot both be the last one under the limit.
   *
   * It is taken for the amount this cart WOULD get, which means working the discount out twice:
   * once to know what it is worth, and again over only the promotions whose budget allowed it.
   * A promotion refused for budget simply is not applied, and the buyer pays the undiscounted
   * price rather than seeing an error about somebody else having spent the money.
   */
  /* the budget is taken BEFORE the session exists, so it is booked against a token the session
     then carries in its metadata — which is what lets an expiry give it back */
  const sessionAbout = 'hold_' + crypto.randomUUID().replace(/-/g, '').slice(0, 24)
  const wanted = applyPromotions(cart, PROMOTIONS, { context: who })
  const allowed: any[] = []
  const took: string[] = []
  for (const promo of PROMOTIONS) {
    if (!promo.budget || !promo.budget.limit) { allowed.push(promo); continue }
    const worth = wanted.lines.reduce((n: number, l: any) => n + (l.by.includes(promo.name) ? l.discount : 0), 0)
    if (worth <= 0) { allowed.push(promo); continue }
    const { data: got } = await admin.rpc('promotion_take', {
      p_promotion: promo.name, p_kind: promo.budget.kind || 'usage', p_limit: Math.round(Number(promo.budget.limit)),
      p_amount: worth, p_about: sessionAbout, p_user: user?.id ?? null,
    })
    if (got !== false) { allowed.push(promo); took.push(promo.name + ':' + (promo.budget.kind || 'usage') + ':' + worth) }
    else console.warn('promotions: budget spent —', promo.name)
  }
  const discounted = applyPromotions(cart, allowed, { context: who })
  const paid = (sku: string, variant: string, quantity: number) => {
    const line = discounted.lines.find((l: any) => l.sku === sku && (l.variant || '') === (variant || ''))
    if (!line) return standing(sku, variant, quantity)
    /* the discount is on the LINE; the provider charges a unit price and multiplies, so it is spread
       back over the units and the remainder goes nowhere a buyer can see it */
    const q = Math.max(1, Number(quantity) || 1)
    return Math.max(0, Math.round((line.subtotal - line.discount) / q))
  }

  /* the mock: the purchase completes here, written by the same ledger code the
     webhook runs, with Stripe's objects made up; the buyer lands where a paid
     checkout would (and a mock subscription runs for a period from now) */
  if (selectedPaymentProvider.id === 'stripe' && stripeMock) {
    const id = 'cs_mock_' + crypto.randomUUID().replace(/-/g, '').slice(0, 24)
    const customer = user ? 'cus_mock_' + user.id.slice(0, 8) : 'cus_mock_guest'
    const skus = [...merged.keys()]
      const lines = [...merged].map(([sku, quantity]) => { const o = offerOf(sku)!; const v = variantOfSku(variants, sku); return { quantity, price: { id: 'price_mock_' + sku, lookup_key: o.key, product: 'prod_mock_' + sku, unit_amount: paid(sku, v, quantity), currency: o.currency, metadata: offerMetadata(o) } } })
    const total = lines.reduce((n, l) => n + l.price.unit_amount * l.quantity, 0)
    /* a guest under the mock has the address Checkout would have asked for */
    const email = user ? user.email ?? null : 'guest@example.com'
    await checkoutCompleted({ id, mode, customer, client_reference_id: user?.id ?? null, metadata: { ...(user ? { user_id: user.id } : { guest: '1' }), skus: skus.join(','), ...(variants.length ? { variants: variants.join(', ').slice(0, 500) } : {}), ...(booking ? { booking } : {}) }, line_items: { data: lines }, amount_total: total, currency: lines[0]?.price.currency ?? 'usd', customer_details: { email, name: user?.user_metadata?.full_name ?? null }, customer_email: email, payment_intent: 'pi_mock_' + id.slice(8),
      /* something ships: the address Checkout would have collected, the first method at its price */
      ...(needsShipping ? { shipping_details: { name: user?.user_metadata?.full_name ?? 'Example Buyer', address: { line1: '1 Example Street', line2: '', city: 'Anytown', state: 'NY', postal_code: '10001', country } }, shipping_level: rates[0]?.level ?? 'standard', shipping_cost: { amount_total: rates[0]?.amount ?? 0 } } : {}) }, 'stripe')
    if (mode === 'subscription' && user) {
      const o = offerOf(skus[0])!
      const days = o.period === 'weekly' ? 7 : 30
      const usageLine = o.usage?.meter ? {
        quantity: 1,
        price: {
          id: 'price_mock_usage_' + skus[0], lookup_key: `${o.key}_usage`, product: 'prod_mock_' + skus[0],
          currency: o.currency, metadata: usageStripeMetadata(o, offerMetadata(o)),
        },
      } : null
      const now = Math.floor(Date.now() / 1000)
      await subscriptionChanged({ id: 'sub_mock_' + id.slice(8), status: 'active', customer, metadata: { user_id: user.id }, items: { data: [lines[0], ...(usageLine ? [usageLine] : [])] }, current_period_start: now, current_period_end: now + days * 86400, cancel_at_period_end: false }, 'stripe')
    }
    return json({ url: `${appUrl()}${done}${done.includes('?') ? '&' : '?'}checkout=success`, mock: true })
  }

  try {
    const lines: PaymentCheckoutLine[] = []
    for (const [sku, quantity] of merged) {
      /* a provider offering has no Markdown catalog entry, so it is priced inline */
      const d = dynamic.get(sku)
      if (d) {
        lines.push({
          offerKey: d.key,
          sku,
          name: d.title,
          currency: d.currency,
          billing: 'once',
          unitAmountMinor: d.unit_amount,
          quantity,
          metadata: { sku, kind: 'session' },
        })
        continue
      }
      /*
       * THE PRICE THE PAGE SHOWED, resolved again here by the same function over the same
       * lists. Not because the client is not trusted with an amount — it never sends one — but
       * because the lists carry windows and audiences, and the answer for THIS person at THIS
       * moment is a thing only the server should decide. A sale that ended while the tab was
       * open must not still be honoured, and a members’ price must not be had by asking.
       */
      const o = offerOf(sku)!
      const v = variantOfSku(variants, sku)
      const amount = paid(sku, v, quantity)
      /*
       * A list price is a checkout-line amount; the site's catalog identity remains the
       * offer key regardless of whether the provider uses its synchronized price or inline data.
       */
      const synced = selectedPaymentProvider.capabilities.includes('catalog.sync')
        ? await ensureOffer(sku)
        : null
      const adjustable = amount === o.unit_amount ? lineQuantity(o) : null
      lines.push({
        offerKey: o.key,
        sku: o.sku,
        name: o.title,
        currency: o.currency,
        billing: o.billing === 'subscription' ? 'subscription' : 'once',
        ...(o.period ? { interval: o.period === 'weekly' ? 'week' as const : 'month' as const } : {}),
        unitAmountMinor: amount,
        quantity,
        ...(amount === o.unit_amount && synced ? { providerPriceId: synced.price } : {}),
        ...(synced?.usage_price ? { providerUsagePriceId: synced.usage_price } : {}),
        ...(adjustable ? { adjustableQuantity: adjustable } : {}),
        metadata: offerMetadata(o),
      })
    }

    /* The provider customer, created once and remembered; a guest has none — Checkout asks
       their email, and the ledger keeps it on the purchase for the account that claims it */
    let customerId: string | undefined
    let customerEmail: string | undefined
    if (user) {
      const { data: prof, error: profileError } = await admin.from('profiles')
        .select('stripe_customer_id, email').eq('id', user.id).maybeSingle()
      if (profileError) throw new Error(`could not load customer profile: ${profileError.message}`)
      customerEmail = user.email ?? prof?.email ?? undefined
      const linkedCustomers = await findProviderExternalIds(selectedPaymentProvider.id, 'customer', 'profiles', user.id)
      if (linkedCustomers.length > 1) {
        throw new PaymentProviderError('customer_reference_ambiguous', `Payment provider "${selectedPaymentProvider.id}" has multiple customer accounts for this user.`, 409)
      }
      customerId = linkedCustomers[0] ??
        (selectedPaymentProvider.id === 'stripe' ? prof?.stripe_customer_id ?? undefined : undefined)
      if (!customerId || (selectedPaymentProvider.id === 'stripe' && isMockId(customerId))) {
        if (!selectedPaymentProvider.createCustomer) {
          throw new PaymentProviderError('customer_creation_unavailable', `Payment provider "${selectedPaymentProvider.id}" does not implement customer creation.`, 500)
        }
        const created = await selectedPaymentProvider.createCustomer({
          userId: user.id,
          ...(customerEmail ? { email: customerEmail } : {}),
        })
        customerId = created.customerId
        if (selectedPaymentProvider.id === 'stripe') {
          const { error } = await admin.from('profiles').update({ stripe_customer_id: customerId }).eq('id', user.id)
          if (error) throw new Error(`Stripe customer reference was not recorded: ${error.message}`)
        }
      }
      if (!customerId) throw new Error(`payment provider "${selectedPaymentProvider.id}" returned no customer id`)
      if (!linkedCustomers.length) {
        await linkProviderEntity(selectedPaymentProvider.id, 'customer', customerId, 'profiles', user.id)
      }
    }
    const metadata = {
      ...(user ? { user_id: user.id } : { guest: '1' }),
      skus: [...merged.keys()].join(',').slice(0, 500),
      ...(variants.length ? { variants: variants.join(', ').slice(0, 500) } : {}),
      ...(booking ? { booking } : {}),
      ...(took.length ? { promos: took.join(','), hold: sessionAbout } : {}),
    }
    const shippingCurrency = inCart.find((o) => ships(o))?.currency ?? 'usd'
    if (!selectedPaymentProvider.createCheckout) {
      throw new PaymentProviderError('checkout_creation_unavailable', `Payment provider "${selectedPaymentProvider.id}" does not implement checkout creation.`, 500)
    }
    const session = normalizePaymentCheckoutResult(selectedPaymentProvider.id, await selectedPaymentProvider.createCheckout({
      idempotencyKey: `checkout:${crypto.randomUUID()}`,
      ...(user && customerId ? {
        customer: {
          userId: user.id,
          ...(customerEmail ? { email: customerEmail } : {}),
          providerCustomerId: customerId,
        },
      } : {}),
      ...(!user && customerEmail ? { customerEmail } : {}),
      mode,
      lines,
      metadata,
      successUrl: `${appUrl()}${done}${done.includes('?') ? '&' : '?'}checkout=success&session={CHECKOUT_ID}`,
      cancelUrl: `${appUrl()}${back}${back.includes('?') ? '&' : '?'}checkout=cancel`,
      /* Stripe's own codes only where the site gave nothing off: a code typed there would stack on a discount
         already worked into these amounts */
      ...(selectedPaymentProvider.id === 'stripe' && !discounted.lines.some((l: any) => l.discount > 0) ? { allowPromotionCodes: true } : {}),
      ...(mode === 'subscription' && trialDays ? { trialDays } : {}),
      /* a term paid in full that continues keeps its card for the charge when it ends; the picker says so */
      ...(mode === 'payment' && inCart.some((o) => { const c = commitmentOf(o); return c?.plan === 'full' && c.then !== 'end' }) ? { saveMethod: true } : {}),
      automaticTax: wantsAutoTax,
      collectTaxId: wantsTaxId,
      ...(methods.length ? { allowedPaymentMethods: methods } : {}),
      ...(needsShipping ? {
        shippingAddress: 'required',
        shippingCountry: country,
        collectPhone: true,
        shippingOptions: rates.map((rate) => ({
          id: String(rate.level),
          label: rate.label,
          amountMinor: rate.amount,
          currency: shippingCurrency,
          metadata: { level: String(rate.level) },
          ...(rate.min_days && rate.max_days ? {
            deliveryEstimate: { minimumDays: rate.min_days, maximumDays: rate.max_days },
          } : {}),
        })),
        ...(WORDS.final ? { shippingSubmitMessage: WORDS.final.slice(0, 1200) } : {}),
      } : {}),
    }))
    /*
     * THE UNITS ARE HELD FOR THIS SESSION, and the provider will tell us when to let them go.
     *
     * Checkout holds nothing for us. Without a reservation the last unit stays sellable while
     * somebody is typing their card in, and two people buy it; with one and no release, an
     * abandoned basket holds it until the session expires a day later. The provider emits
     * `checkout.session.expired`, which is the hook, and the webhook releases on it.
     *
     * A reservation that cannot be taken does NOT fail the checkout here: the count may have
     * gone between the page and this call, and the sale itself is the thing that must be
     * refused — `inventory_take` with `sold` does that atomically when the payment lands. This
     * is a hold, and a hold that cannot be placed simply is not placed.
     */
    await reserve(providerScopedId(selectedPaymentProvider.id, session.checkoutId), merged, variants)
    /* the checkout is opened: kept, so one left unfinished can be followed up (46-checkouts.sql; openspec: offer-checkout-page).
       A plan or a term is recorded against the offer it pays for. Never in the way of the sale. */
    if (user) {
      const rows = [...merged.keys()].map((sku) => ({ user_id: user.id, sku, offer_sku: commitmentOf(offerOf(sku))?.of ?? sku }))
      const { error: kept } = await admin.from('checkouts_started').insert(rows)
      if (kept) console.warn('create-checkout-session: checkout not recorded', kept.message)
    }
     const amountTotalMinor = lines.reduce(
       (sum, line) => sum + line.unitAmountMinor * line.quantity,
       0,
     )
     const summary = session.client ? {
       currency: lines[0]!.currency.toUpperCase(),
       mode,
       items: lines.map((line) => ({
         name: line.name,
         quantity: line.quantity,
         unitAmountMinor: line.unitAmountMinor,
         amountMinor: line.unitAmountMinor * line.quantity,
         billing: line.billing,
         ...(line.interval ? { interval: line.interval } : {}),
       })),
       amountTotalMinor,
       amountDueMinor: mode === 'subscription' && trialDays ? 0 : amountTotalMinor,
       ...(trialDays ? { trialDays } : {}),
     } : undefined
     return json({
       provider: session.provider,
       url: session.url,
       checkoutId: session.checkoutId,
       ...(session.client ? { client: session.client } : {}),
       ...(summary ? { summary } : {}),
     })
  } catch (e: any) {
    const message = e instanceof Error ? e.message : String(e)
    const status = e instanceof PaymentProviderError ? e.status : 502
    return json({
      error: `${selectedPaymentProvider.id}: ${message}`,
      ...(e instanceof PaymentProviderError ? { code: e.code } : {}),
    }, status)
  }
})

/*
 * THE SHAPE A SKU WAS ADDED AT, out of the metadata the cart built ("sku:variantxN, …"). One helper, with
 * its escapes: three copies of this pattern had been mangled by an edit that read `$\`` in a replacement
 * as "the text before the match", and one had lost its backslashes, so per-variant stock holds went to
 * no variant at all.
 */
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, (c) => '\\' + c)
function variantIn(list: string[], sku: string): string {
  const m = new RegExp('(?:^|, )' + escapeRe(sku) + ':([\\w.-]+?)x\\d+(?:,|$)').exec(list.join(', '))
  return m ? m[1] : ''
}

/*
 * WHAT SHAPE A LINE IS, checked against what the offer sells: a key its options make (filled with the
 * first of each where a part was left out, as a cart line naming none always meant) and a combination
 * the shop sells — never an invented one, which would miss the price list and be charged the base
 * price, and miss the stock and pass as available. An offer with no shapes takes none. null refuses.
 */
function shapeOf(o: { options: any; variants: any }, raw: string): string | null {
  const opts = Array.isArray(o?.options) ? o.options : []
  const listed = Array.isArray(o?.variants) ? o.variants : []
  const sold = (k: string) => listed.some((v: { variant: string; sold: boolean }) => v && v.variant === k && v.sold !== false)
  if (opts.length) {
    const chosen = checkVariant(opts, raw)
    if (!chosen) return null
    const key = Object.values(chosen).join('.')
    return !listed.length || sold(key) ? key : null
  }
  if (listed.length) return sold(raw) ? raw : null
  return raw ? null : ''
}

/* hold what is tracked for this session; a shape with no count is not tracked and is skipped */
async function reserve(sessionId: string, merged: Map<string, number>, variants: string[]): Promise<void> {
  for (const [sku, quantity] of merged) {
    const o: any = offer(sku)
    if (!o || o.tracked !== true) continue
    const variant = variantIn(variants, sku)
    try {
      await admin.rpc('inventory_take', { p_sku: sku, p_variant: variant, p_qty: quantity, p_reason: 'reserved', p_about: sessionId })
    } catch (e) {
      /* a hold is a courtesy; the sale is what must be atomic, and it is */
      console.warn('inventory: could not hold', sku, variant, (e as any)?.message ?? e)
    }
  }
}
import { serve } from '../_shared/serve.ts'   /* every function starts through serve() (openspec: two-factor-auth) */