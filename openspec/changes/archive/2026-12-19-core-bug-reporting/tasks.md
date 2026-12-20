# Tasks

## 1. Data layer

- [x] 1.1 Add the `bug_reports` table, `record_bug_report`, `admin_bug_reports`, `admin_bug_report_set_status` RPCs and their grants to `packages/kit/supabase/schemas/30-analytics.sql`; verify with the kit's schema test (`declarations.test.mts` / `schema.test.mts`) and by applying the schema to the local stack.
- [x] 1.2 Add the `bug-report` edge function and its wire through `_shared/serve.ts` / `_shared/lib.ts`; verify a POST to the local function writes a `bug_reports` row.

## 2. Capture

- [x] 2.1 Create `packages/kit/theme/src/lib/bug-report.ts`: rolling rrweb buffer, fingerprint, build identity, RPC→edge→fetch send chain, `reportBug` and `startBugCapture`; start it from `main.ts` and `app.ts`; verify a triggered error writes a row with replay events (checked live: report id 59 stored 35 events with kit/site/commit metadata).
- [x] 2.2 Make the modal opt-in via `?bug=1` (silent capture by default); verify a page without the flag reports with nothing shown, and `?bug=1` shows the modal with the note attached on send.

## 3. Admin surface

- [x] 3.1 Add the Bugs tab to `AnalyticsAdmin.vue` (list ranked by hits/last seen, detail with stack, route, build identity, status control, **Load replay** via dynamic `rrweb-player`); verify an authenticated admin sees rows and can set status, and a signed-out caller of `admin_bug_reports` is refused (checked: anon call returns `permission denied`).

## 4. Dev tooling

- [x] 4.1 Add `context-mode` to `packages/kit/package.json` and a VS Code setup task in `.vscode/tasks.json`; verify `npx --no-install context-mode setup --agents vscode` runs.

## 5. Verification

- [x] 5.1 Run the kit's own checks over the touched surfaces: `packages/kit/build/declarations.test.mts` (schema grants — 1444 passed after classifying `bug_reports` as state and giving the three RPCs the two-line REVOKE) and `site-boundary.test.mts` (passes; the model `boundary-review.mts` needs a logged-in `claude` CLI and runs at commit time).
- [x] 5.2 End-to-end on a deployed stack: trigger an unhandled error as a guest, confirm the row and its replay in the admin Bugs tab, set its status, and confirm the replay player renders the recorded session (verified live: report 21 shows kit 0.1.0, the rrweb player mounts and plays the recorded page in its iframe, status change to muted persisted in the database, playback trail renders).
- [x] 5.3 The list carries no replay and holds to the number asked for; `admin_bug_replay` hands over the one asked for, to those who may see the figures. Verified by `bug-reports-db.test.mts`, and on a built site by `heatmap-built.e2e.mts` (an error stored with its replay, the replay fetched only when asked for, and played).
