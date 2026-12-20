# Tasks

## 1. The arrangement

- [x] 1.1 `payout_arrangements` and `payout_send_attempts` in `57-providers.sql`, with grants and classification. Verified by `declarations.test.mts`.
- [x] 1.2 `payouts_sweep()` uses the person's hold. Verified by `payout-arrangements-db.test.mts`: a 7-day person and a site-hold person, one session each.

## 2. Sending automatically

- [x] 2.1 The `payouts-send` schedule, `run_payouts_send()`, and the payouts function's `send_automatic` action over `sendDue`, with attempts kept. Verified by `payout-arrangements-db.test.mts`: Susie sent, John left payable, a not-ready account skipped and then sent, a failure kept and retried, a second run sending nothing twice.
- [x] 2.2 The `arrangement` action: administrators only, never about themselves. Verified by `payout-arrangements-db.test.mts`.

## 3. The screens

- [x] 3.1 How they are paid, on a person in Sales → Payouts; the line on the person's own payouts page; the words in the `payouts` strings. Verified by rendered screenshots at 1280 and 390, light and dark, paid by hand and automatically, and `strings.test.mts`.

## 4. Docs

- [x] 4.1 The running-a-site payouts page: by hand or automatically, the per-person hold, what the schedule does. Verified by `docs-check.mjs`.

## 5. Verify

- [x] 5.1 Run every scenario in this change's spec and report each as passed, failed or not verified, with the reason. Also run `declarations.test.mts`, `manifests.test.mts` (the new schedule), the type checks and `db-types --check`.
