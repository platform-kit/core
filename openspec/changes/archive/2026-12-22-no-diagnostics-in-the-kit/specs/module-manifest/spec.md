## MODIFIED Requirements

### Requirement: Switching a module off removes exactly that module

Switching a module off SHALL remove everything its manifest claims — its routes, its admin
sections, its build steps, its deploy requirements, its nav items and its scheduled jobs — and
SHALL change nothing belonging to any other module. When the database declaration is applied,
jobs no longer declared by an enabled module SHALL be removed, while jobs owned by other modules
remain. A module that cannot work without another SHALL declare it, and the deploy SHALL refuse a
configuration that switches off something a live module needs, naming both.

#### Scenario: one module off

- **WHEN** any single module is switched off, every other left as it was
- **THEN** its own steps stop running, its own secrets stop being demanded, and its cron jobs are
  absent after the assembled database declaration is applied; no step starts, no step or job
  belonging to another module stops, and the deploy asks for nothing it did not ask for before

Verified by: `build/modules-off.test.mts` and `build/cron-registration.test.mts`, including a
database check that unrelated scheduled jobs remain.

#### Scenario: a module switched off that another needs

- **WHEN** a module is switched off while a module whose manifest names it as needed is still on
- **THEN** the deploy is refused, naming both modules and what to do about it

Verified by: `build/deploy-checks.mjs --test`
