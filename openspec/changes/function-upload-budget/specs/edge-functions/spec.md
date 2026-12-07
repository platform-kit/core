## ADDED Requirements

### Requirement: Every function fits what the server will bundle

Each Edge Function's upload, measured as the Supabase CLI decides it (every file named on an import or export line of a file it reaches, comments and JSON included), SHALL stay within a budget under the 5 MB that server-side bundling accepts. The test lane SHALL fail a function over it, and the deploy SHALL refuse before uploading anything, naming each function over it, its size and its largest files. A function that needs one compiled artefact SHALL be able to read it without shipping the others.

#### Scenario: the walk is the CLI's

- **WHEN** a fixture names files by a re-export, a type import, a comment after "export", a plain dynamic import and a dynamic import with options
- **THEN** the first four are counted and the last is not, as the CLI uploads them

Verified by: `packages/kit/build/function-uploads.test.mts`

#### Scenario: every function within the budget

- **WHEN** the site under test's functions are measured
- **THEN** each is within the budget; `share-image` reads the catalog alone and uploads under 4.1 MB

Verified by: `packages/kit/build/function-uploads.test.mts` (a managed site 62/0, demo 70/0, 2026-11-29)
