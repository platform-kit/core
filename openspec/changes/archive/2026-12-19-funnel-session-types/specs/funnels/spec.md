## ADDED Requirements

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
