# Design

## Context

The kit already has the pieces this builds on: an `events`/analytics data layer in `30-analytics.sql` with RPCs gated by `may_see_figures()`, an edge-function door pattern in `_shared/serve.ts`, a dashboard (AnalyticsAdmin.vue) that reads through RPCs, and a Vite build that stamps build identity (`__PK_KIT_VERSION__`, `__PK_SITE_VERSION__`, `__PK_COMMIT_SHA__`) into the bundle. What is missing is the capture itself, the table, and the admin surface. See proposal.md - Why.

## Goals / Non-Goals

**Goals:**
- Capture that cannot break the reader's page, whatever fails inside it.
- A replay that is cheap to keep (bounded memory) and only travels with a report.
- An admin surface that reuses the dashboard's existing idiom (tabs, RPC reads, `may_see_figures()` gating) with no new auth path.

**Non-Goals:**
- No source maps upload or symbolication — stacks arrive as the browser gives them.
- No server-side (Node/edge) error capture; the edge function is a door, not a reporter.
- No replay retention policy beyond the table itself; the admin reads a window like every other dashboard read.

## Decisions

**Rolling in-memory rrweb buffer, attached at send time.** The recorder runs from page load and keeps the last ~300 events in a plain array (trimmed on push, so memory is bounded and no timer is needed). The snapshot is taken when a report is built, not streamed anywhere. Alternative considered: record-on-demand around an error — rejected because the DOM snapshot rrweb needs must be taken before the error mutates the page, and on-demand recording usually misses the interesting seconds.

**`record({ emit })` started once, guarded.** rrweb's `record` is started in `startBugCapture()` with an `emit` callback that feeds the buffer; a try/catch keeps a blocked or missing rrweb from throwing at startup. The engine's own `setRecorder` hook (session.ts) is never touched — it belongs to the ledger, and the bug capture reads only rrweb's own stream. Alternative considered: wiring rrweb through the engine's recorder hook — rejected as a coupling of two unrelated streams with different shapes (the engine's recorder receives answer corpora, not rrweb events).

**Fingerprint = message + route + top three stack lines.** Same error from many readers collapses to one row with `hits` incremented (`on conflict (fingerprint) do update`), matching how a person triages: by the bug, not by the occurrence.

**RPC first, edge function fallback, fetch last.** `record_bug_report` is granted to `anon` and `authenticated` (a bug report must be writable by a guest — the reader who saw it). If the RPC errors (network, missing function), the same payload goes to the `bug-report` edge function; a plain `fetch('/v1/bug-report', { keepalive })` is the final fallback so a report can leave even while the page is unloading. All three carry the identical payload shape.

**Modal opt-in via `?bug=1`.** The default is silence — capture and report, show nothing. The modal is kept in the file (not deleted) because the opt-in path is the supported way for a developer or a willing reader to add a note to a report; `URLSearchParams` decides per page view, so no config or storage is involved.

**Replay payload shape: `payload.replay.events` (array of rrweb events).** The admin player (`rrweb-player`, dynamically imported on click) consumes the array directly. A report with no meaningful events (nothing beyond rrweb's Meta snapshot) stores `replay: null` and the admin says so, rather than shipping an empty recording.

**Admin reads reuse the dashboard's gate.** `admin_bug_reports(days, limit)` is `SECURITY DEFINER`, granted to `authenticated`, and returns `null` unless `may_see_figures()` — the same contract as every other admin read in the analytics schema. Status changes go through `admin_bug_report_set_status(id, status)` with the same gate.

## Risks / Trade-offs

- [Replay events can be large] → the buffer is capped (~300 events) and trimmed to the tail; a report carries the tail of the session, not its whole history.
- [rrweb records what the reader sees, including what they type] → the recording travels only with a bug report the reader's error (or the reader, via the modal) triggered, to the site's own database — never to a third party; the modal's note field makes the reader's awareness explicit on the opt-in path.
- [A guest must write to the table] → only the insert RPC is granted to `anon`, and it writes fixed columns plus a JSONB payload; no table grant, no select, no update for guests.
- [Fingerprint collisions could merge different bugs] → the fingerprint mixes message, route and stack top, so a collision needs the same message on the same route with the same stack — close enough that merging is the desired outcome.

## Migration Plan

1. Apply the schema delta (`30-analytics.sql`): table, RPCs, grants — additive, no existing table touched.
2. Deploy the edge function `bug-report`.
3. Ship the theme capture (it no-ops harmlessly on a site whose schema predates it: the RPC errors, the edge fallback errors, the fetch 404s, and the page continues).
4. Rollback: the capture is client-side and additive; removing the table stops the writes, and the capture fails silently by design.

## Open Questions

- None blocking. (A future retention policy for `bug_reports` rows can be added without changing this design.)