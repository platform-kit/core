## ADDED Requirements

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
