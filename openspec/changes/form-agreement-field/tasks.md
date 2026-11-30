# Tasks

- [x] 1.1 `AgreementInput` in the field grammar (`text`, `agree`, `read`); the parser resolves the div, carries the text, refuses a missing one; the contract carries it to the server; verify `forms.test.mts`.
- [x] 1.2 Validation: a required agreement must be agreed.
- [x] 1.3 `FmAgreement.vue`: the scrollable text, the box, unticked until read; the div not drawn twice; rendered at 1280 and 390, light and dark.
- [x] 1.4 The `form` function stores agreed, the text, its fingerprint and the time; refuses anything else; verify `form-agreement-db.test.mts`.
- [x] 1.5 The Typeform response shape; the field inspector; the words; the docs.

Verified 2026-11-29: `forms` 322/322 (the parser resolves the text, refuses a missing div, carries it to the server; required means agreed; every kind in the fixture); `form-agreement-db` 6/6 on a fresh e2e stack (demo): not agreed is refused, agreed is stored with the form's text, its SHA-256 and the time; `pipe` 13/13; tsc clean; the field rendered at 1280 light and dark and 390 — the box unticked until the text was scrolled to its end, then ticked — from a probe form since removed.
