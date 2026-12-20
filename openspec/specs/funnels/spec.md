# funnels Specification

## Purpose
Staff reach chosen readers with timed emails, one-off blasts and chat prompts, never send the same thing twice, and see what each one brought in.

## Requirements

### Requirement: Funnels and blasts go to an audience built from rules

The `funnels` module SHALL send multi-step email funnels and one-off blasts to an audience built from rules: inactive, signed up, time since purchase or session, subscription, interest, level, answered, bought, not bought, role, community access and confirmed address. Each audience SHALL show a live count of who matches now.

#### Scenario: who it goes to

- **WHEN** a funnel's audience rules are applied to the seeded accounts
- **THEN** exactly the matching accounts are enrolled, and an opted-out one is not

Verified by: `modules/funnels/tests/marketing.test.mts` under `platformkit test --e2e`

### Requirement: Nothing is sent twice

A funnel's steps SHALL be timed by elapsed time, under daily, weekly and monthly caps, per-funnel cooldowns and opt-outs. Editing or renaming a campaign SHALL never re-send it to people who already had it, and a sent blast SHALL be kept as a record that can resume without sending twice.

#### Scenario: a blast resumed

- **WHEN** a blast is interrupted part-way and resumed
- **THEN** nobody who already had it is sent it again

Verified by: `modules/funnels/tests/marketing.test.mts` under `platformkit test --e2e`

### Requirement: Every marketing email can be refused in one click

Every marketing email SHALL carry one-click unsubscribe with a confirmation page, while order emails SHALL still arrive. Links SHALL be tagged so email visits show as campaigns on the dashboard.

#### Scenario: an unsubscribed reader buys

- **WHEN** a reader who unsubscribed buys something
- **THEN** they receive the order email and no further marketing email

Verified by: `modules/funnels/tests/marketing.test.mts` under `platformkit test --e2e`

### Requirement: Each funnel reports its results

Each funnel and blast SHALL report delivery, opens, clicks per link, unsubscribes, conversions and revenue for its goal, each step against the last, and who is waiting or held back.

#### Scenario: the figures are the rows

- **WHEN** the funnel analytics are asked for a seeded funnel
- **THEN** each count equals the count recomputed from the rows

Verified by: `modules/funnels/tests/funnels-analytics.test.mts` under `platformkit test --e2e`

### Requirement: Chat prompts are funnel steps

A funnel step SHALL be able to be a chat prompt, shown after time on site or on a page, on chosen pages, for signed-in or returning visitors or with a full bag, as a pop-up or as the support panel's resting prompt, with choice trees up to three levels.

#### Scenario: a prompt on a chosen page

- **WHEN** a visitor reaches a page a chat-prompt step names
- **THEN** the prompt is shown once, and its showing is recorded

Verified by: no test yet

### Requirement: An audience can reach people who have never applied

A funnel's or blast's `admission` rule SHALL accept `none`, matching a person with no application for any offer that gates its checkout, or for the offers `abandoned-offer` names. It SHALL be listable beside `open`, `applied` and `declined`, any of which matches.

#### Scenario: an applicant leaves a never-applied audience

- **WHEN** a person with no application matches `admission: [none]` and then applies
- **THEN** they no longer match it, and they match `admission: [applied]`

Verified by: `packages/kit/modules/funnels/tests/admission-none-db.test.mts` under `platformkit test --e2e`

### Requirement: An audience can name the session types it follows

A funnel's or blast's audience SHALL accept `session-type`, a list of session types named by their file in `content/sessions/`, which narrows `since-session` to sessions of those types. A session SHALL count once it is over, accepted or ended and not marked a no-show, and the time since it SHALL be measured from its end. A booking mirrored from Cal.com SHALL record the session type its event belongs to.

#### Scenario: only the named type counts

- **WHEN** a person's only finished session is of a type the rule does not name
- **THEN** they do not match `since-session` with that `session-type`, and they do match once they have finished a session of a named type

Verified by: `packages/kit/modules/funnels/tests/session-type-db.test.mts`

#### Scenario: a finished call still counts

- **WHEN** a session of a named type is marked ended after it took place
- **THEN** the person matches `since-session` measured from the session's end, and does not match if the session was marked a no-show

Verified by: `packages/kit/modules/funnels/tests/session-type-db.test.mts` under `platformkit test --e2e`

#### Scenario: published in cloud mode

- **WHEN** a funnel naming a session type is published over content rows
- **THEN** the compiled funnel the functions read carries the session type

Verified by: `packages/kit/modules/funnels/tests/session-type-cloud.test.mts` under `platformkit test --e2e`

### Requirement: A funnel the compile refuses is never saved or published

A funnel's or blast's save, and its publish in cloud mode, SHALL compile the record on its own first and SHALL be refused, saying why, when the compile finds a fault. What is live, and the compiled artefact the functions read, SHALL stay as they were. A cloud publish's compile that still finds a fault SHALL keep the last good artefact rather than write a broken one.

#### Scenario: a misspelt session type

- **WHEN** a funnel naming a session type with no session is published over content rows, or saved
- **THEN** it is refused with the type named, the live funnel is the one published before, and the compiled funnel is unchanged

Verified by: `packages/kit/modules/funnels/tests/session-type-cloud.test.mts` under `platformkit test --e2e`

#### Scenario: the rule reads back in words

- **WHEN** an audience carries `since-session` and `session-type`
- **THEN** the rules normalize to the session types and describe as a session of those types

Verified by: `packages/kit/modules/funnels/tests/marketing.test.mts`

### Requirement: An audience can leave people out

An audience SHALL accept `exclude`, a set of the same rules, and SHALL leave out every person who matches all of them, whatever else they match. It SHALL apply to funnels, blasts and chat prompts alike. The build SHALL check the rules inside it as it checks an audience's, and SHALL refuse an `exclude` within an `exclude`.

#### Scenario: the staff are left out

- **WHEN** an audience reaches everyone with a confirmed address and excludes the admin role
- **THEN** an admin does not match it and a member does

Verified by: `packages/kit/modules/funnels/tests/audience-exclude-db.test.mts` under `platformkit test --e2e`

#### Scenario: the rule is read back and checked

- **WHEN** an audience carries `exclude`, or an `exclude` inside one
- **THEN** it reads back with what is excepted, and the nested one is refused

Verified by: `packages/kit/modules/funnels/tests/marketing.test.mts`

### Requirement: A person hears one funnel at a time

A funnel SHALL be able to declare `priority`, a whole number from 1, lower first, 100 when absent, and `parallel: true`. A person SHALL be sent a funnel's email only while no other published funnel that is not parallel, ranked above it — a lower priority, or the same priority and a name earlier in order — matches them and has an email left for them. A funnel held back SHALL keep the person's place and resume at its next email once nothing above it holds them. A parallel funnel SHALL ignore the ranking and hold back no other funnel. A funnel's chat prompts SHALL be unaffected. The build SHALL refuse a priority that is not a whole number from 1.

#### Scenario: the higher funnel first, then the lower resumes

- **WHEN** a person matches two funnels that are not parallel
- **THEN** only the higher-ranked one sends to them; once it has sent its last email, the other sends its next one

Verified by: `packages/kit/modules/funnels/tests/funnel-priority-db.test.mts`

#### Scenario: a parallel funnel runs beside the queue

- **WHEN** a person matches a ranked funnel and a parallel one
- **THEN** both send to them, and the parallel one holds back neither

Verified by: `packages/kit/modules/funnels/tests/funnel-priority-db.test.mts` under `platformkit test --e2e`

#### Scenario: the editor keeps both settings

- **WHEN** a funnel with `priority` and `parallel` is saved
- **THEN** its file keeps both, and the compiled funnel carries them

Verified by: `packages/kit/modules/funnels/tests/marketing.test.mts`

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
