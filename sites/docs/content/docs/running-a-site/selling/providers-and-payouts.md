---
title: Providers and payouts
description: How a site lets providers offer their own services, agree to terms, and see earnings and payouts.
order: 21
sources:
  [
    packages/kit/build/providers-io.mts,
    packages/kit/build/providers-push.mts,
    packages/kit/src/lib/payouts.ts,
    packages/kit/supabase/functions/providers,
    packages/kit/supabase/functions/payouts,
    packages/kit/supabase/functions/_shared/payouts.ts,
    packages/kit/supabase/functions/_shared/payment-provider.mts,
    packages/kit/src/payment-provider.d.ts,
    packages/kit/supabase/schemas/57-providers.sql,
    packages/kit/theme/src/components/admin/PayoutsAdmin.vue,
    packages/kit/theme/src/instrument/ui/results/ProviderEarnings.vue,
    packages/kit/build/payout-arrangements-db.test.mts,
  ]
reviewed: 2026-12-01
---

A provider is a person who offers their own service through the site. It is different from a store product: the offering belongs to the provider, is booked rather than added to the shopping bag, and its money is tracked against the person who earned it. The site may turn provider offerings on or off, require approval before they appear, set a delay before earnings become payable, and choose how providers connect a payout account.

## Participation and terms

The site-wide provider policy is kept in the provider settings record. Its terms are shown to providers before they offer services. When the terms change, the new version is kept as a separate agreement; a version someone has already accepted is not silently rewritten. If offering services requires approval, a new offer remains unavailable until staff approve it.

Providers connect their own payout account through the payment processor. The account belongs to the provider; staff can review payout status but cannot send that person's earnings to themselves. Sites can use managed or provider-owned account connections according to their policy.

Stripe is the built-in default. A site-owned adapter can provide these flows through the
`payouts.connected-accounts` capability; an adapter without it is refused before payout lines are
claimed. See [Payment providers](/content/docs/building-a-site/payment-providers).

## Earnings and payout status

The site records earnings as separate lines, so a provider can see what each line was for, when it was earned, when it becomes payable, and whether it has been paid. Payout rules decide which activity earns money and how it is calculated: a fixed amount or a share, including rules tied to a booking or a recurring period. A configured holding delay determines when a line can be paid. A refund reverses the related earning proportionally rather than leaving the original amount untouched.

A provider can review their own balance and payout history, connect or refresh their account, and see when a payment is not yet available, how they are paid and how long their earnings are held. Staff can review what is due and issue payouts, but providers cannot trigger a payout to another person or to themselves. This is separate from the site's fulfillment suppliers, which make or ship products; see [Suppliers](/content/docs/reference/suppliers).

## By hand or automatically

**Sales → Payouts** lists everyone the site pays or might pay: anyone with a staff role, a pay rule, an arrangement or something owed. Each row shows what is payable now (often nothing yet) and how they are paid. Open a person to set their pay rules and how they are paid:

- **By hand**: nothing goes until an administrator presses Send, for that person or with **Send everything payable**. Anyone with no setting is paid this way.
- **Automatically**: what is payable is sent without anyone pressing Send, as soon as it is past their hold and their payout account is ready. A check runs every hour (`payouts-send`, `run_payouts_send()`). It sends through the same path as Send, which marks each line before moving money, so nothing is paid twice. An account the processor has not finished with is left until it has. A refused send is kept with the processor's reason, shown on the person, and tried again next hour.
- **Held for**: how many days after the money comes in their earnings become payable, 0 to 365. Blank uses the site's hold from the provider policy. A changed hold applies to what they earn afterwards; lines already recorded keep their date.

Nobody sets how they themselves are paid; another administrator does. Each provider's own earnings page says which way they are paid and how long their earnings are held.
