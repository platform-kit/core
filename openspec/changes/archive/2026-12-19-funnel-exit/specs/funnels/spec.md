## ADDED Requirements

### Requirement: Subscribing is recorded as an event

When a membership entitlement becomes active, or an active one changes tier, the database SHALL record a `subscribed` event for its person in `public.events`, with the tier in its properties and `server` as its source, whatever made the entitlement.

#### Scenario: a grant and an upgrade

- **WHEN** a person is granted a membership, and later moved to another tier
- **THEN** a `subscribed` event is recorded for each, naming the tier

Verified by: `packages/kit/modules/funnels/tests/funnel-exit-db.test.mts`

### Requirement: A funnel lets a person go for good

A funnel SHALL be able to declare `exit` with `subscribed` (a list of tiers, or `any`) and `events` (a list of event types). Before it sends, each run SHALL close the membership of every person in the funnel who has a matching event after they entered it, recording why; such a person SHALL never be sent the funnel's emails again, even if they match its audience later, and SHALL no longer hold back a funnel ranked below it. A dry run SHALL count them and write nothing. The build SHALL refuse an exit key it does not know.

#### Scenario: a subscriber leaves the sequence

- **WHEN** a person in a funnel whose exit names their tier subscribes, and a run follows
- **THEN** their membership of the funnel is closed as exited, and a later run sends them nothing from it

Verified by: `packages/kit/modules/funnels/tests/funnel-exit-db.test.mts`

#### Scenario: another tier does not

- **WHEN** they subscribe to a tier the exit does not name
- **THEN** they stay in the funnel

Verified by: `packages/kit/modules/funnels/tests/funnel-exit-db.test.mts` under `platformkit test --e2e`

#### Scenario: the rule is kept and checked

- **WHEN** a funnel with `exit` is saved, or carries an unknown exit key
- **THEN** its file keeps the exit, and the unknown key is refused

Verified by: `packages/kit/modules/funnels/tests/marketing.test.mts`
