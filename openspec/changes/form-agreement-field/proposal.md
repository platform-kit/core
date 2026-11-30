# Proposal

## Why

A program sold behind an application needs the buyer to agree to its terms before they start, and the site needs a record of exactly what they agreed to. A form has no way to show a long text and take a recorded agreement to it, so terms live elsewhere and nothing ties a person to the version they accepted. A full document-signing module — PDFs, signers, envelopes — is its own feature for later; this is the lightweight agreement a form can carry now.

## What Changes

- A form field kind, `AgreementInput`: a scrollable text with a box to tick. Its text is a div of the same form, named by id (`| text = coaching-agreement`), so the agreement is written as ordinary markdown in the form file. `agree` is the box's words; `read` (`required` by default) keeps the box unticked until the text has been scrolled to its end.
- The text is resolved when the form is parsed: the field carries it, the div is drawn inside the field rather than on its own, and a field naming no div of the form is refused.
- The server records the agreement itself: an agreement answer is accepted only as agreed, and is stored with the exact text the form held, its SHA-256 fingerprint and the time — taken from the form as the server has it, never from the browser.
- The builder edits the field, the docs describe it, and a response read through the Typeform-shaped API gives it as a boolean.

## Capabilities

### Modified Capabilities

- `forms`: an agreement field, recorded with the text agreed to.

## Impact

`vendor/formsmd/field-parse.js`, `src/lib/forms/parse.ts` and `validate.ts`, the form runner's blocks and a new `FmAgreement.vue`, the `form` function, the Typeform response shape, the field inspector, the forms words, and the forms docs.
