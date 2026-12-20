# Tasks

- [x] 1.1 `keepOffTables` drops a kept table's triggers before the functions they call. Verified: the plan that failed on a managed site's database applied, with the rows kept.
- [x] 1.2 A case in `build/modules-off-db.test.mts` for a module whose kept table carries a trigger (runs in the end-to-end container). Verified: support off keeps its tables, the plan applies, no trigger is left on them, and switched back on its triggers return; `platformkit test --e2e --run` on the demo, 230 passed, 0 failed
