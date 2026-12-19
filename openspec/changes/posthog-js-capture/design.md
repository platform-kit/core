# Design

## Context

The kit's analytics door (`/api/events`, the `ingest` function) already accepts PostHog's wire format — batches, `$`-events, properties — and the drop-in `sdk/posthog.ts` exists so *other* sites can point PostHog's SDKs at a PlatformKit site. The theme's own pages, though, use the kit's parallel capture: `lib/analytics.ts` posts through the shared core, and `lib/bug-report.ts` runs its own rrweb buffer and error hooks. posthog-js is already in devDependencies for the compatibility tests. See proposal.md - Why.

## Goals / Non-Goals

**Goals:**
- posthog-js for page views, clicks and exception events on the theme's pages, through the site's own door.
- The admin gains heatmaps from autocapture data and keeps the replay on a bug report.
- Edge functions report requests and errors through the same analytics door, enforced by the existing shared-import test.

**Non-Goals:**
- No PostHog Cloud: everything stays first-party; `api_host` is the site itself.
- No feature flags, surveys, or the toolbar — the door does not implement them and the drop-in keeps its stubs.
- No change to other sites' scripts: the drop-in (`sdk/posthog.ts`) is untouched.
- No cross-session heatmap aggregation beyond the events table's window; heatmaps read the same 7/30/90/365-day ranges as the dashboard.

## Decisions

**posthog-js in dependencies, loaded by the theme.** The theme's `main.ts`/`app.ts` dynamically import `posthog-js` and init it with `api_host: <the site's origin>`, `autocapture: true`, `capture_pageview: true`, `persistence: 'localStorage+cookie'` (posthog-js's default), and the site's public source key — the same key the analytics config registers for the site's own browser source. Alternative considered: keeping the kit's own rrweb capture and adding heatmaps by hand — rejected: three parallel implementations of what one dependency provides, and the user's direction is explicit.

**`$exception` and `bug_reports` from one capture.** `bug-report.ts` keeps its public surface (`startBugCapture()`, `reportBug()`, `window.reportPlatformKitBug`) but its internals change: unhandled errors call posthog-js's `captureException` (which posts `$exception` through the door) *and* the existing send chain to `record_bug_report` — the durable row the admin reads, with the replay attached from posthog-js's buffered recording. The RPC row remains the source of truth for the Bugs tab; the `$exception` event puts the error in the same events table the dashboard's Events tab already reads. Alternative considered: reading bugs from `$exception` events alone — rejected: the admin's triage (status, hits, fingerprint) is relational and already built.

**The replay is the kit's own recording (revised 2026-12-19).** The first design asked posthog-js's session recording for its recent events. It cannot work: posthog-js has no method that hands them back, it only uploads, and it records only when the door says so, which ours does not. No report carried a replay from the day the kit's own recorder was removed. `bug-replay.ts` records with rrweb, in memory. It asks rrweb for a fresh whole picture every 500 steps and drops the stretch before the last one whole: trimming step by step, as the recorder before it did, loses the picture a replay is played from. Alternative considered: turning posthog-js's recording on and storing every session — rejected: it would keep every visit to show the few that failed.

**One start.** `main.ts` and `app.ts` both start the capture. Guarding only the click and scroll watchers left every error reported twice.

**Heatmaps from `$autocapture`.** posthog-js's autocapture sends `$autocapture` events with `$event_type` (click, mousemove samples), `$el` (tag, class list, text, attributes), `$viewport` (width, height, scroll), and `$el_x/$el_y`/`$viewport_x/$viewport_y` coordinates. The `ingest` door already stores arbitrary properties. A new RPC `admin_heatmaps(days, path_prefix)` aggregates per page path: the distinct elements clicked with their coordinates, normalised to a 0–1 viewport grid, and the counts. The admin's Heatmaps section draws a canvas: the page's outline (a wireframe from the recorded viewport size) with click density as radial gradients at each point, and a list of the top-clicked elements with their selectors. Alternative considered: screenshot-based heatmaps (PostHog Cloud's approach) — rejected: no headless browser in the kit, and the wireframe-plus-points rendering answers "where do people click" without one.

**Edge request events in `serve.ts`.** `serve()` already wraps every handler with the request context; it gains a `finally` that posts a `$function_request` event (function name, method, status, duration ms) through the same `ingest` door the browser uses — the functions' host address, the service key, a small in-process queue flushed per request (no batching delay on the request path; the event is fire-and-forget with `waitUntil` where the runtime offers it). Errors keep flowing through the existing `setErrorReporter` into `bug_reports` with source `edge`. `serve-everywhere.test.mts` gains the assertion that a function's handler is wrapped by the event-recording `serve` (it already refuses `Deno.serve` called directly, so the wrapper is the one door).

**The key the theme inits with.** The analytics config (`platformkit.config.js analytics.sources`) registers the site's own browser source with its public key; the theme reads the same registration (it already does, for `lib/analytics.ts`) and hands it to posthog-js. No new config surface.

## Risks / Trade-offs

- [posthog-js in the bundle adds weight to every page] → it is dynamically imported after first paint (the capture is not render-blocking), and a site that switches analytics off loads none of it.
- [Autocapture increases event volume] → the door's existing limits apply (600 rows a minute per browser, batch caps), and autocapture's own sampling (mousemove throttling) is posthog-js's, already tuned.
- [Heatmap coordinates drift across viewport sizes] → events are normalised to the 0–1 grid per viewport width bucket; the admin renders per bucket with the widest bucket default.
- [A replay carries the page's styles, so a report can be a megabyte] → one replay for each different error on a page, and none in the analytics event.
- [Edge request events add a write per request] → fire-and-forget with the door's own rate limits; a function that fails to post its event never fails the request.

## Migration Plan

1. Move posthog-js to dependencies; the theme's init lands behind the existing analytics-on switch (a site with analytics off sees no change).
2. `bug-report.ts` rewritten over posthog-js; the RPC/edge send chain unchanged, so the Bugs tab keeps working before, during and after.
3. `admin_heatmaps` RPC + Heatmaps section; the door needs no change (autocapture events are ordinary events).
4. Edge request events in `serve.ts` + the test's new assertion.
5. Rollback: the theme's init is one switch; the parallel capture's removal is the only breaking step and it lands last, after the posthog-js path is verified live.

## Open Questions

- None blocking. (PostHog's heatmap rendering in their cloud uses screenshots; whether the wireframe canvas is enough for a site's taste is a design question answerable after the first live look, without changing the data.)