# Proposal

## Why

A site built on the kit has no way to know it broke. An unhandled error in a reader's browser vanishes, and the person running the site learns about it from a support email, if at all. The kit already has analytics, an admin, and an edge-function door; a built-in bug report with a session replay closes that gap the way a hosted tracker (Bugsnag, Sentry) would, without a third party holding the data.

## What Changes

- Unhandled browser errors (`error`, `unhandledrejection`) and manual reports (`window.reportPlatformKitBug(message, details)`) are captured and written to a new `bug_reports` table through the `record_bug_report` RPC, with the edge function `bug-report` as a fallback door.
- Every report carries a rolling rrweb recording of the session (the last ~300 events), the route, the message, the stack, and the build's identity (kit version, site version, commit SHA), so an admin can watch what the reader saw.
- Reports are grouped by a fingerprint (message + route + top of stack) and count hits, so a hundred readers hitting the same bug are one row, not a hundred.
- The admin dashboard's Analytics area gains a **Bugs** tab: the reports ranked by hits and recency, each with its stack, route, build identity and a **Load replay** player (rrweb-player), and a status (new, acknowledged, fixed) an admin can set.
- The reader-facing modal is **opt-in only** (`?bug=1` on the address): capture and reporting always run; the modal never interrupts a reader by default.
- The dev tooling `context-mode` is installed as a standard kit dev dependency and a VS Code task, so every developer on the kit or a kit site has it.

Non-goals: no error capture in the kit's Node build tooling (the build already fails loudly); no third-party tracker; no replay of signed-in members' private data beyond what the recording already shows.

## Capabilities

### New Capabilities

- `bug-reporting`: browser error capture, the report payload (message, stack, route, build identity, rolling replay), the write door (RPC + edge fallback), grouping by fingerprint, and the admin's Bugs tab with replay and status.

### Modified Capabilities

<!-- analytics' dashboards gain a Bugs tab; its requirement text already covers "tabs, one shown at a time" for the dashboard generally, and the Bugs tab is a new read beside the existing ones. The new `bug-reporting` capability owns the behavior; the dashboard tab is its admin surface, so no analytics requirement text changes. -->

## Impact

- `packages/kit/supabase/schemas/30-analytics.sql` — the `bug_reports` table, `record_bug_report`, `admin_bug_reports`, `admin_bug_report_set_status` RPCs, grants.
- `packages/kit/supabase/functions/bug-report/index.ts` (new) and `_shared/serve.ts` — the edge fallback door.
- `packages/kit/theme/src/lib/bug-report.ts` (new) — capture, rolling replay, send; `main.ts` / `app.ts` start it.
- `packages/kit/theme/src/components/AnalyticsAdmin.vue` — the Bugs tab, detail panel, replay player.
- `packages/kit/package.json` — `rrweb`, `rrweb-player`, `context-mode`; `.vscode/tasks.json` — the setup task.