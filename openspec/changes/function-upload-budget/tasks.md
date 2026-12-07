# Tasks

- [x] 1.1 `compiled-rows.ts` and `compiled-catalog.ts`; `compiled.ts` keeps its exports; `share-image` reads the catalog alone.
- [x] 1.2 `build/function-uploads.mts`, the deploy's refusal, and the test in the lane.
- [x] 1.3 Docs: the deploy page.

Verified 2026-11-29: `function-uploads` passes on a managed site (largest `share-image` 4.08 MB of 4.40) and the demo (4.06 MB); `tsc` clean on the changed files; `share-image` on a managed site's dev functions answers a 1200x675 PNG for a book. Not verified: a production deploy, which is James's push.
