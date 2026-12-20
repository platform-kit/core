# Design

## Context

- The ledger (`57-providers.sql`):
  - `payout_rules` say what a person earns;
  - `payouts_sweep()` writes one `payout_lines` row per earning, hourly, with `payable_at` set to the money's date plus the site's hold (`payout_delay()`, from `content/providers.md`);
  - `payout_accounts` is the person's own processor account, and `ready` says whether the processor will pay it.
- `_shared/payouts.ts` holds `whatIsDue()` and `sendDue(user)`. Sending claims the lines first, so a retry never pays twice. Only the payouts function's `send` action calls it, for an administrator.
- An arrangement about how a person is paid is the site's decision about that person. Payout rules are already their own rows, set by an administrator, so this follows them.

## Goals / Non-Goals

**Goals:**
- By hand or automatically, per person.
- A hold per person, falling back to the site's.
- Today's behaviour for anybody with no arrangement.

**Non-Goals:**
- A payout calendar.
- Re-dating lines already recorded.
- A person choosing their own arrangement.

## Decisions

1. **`payout_arrangements` is its own record.** It holds `user_id` (key), `mode` (`manual` | `automatic`), `hold_minutes` (null: the site's), `set_by` and `set_at`. It is state, granted to `service_role` and read by the payouts function. *Alternative:* columns on `payout_accounts`. Rejected: that row is the person's processor account, connected by them, and the arrangement is the site's decision about them.
2. **The sweep uses the person's hold.** `payouts_sweep()` computes `payable_at` with `coalesce(arrangement.hold_minutes, payout_delay())` per line. A changed hold therefore applies only to lines written after it, as the proposal says.
3. **Automatic sends go through the same `sendDue`.** A new hourly schedule, `payouts-send`, calls `run_payouts_send()`. If any automatic person has something payable, it posts to the payouts function's `send_automatic` action with the service key. That action calls `sendDue` for each automatic person whose account is ready. Each result is kept as an attempt (`payout_send_attempts`: person, outcome, amount, message, at), which is also where a failure's message lives. *Alternative:* sending from SQL. Rejected: the processor call belongs to the payment provider adapter, and `sendDue` already makes it safe to retry.
4. **The admin edits it on the person in Payouts.** The setting sits beside their pay rules, with two choices and a hold in days, saved through the payouts function's new `arrangement` action (administrators only, never about themselves). Their own payouts page reads it through `status`.

**Language and controls.** "Paid by hand" and "Paid automatically" as two radio choices, and the hold as days in a number field with the site's hold as its placeholder. All words are in the `payouts` strings.

**Data ownership.** Arrangements and send attempts are the site's records about a person, deleted with the account.

## Risks / Trade-offs

- **Money sent without a person pressing Send.** It only happens for people an administrator chose, only for lines past their hold, and only to a ready account. `sendDue` claims lines before sending, so overlapping runs cannot pay twice. The payment provider's mock covers the tests; no real transfer is made by them.

## Migration Plan

Additive. With no arrangement rows everybody is paid by hand on the site's hold, exactly as today.
