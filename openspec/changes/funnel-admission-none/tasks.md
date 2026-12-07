# Tasks

- [x] 1.1 `none` in the admission rule: the audience predicate, the rule's words, the audience editor; verify `modules/funnels/tests/admission-none-db.test.mts`.
- [x] 1.2 Docs: funnels-and-blasts and the frontmatter reference; verify `build/docs-check.mts`.

Verified 2026-11-28: `admission-none-db` 7/7 on a fresh e2e stack (demo); `marketing` passes the new case; `docs-check` 91 pages. A managed site's three sales funnels run through every stage in one rolled-back transaction: each stage matches one funnel or none.
