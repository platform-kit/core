# Tasks

- [x] 1.1 `session-type` in the rule grammar (`rules.ts`), normalized and described; verify `modules/funnels/tests/marketing.test.mts`.
- [x] 1.2 `email_last_session(user, types)` counts finished, attended sessions of the named types, measured from their end; the audience passes `session_type`; verify `modules/funnels/tests/session-type-db.test.mts`.
- [x] 1.3 The Cal.com webhook records a booking's session type.
- [x] 1.4 The audience editor offers session types.
- [x] 1.5 Docs: funnels-and-blasts and the frontmatter reference; verify `build/docs-check.mts`.

Verified 2026-11-28: `session-type-db` 11/11 on a fresh e2e stack (demo); `marketing` passes the new case (its 4 auth-design failures predate this change: `build/auth-config.mjs` is missing); `docs-check` 91 pages; a managed site's funnels compile and a misspelt type is refused; the audience editor rendered at 1280 light and dark and 390, a type chosen and read back, nothing saved.
- [x] 1.6 Cloud mode: a funnel naming a session type, published over rows, compiles with the type into public.compiled; verify `modules/funnels/tests/session-type-cloud.test.mts` (6/6 on a fresh e2e stack, 2026-11-28).
- [x] 1.7 A funnel or blast the compile refuses is refused at the save and at the cloud publish (the models' check compiles the record alone); a cloud compile with faults keeps the last good artefact. Verified: `session-type-cloud` 10/10 on a fresh e2e stack; `pipe` 13/13; `artefacts` 62 (a managed site) and 54 (demo).
