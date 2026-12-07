# Proposal

## Why

Today every person a site pays is paid the same way: an administrator presses Send, and what anybody earns is held for the site's one delay. A business pays different people differently. John is paid by hand when the owner reviews his month; Susie is paid automatically 30 days after each session, and both work on the same site.

## What Changes

- **A payout arrangement per person**, set by an administrator on the person in **Sales → Payouts**:
  - **Paid by hand**: as today; an administrator sends what is payable.
  - **Paid automatically**: what is payable is sent without anybody pressing Send, as soon as it may be sent and their payout account is ready.
  - **Held for**: how long after the money comes in their earnings become payable. Blank uses the site's hold from the provider policy (30 days in a managed site's).
- **A person with no arrangement is paid by hand, on the site's hold**: exactly today's behaviour, so nothing changes until an administrator sets one.
- **The schedule sends automatic payouts** hourly. A failed send is kept with the processor's message and tried again on the next run. Nothing is sent to an account that is not ready.
- **A changed arrangement applies from then on.** A new hold applies to earnings recorded after the change; lines already recorded keep the date they were given.

### Reader-facing copy

On a person, in Sales → Payouts:

> **How they are paid**
> ◉ By hand — an administrator sends what is due
> ○ Automatically — sent as soon as it is payable
> **Held for** [ 30 ] days after the money comes in (blank: the site's 30 days)

On the person's own payouts page:

> Paid automatically, 30 days after the money for each session comes in.

or

> Paid by the site's administrators. Earnings become payable 30 days after the money comes in.

## Non-goals

- A payout calendar (the first of the month, every Friday). Automatic means as soon as each amount is payable.
- Changing what anybody earns. The pay rules are untouched.

## Review focus

- Whether a changed hold applies only to new earnings (proposed), or also to lines already recorded and not yet paid.

## Capabilities

### New Capabilities

- `provider-payouts`: how and when each person is paid: by hand or automatically, after the site's hold or their own.

### Modified Capabilities

None.

## Impact

The providers schema (a new per-person record, the sweep's hold, the schedule), the payouts function and its shared code, the admin Payouts screen and the person's own payouts page, strings, docs (running-a-site payouts) and tests.
