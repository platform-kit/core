## ADDED Requirements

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
