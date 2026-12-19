---
title: Bug reporting and session replay
description: Every page error captured with a rolling rrweb replay and reported to the site's own database; the admin Bugs tab that reads, replays and triages them; the manual door a developer or a willing reader uses.
order: 56.85
sources:
  [
    packages/kit/theme/src/lib/posthog-capture.ts,
    packages/kit/theme/src/lib/bug-replay.ts,
    packages/kit/theme/src/components/AnalyticsAdmin.vue,
    packages/kit/supabase/schemas/30-analytics.sql,
    packages/kit/supabase/functions/bug-report,
    packages/kit/build/declarations.mts,
  ]
reviewed: 2026-12-19
---

## What a site gets

A reader's page throws, and the site learns it. `startBugCapture()` (`theme/src/lib/posthog-capture.ts`), called from the theme's `main.ts` and `app.ts` and started once whichever runs first, hooks `window.onerror` and `unhandledrejection`. An error is fingerprinted — message, route and the top three stack lines hashed — and sent along the send chain: the `record_bug_report` RPC first, the `bug-report` edge function second, a plain `keepalive` fetch last, so a report leaves even while the page unloads. All three carry the identical payload shape. The same error also goes to the analytics as a small `$exception` event, through posthog-js, on a site with an analytics source.

The replay is the kit's own (`theme/src/lib/bug-replay.ts`), not posthog-js's, which only sends recordings away and cannot hand back the last moments. rrweb starts once the page is idle, on a site with a backend. It keeps the last one or two stretches of up to 500 steps, each opening with a whole picture of the page, so a long visit can still be played. What a reader types is masked. The recording stays in the page's memory and leaves it only as a report's `payload.replay.events`, once for each different error on a page: a repeat counts a hit and leaves the stored replay as it is. The picture carries the page's styles, so a report can be a megabyte.

The same error from many readers collapses to one row: `bug_reports` upserts on the fingerprint and increments `hits`, so the admin triages by the bug, not by the occurrence. Every report carries the build identity the Vite plugin stamps (`__PK_KIT_VERSION__`, `__PK_SITE_VERSION__`, `__PK_COMMIT_SHA__`, `__PK_BUILD__`), so a bug read on Tuesday says which build made it.

Capture never interrupts the reader. Whatever fails inside it — rrweb blocked, the RPC missing, the network gone — the page continues; a site whose schema predates the table fails silently by design.

## The manual door

Silence is the default: errors are captured and reported, nothing is shown. A developer or a willing reader opts into the modal with `?bug=1` on the URL — the note field makes their awareness explicit, and the note travels with the report. `window.reportPlatformKitBug()` is the programmatic door for a site's own error handling.

## The admin Bugs tab

The analytics dashboard's **Bugs** section reads `admin_bug_reports(days, limit)` — the same `may_see_figures()` gate as every other admin read — ranked by hits and last seen. The list says which reports have a replay and never carries one, so it stays small however many there are; `admin_bug_replay(id)` hands over the one an admin asks for. Each row opens a detail pane: the stack, the route, the build identity, the **playback trail** (the reader's clicks and the HTTP failures rrweb's ledger saw), and the **visual replay** — fetched when **Load replay** is clicked and played by the rrweb player in a sandboxed iframe. Status is set per bug: `open`, `muted`, `resolved`, through `admin_bug_report_set_status(id, status)` with the same gate.

## The table and who may write

`bug_reports` is state — what people reported, not what a file declares — classified in `build/declarations.mts`. The insert RPC `record_bug_report` is granted to `anon` and `authenticated` (a bug report must be writable by a guest: the reader who saw it), and it writes fixed columns plus a JSONB payload; no table grant, no select, no update for guests. The two admin RPCs take the default grant back by name and are granted to `authenticated` and `service_role` only.
