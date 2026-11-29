# Proposal

## Why

A funnel stops sending to someone who no longer matches its audience, but it never lets them go: they keep their place, and if they match again later — a subscriber who cancels — the sequence resumes as if nothing had happened. A sales sequence should end for good when the sale is made. There is also no server-side record that someone subscribed, so nothing can say "once they subscribe".

## What Changes

- Whenever a membership becomes active, or an active one changes tier, the database records a `subscribed` event for the person, with the tier, in `public.events` (source `server`). Every route to a membership — a provider's subscription, a payment plan or term, a grant — ends in that entitlement, so one trigger covers them all.
- A funnel may declare `exit`: `subscribed` (tiers, or `any`) and `events` (any event types). Each run first takes out anyone in the funnel with such an event after they entered: their membership row is closed with the reason, they never get its emails again, and they no longer hold a lower-ranked funnel back.
- The funnel editor sets both, the run's report counts who left, and the docs describe it.

## Capabilities

### Modified Capabilities

- `funnels`: exit conditions on events; a `subscribed` event recorded server-side.

## Impact

`40-commerce.sql` (the trigger), `60-emails.sql` (`funnel_members.exited`), the funnel grammar and compiler, `funnels-run`, the funnel editor, and the funnels docs.
