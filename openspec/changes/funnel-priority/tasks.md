# Tasks

- [x] 1.1 `priority` and `parallel` in the grammar (kept on save) and the compiler (validated, carried in funnels.json); verify `marketing.test.mts`.
- [x] 1.2 `funnels-run` sends from the highest-ranked funnel a person matches with emails left; parallel funnels apart; the report counts who waits; verify `funnel-priority-db.test.mts`.
- [x] 1.3 The funnel editor sets both; the list shows rank or parallel; rendered at 1280 and 390, light and dark.
- [x] 1.4 Docs: funnels-and-blasts, the internals, the frontmatter reference.
- [x] 1.5 DharmaLab: the four funnels ranked.

Verified 2026-11-29: `funnel-priority-db` 6/6 on a fresh e2e stack (demo) — it first failed 5/6 because a warm funnels-run kept the funnels it booted with, fixed by re-deriving them on refresh and refreshing before each run; `marketing` passes the two new cases; `pipe` 13/13; `artefacts` on DharmaLab; the editor rendered at 1280 light and dark and 390, nothing saved.
