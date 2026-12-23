## Why

The end-to-end run (`e2e.mjs --only demo,club`) has never passed in CI: every CI run since it was added was stopped before it started. Run locally on 2026-12-22, it fails 15 tests across the two fixture sites. Some are faults in the product the tests were written to catch; some are tests that no longer match the product. Until the run passes, `isolated-test-stacks` cannot be closed and nothing that needs a database is checked.

## What Changes

Each failing test is read, its cause found, and fixed where it lies: in the product when the product is wrong, in the test when the test is out of date. No test is weakened or skipped to make the run pass.

The failures, as found:

- **Browser tests fail on missing images** (`interaction`, 7 checks): the test app answers 404 for some built images (`/static/*.webp`), and the browser checks count the load error as a failure.
- **Admin roles reach the wrong sections** (`signed-in-as`, club): provider, editor, analyst, support and admin each reach a different set of admin sections than the test expects.
- **Functions answer 404 where they should refuse** (`function-doors`, club): `email-blast`, `print-order`, `event-reminders` and `social-automation` answer 404 to a member or an unknown caller instead of refusing them.
- **Price changes reach no one** (`payment-plans-repricing`, club): a member on an old price is not told of the new one and is not moved at renewal.
- **A booking finds no open time** (`admissions-db`): the bookable person has no hours on the test stack.
- **The social connector list** (`social-oauth`): the functions load an `instagram-business` connector the test does not list.
- **The privacy link** (`tracking-consent`): the footer lacks "Do not share my personal information" where the test expects it.
- **The content API** (`content-api`): its GraphQL, sync and Images checks fail (an asset with no URL, a 404 from the Images API), and a write in git mode does not answer 405.
- **A maintenance page click times out** (`maintenance-stack`, club).
- **Two tests that cannot run in full** (`forms-api`: the runner's page never loads; `bug-reports-db`: it reports nothing).

Found on the way: a form written through the Forms API showed "There is no such form" on its first visit, because live content only reaches the next page drawn. A page that found nothing now takes the live content at once (`page-delivery`, approved with this change).

Not in this change: the Stripe test-mode payout checks (`stripe-testmode`, `payouts-db`), which fail because the Stripe test account has no Connect. They pass once Connect is turned on there.

## Impact

- Whatever code each fault is in: kit modules, the theme, functions, and the e2e runner and its tests.
- `isolated-test-stacks` closes once this run passes, its Connect checks aside.
