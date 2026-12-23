## ADDED Requirements

### Requirement: The end-to-end run passes

The end-to-end run over the demo and the club fixture SHALL pass. A failing test SHALL be fixed where its cause lies, in the product or in the test, and never skipped or loosened to pass. A check that needs a setting on an outside account SHALL say which setting.

#### Scenario: the run over both fixtures

- **WHEN** `e2e.mjs --only demo,club` runs with a Stripe test key whose account has Connect
- **THEN** every test passes

#### Scenario: an outside account lacks a setting

- **WHEN** the Stripe test account has no Connect
- **THEN** only the checks that create connected accounts fail, each naming Connect
