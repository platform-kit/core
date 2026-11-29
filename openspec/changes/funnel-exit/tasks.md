# Tasks

- [x] 1.1 The `subscribed` event: a trigger on entitlements; verify `funnel-exit-db.test.mts`.
- [x] 1.2 `exit` in the grammar (kept on save) and the compiler (validated); verify `marketing.test.mts`.
- [x] 1.3 `funnels-run` closes the membership of whoever has a matching event after entering, before it ranks and sends; the report counts them; `funnel_members.exited`; verify `funnel-exit-db.test.mts`.
- [x] 1.4 The funnel editor sets the exit; rendered at 1280 and 390, light and dark.
- [x] 1.5 Docs: funnels-and-blasts, the internals, the frontmatter reference.
- [x] 1.6 DharmaLab: its four funnels exit on a mentorship subscription.

Verified 2026-11-29: `funnel-exit-db` 8/8 on a fresh e2e stack (demo): a grant and an upgrade each record subscribed with the tier; a dry run counts the exit and writes nothing; a run closes the membership as subscribed:tier-2 and leaves the other funnel's; `funnel-priority-db` still 6/6; `marketing` passes the new case; `pipe` 13/13; tsc clean; db-types regenerated; the editor rendered at 1280 light and dark and 390, nothing saved; DharmaLab's dev database brought to the declaration.
