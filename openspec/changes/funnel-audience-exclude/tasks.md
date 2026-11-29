# Tasks

- [x] 1.1 `exclude` in the rule grammar: normalized, described, checked by the compiler; verify `marketing.test.mts`.
- [x] 1.2 The audience predicate leaves out whoever matches `exclude`; verify `audience-exclude-db.test.mts`.
- [x] 1.3 The audience editor's Except section; rendered at 1280 and 390, light and dark.
- [x] 1.4 Docs: funnels-and-blasts, the internals, the frontmatter reference.
- [x] 1.5 DharmaLab: its funnels leave out the staff.

Verified 2026-11-29: `audience-exclude-db` 6/6 on a fresh e2e stack (demo); `marketing` passes the new case; `pipe` 13/13; tsc clean; the editor's Except section rendered at 1280 light and dark and 390 (an overflow at 390 found and fixed), nothing saved; DharmaLab's dev database brought to the declaration. With it: a design greets "Hello," when the account has no name — fill checked both ways.
