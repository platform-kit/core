# Design

## Context

Every way of paying for an offer goes through one server function, the checkout function: a cart, an offer's own checkout page, and a paid session, which is paid for as it is booked. That function already reads each offer from the compiled catalogue, refuses by a `code` the page shows, and already gates some offers (an application, a term) before opening a checkout. Paid purchases are kept as rows per account with the offer's `key`, and the reader's entitlements already list the keys an account has bought. The checkout page already has a state for an offer the reader owns.

## Goals / Non-Goals

**Goals:** one product field, carried into the catalogue, checked by the checkout function before any provider is called; the checkout page's used state; the admin field.

**Non-goals (and why):**
- Card or device matching across accounts. It needs the provider's card fingerprints and a policy for shared cards; per account is the honest promise and enough for an introductory offer.
- Closing the race of two checkouts opened in parallel before either is paid. Both would be checked against no purchase. A second payment would have to be refunded by hand; adding a lock on open checkouts is more machinery than the case is worth.
- Hiding the pricing card for someone who has used the offer. The card's button leads to the checkout or the booking, which says it has been used.

## Decisions

**Data ownership.** The limit is a property of the offer, so it lives on the product file (`once: true`), is compiled into the offer's catalogue record only when set (an unmarked offer's record is byte-identical to before), and is read on the server. Alternative considered: a field on the session type. Rejected: a paid session is bought as a product, and other kinds (a download, a sampler) need the same limit.

**Identity of "the same offer".** The offer's `key`, not its `sku`: the key never changes, so renaming the sku does not reset anybody's allowance.

**What counts as having bought it.** A purchase that is paid or suspended. Refunded does not count, so a site that refunds a trial gives the person their allowance back.

**Signed in.** The check needs an account, so a once-per-person offer is never sold to a guest — including the guest paid-session path, which is otherwise allowed. The refusal uses the existing `signin` code, so pages that already send the reader to sign in on it keep doing so.

**One at a time.** A cart with more than one unit of it, or the same offer twice, is refused (`once_quantity`) rather than quietly reduced, so the buyer sees why.

**Controls.** The admin's product editor shows the field as a switch, hidden on a subscription, as the trial field is hidden on a one-off.

**Language.** Kit defaults, overridable in the checkout strings: the used state's heading and link, and the server's refusals (proposal.md quotes each). No motion is involved.

## Risks / Trade-offs

- [A person makes a second account] → accepted and said in the docs; the limit is per account.
- [Two checkouts paid at once] → documented; refund the second by hand.
- [A purchase row missing its key (very old data)] → the check matches by key only; a site that migrated from before keys existed would not see those as used. Keys have been assigned to every product file since they were introduced, so new sales always carry one.

## Migration Plan

None. No existing offer declares the field, so nothing changes until a site marks one.
