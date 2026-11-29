## ADDED Requirements

### Requirement: An audience can reach people who have never applied

A funnel's or blast's `admission` rule SHALL accept `none`, matching a person with no application for any offer that gates its checkout, or for the offers `abandoned-offer` names. It SHALL be listable beside `open`, `applied` and `declined`, any of which matches.

#### Scenario: an applicant leaves a never-applied audience

- **WHEN** a person with no application matches `admission: [none]` and then applies
- **THEN** they no longer match it, and they match `admission: [applied]`

Verified by: `packages/kit/modules/funnels/tests/admission-none-db.test.mts` under `platformkit test --e2e`
