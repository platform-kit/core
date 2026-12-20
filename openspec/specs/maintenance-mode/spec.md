# maintenance-mode Specification

## Purpose
How a deploy pauses the site's functions while its backend changes, what a visitor sees and keeps during the pause, how webhooks are kept, and how a page built before the deploy is offered a reload.

## Requirements

### Requirement: Functions pause while the backend changes

For a site with a backend, the deploy SHALL mark the backend step in a file in the site's storage, and every Edge Function SHALL answer a call made during that step with `503` and `Retry-After`, before its own code runs. `MAINTENANCE_MODE=0` SHALL turn this off.

#### Scenario: a call during the backend step

- **WHEN** a visitor's page calls a function while the deploy is in its backend step
- **THEN** the function answers `503` with `{ "error": "deploying" }` and `Retry-After`, its own code does not run, and the browser can read the answer

Test: `build/maintenance.test.mts`, `build/maintenance-stack.test.mts`

#### Scenario: the deploy's own calls

- **WHEN** the deploy calls a function with the service key during its backend step
- **THEN** the call goes through

Test: `build/maintenance.test.mts`, `build/maintenance-stack.test.mts`

#### Scenario: after the backend step

- **WHEN** the backend step ends, whether it succeeds or fails
- **THEN** every call goes through

Test: `build/maintenance.test.mts`, `build/maintenance-stack.test.mts`

#### Scenario: turned off

- **WHEN** a site deploys with `MAINTENANCE_MODE=0`
- **THEN** no call is paused

Test: `build/maintenance.test.mts`, `build/maintenance-stack.test.mts`

### Requirement: Nothing stays paused

The pause SHALL end on its own when the deploy stops refreshing the file for 10 minutes, and SHALL never apply when the file cannot be read.

#### Scenario: a deploy that dies

- **WHEN** a deploy dies during its backend step and the file was last refreshed more than 10 minutes ago
- **THEN** every call goes through

Test: `build/maintenance.test.mts`, `build/maintenance-stack.test.mts`

#### Scenario: a slow but healthy deploy

- **WHEN** the backend step takes longer than 10 minutes and the deploy refreshes the file before each part
- **THEN** calls stay paused until the step ends

Test: `build/maintenance.test.mts`

#### Scenario: the file cannot be read

- **WHEN** the file cannot be read
- **THEN** every call goes through

Test: `build/maintenance.test.mts`, `build/maintenance-stack.test.mts`

### Requirement: The visitor is told and loses nothing

The site SHALL retry a call answered `deploying` on its own, for up to 3 minutes, and SHALL show the site's toast while it waits.

#### Scenario: an action during the pause

- **WHEN** a visitor submits a form while the functions are paused, and the pause ends within 3 minutes
- **THEN** the toast says the site is updating, the form is sent once the pause ends, and the visitor sees the form's usual result

Test: `build/maintenance-stack.test.mts`

#### Scenario: a pause longer than the wait

- **WHEN** the pause lasts longer than 3 minutes
- **THEN** the visitor sees the action's usual error

Test: `build/maintenance.test.mts`

### Requirement: Webhooks are not lost

A webhook whose sender retries SHALL be paused like any call. A webhook whose sender does not retry SHALL go through during the pause.

#### Scenario: a sender that retries

- **WHEN** a webhook from a sender that retries arrives during the pause
- **THEN** it is answered `503`, and its retry after the pause is handled

Test: `build/maintenance.test.mts`, `build/maintenance-stack.test.mts`

#### Scenario: a sender that does not retry

- **WHEN** a webhook from a sender that does not retry arrives during the pause
- **THEN** it is handled

Test: `build/maintenance.test.mts`, `build/maintenance-stack.test.mts`

### Requirement: Old pages are offered a reload

Every build SHALL write `/build.json` with its build ID. A page SHALL compare it with its own ID when its tab regains focus and when it navigates, and SHALL offer a reload when they differ.

#### Scenario: a page opened before a deploy

- **WHEN** a page built before the live build regains focus
- **THEN** it shows "This site was updated" with a Reload button, and the reader stays signed in

Test: `build/maintenance.test.mts`, `build/maintenance-stack.test.mts`

#### Scenario: the current page

- **WHEN** a page of the live build regains focus
- **THEN** no toast is shown

Test: `build/maintenance.test.mts`, `build/maintenance-stack.test.mts`

#### Scenario: a static site

- **WHEN** a site without a backend is deployed again while a page of it is open
- **THEN** the page offers a reload, and no call is ever paused

Test: `build/maintenance.test.mts`
