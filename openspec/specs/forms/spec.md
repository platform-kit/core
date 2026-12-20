# forms Specification

## Purpose
A site asks questions with forms written as content and answered in its own design, keeps every answer, and serves them to other tools through a known API.

## Requirements

### Requirement: A form is a forms.md document

The `forms` module SHALL hold each form as a forms.md document under `content/forms/`, edited in a builder that never shows the grammar, and run by the kit's own runner in the site's design. Its field types SHALL be text, email, URL, phone, password, number, dropdown, multiple choice, picture choice, rating, opinion scale, date, time, date and time, file, voice and video, with validation, conditions, branching and progress.

#### Scenario: the vendored grammar

- **WHEN** forms.md's own tests run over the parts of it the kit vendored
- **THEN** they pass unchanged

Verified by: `build/forms.test.mts`

### Requirement: Every answer is kept as it is given

Every answer SHALL be saved as a row as it is given, with files in a bucket, and a reader SHALL be able to resume an unfinished form. A form MAY require sign-in, allow one answer per person, or be closed. Values in the form's link SHALL be saved with the response.

#### Scenario: an answer belongs to its respondent

- **WHEN** a respondent reads responses
- **THEN** they read only their own

Verified by: `build/ownership.test.mts` under `platformkit test --e2e`

### Requirement: Paid forms, scores and tickets

A paid form SHALL take the price at checkout first, and each purchase SHALL buy one response. A quiz-style form SHALL be scored, and a completed form MAY raise a support ticket with its title and priority taken from the answers.

#### Scenario: a passed quiz finishes its lesson

- **WHEN** a response to a scored form passes
- **THEN** every open course lesson pointing at that form is recorded done for the respondent

Verified by: `modules/courses/tests/courses-db.test.mts` under `platformkit test --e2e`

### Requirement: Webhooks and the Typeform API

A completed response SHALL be delivered to the form's webhooks, signed and retried on failure. The forms SHALL be served over Typeform's Create (read, and write in cloud mode), Responses, Webhooks and Insights APIs, with keys, so Typeform's own client works with the base changed.

#### Scenario: Typeform's client

- **WHEN** `@typeform/api-client` lists forms, reads one and its responses
- **THEN** it answers every published form, the served definition has the form's fields, and each response its typed answers

Verified by: `build/forms-api.test.mts` under `platformkit test --e2e`, `modules/api/tests/webhooks.test.mts`

### Requirement: A form can take a recorded agreement

A form SHALL be able to carry `AgreementInput`, whose `text` names a div of the same form by id. The field SHALL show that div's text in a scrollable box with a box to tick, labelled by `agree`; with `read: required`, the default, the box SHALL stay unticked until the text has been scrolled to its end. The div SHALL be drawn only inside the field. A field naming no div of the form SHALL be refused by the parser. The server SHALL accept an agreement answer only as agreed, and SHALL store it with the text the form held, its SHA-256 fingerprint and the time, taking the text from the form as the server has it.

#### Scenario: the text is resolved and checked

- **WHEN** a form's agreement field names a div of the form, or one that is not there
- **THEN** the field carries the div's text and the div is drawn only inside it, or the form is refused naming the missing id

Verified by: `packages/kit/build/forms.test.mts`

#### Scenario: an agreement is recorded with what was agreed

- **WHEN** a respondent submits an agreement field as agreed
- **THEN** the answer stored is agreed, with the form's text, that text's SHA-256 fingerprint and the time; a submission that is not agreed is refused

Verified by: `packages/kit/build/form-agreement-db.test.mts` under `platformkit test --e2e`

#### Scenario: the box waits for the reading

- **WHEN** the field is shown with a text longer than its box
- **THEN** the box cannot be ticked until the text has been scrolled to the end

Verified by: a rendered check at 1280 and 390, light and dark
