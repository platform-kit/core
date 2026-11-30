## ADDED Requirements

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
