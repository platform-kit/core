# Proposal

## Why

A site wants to sell an introductory offer, such as a first coaching session at a low price, that each person may buy only once. Today any offer can be bought again and again, so a low-priced first session becomes a cheaper substitute for the site's programs, and the site has to hide it and hand out a private link instead.

## What Changes

- A product can be marked **once per person**. The server refuses a second purchase of it by the same account, at checkout and when a paid session is booked.
- Buying a once-per-person offer needs a signed-in account, since the limit is held by the account. A guest who tries is asked to sign in, including on a paid session booked as a guest.
- One unit at a time: a cart or booking that asks for more than one of it is refused.
- A refunded purchase does not use up the allowance; a paid or suspended one does.
- The offer's own checkout page shows a person who has already bought it that it has been used, in place of the ways to pay.
- The admin's product editor gains the setting, and the catalog check refuses it on a subscription.

**Reader-facing copy** (kit defaults in the checkout strings, which a site may override):

The checkout page, for someone who has already bought it. Its purpose is to say plainly why there is no Pay button, and to point onward.

> **You've had this one**
>
> **See the options**

The refusals the server returns, shown where the buyer pressed pay or book. Their purpose is to say what to do next.

> This can be bought once per person, and this account already has.
>
> Sign in to buy this — it can be bought once per person.
>
> This can be bought once per person — one at a time.

The admin field. Its purpose is to say what the switch does and where it is enforced.

> **Once per person** — a buyer may buy this only once, such as a trial or an introductory session. Checked at checkout, against the buyer's account.

## Non-goals

- Stopping a person who makes a second account with another email. The limit is per account; matching cards or devices is not built.
- Limits other than one (two per person, one per household).
- Hiding the offer, or its pricing card, from someone who has used it.

## Review focus

The server-side check is the point: whether every path that takes money for the offer (a cart, the offer's own checkout, a paid session booking, a guest booking) goes through it.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `store-pricing`: adds the requirement that an offer may be limited to one purchase per person, enforced by the server.

## Impact

- **Server:** the checkout function (carts, an offer's checkout, paid session bookings, guest session bookings).
- **Catalog:** the product model, the content pipeline's product fields, the compiled catalog and its check.
- **Reader surfaces:** the offer's checkout page; the booking page, which shows the server's refusal.
- **Admin:** the product editor's new field.
- **Docs:** the documentation page on offers and checkout.