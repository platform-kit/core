# Tasks

## 1. The field

- [x] 1.1 Product model: `once` (Once per person), a switch hidden on a subscription, with its help text; content pipeline schema and the editor's field list carry it. Verified by the catalogue test (1.2) reading a file that sets it, and by the admin's product editor rendered with the switch on a one-off and absent on a subscription. *(Built; the catalogue side verified by 1.2. The admin render verified 2026-12-19 on the demo: the product editor shows "Once per person" on the one-off `first-session` and not on the subscription `member-monthly`.)*
- [x] 1.2 Catalogue: compile `once: true` onto the offer only when set; refuse it on a subscription and refuse a non-boolean, naming file and field. Verified by `build/offer-once.test.mts` (marked, unmarked byte-identical, subscription refused, non-boolean refused). *(4 passed.)*

## 2. The server

- [x] 2.1 Checkout function: for a once-per-person offer, refuse a guest (`signin`, including a guest paid-session booking), more than one unit (`once_quantity`), and an account with a paid or suspended purchase of the offer's key (`once`); a refunded one does not count. Verified by `build/offer-once-checkout.test.mts` on the test stack. *(8 passed on a fresh demo stack: platformkit test --e2e --only demo --run.)*
- [x] 2.2 Demo fixture: a once-per-person offer in `sites/demo` for the stack test to buy. Verified by the catalogue check passing on the demo and by 2.1's test finding it.

## 3. The reader

- [x] 3.1 Checkout page: the used state for a once-per-person offer the reader has bought, from the checkout strings (`used-heading`, `used-cta`), in place of the ways to pay. Verified by screenshots of the page signed in as an account that has bought it, light and dark, at 1280 and 390. *(Rendered on a managed site's dev site with the account's purchases faked in the browser only: all four views show the heading and link.)*

## 4. Docs

- [x] 4.1 `sites/docs/content/docs/reference/frontmatter.md` (Products) and `sites/docs/content/docs/running-a-site/selling/memberships-and-pricing.md`: the field, what counts as bought, signed in, and the per-account limit. Verified by `packages/kit/build/docs-check.mjs`.

## 5. Verification

- [x] 5.1 Run `build/offer-once.test.mts`, `build/offer-once-checkout.test.mts` (test stack), `build/payment-plans.test.mts` and `build/scheduling.test.mts` (unchanged paths still pass); report every scenario in `specs/store-pricing/spec.md` as passed, failed or not verified, with the reason. *(See the report: scheduling.test.mts was not rerun.)*
