# Tasks

## 1. Front end: posthog-js as the capture

- [x] 1.1 Move `posthog-js` from devDependencies to dependencies in `packages/kit/package.json`; verify `npm install` and that the theme build resolves it. *(Settled 2026-12-19: a dependency of `packages/kit`.)*
- [x] 1.2 Init posthog-js in the theme (`main.ts`/`app.ts`): dynamic import after first paint, `api_host` = the site's origin, the site's own browser source key from the analytics config, `autocapture: true`, `capture_pageview: true`; verify in the live browser that `window.posthog` is posthog-js (not the drop-in) and that `$pageview` and `$autocapture` events arrive at `/api/events`. *(Settled 2026-12-19: `posthog-capture.ts` (it replaced `bug-report.ts`); the address is the analytics function, not the site's origin. Page views and clicks are in the local stack's events.)*
- [x] 1.3 Rewrite `theme/src/lib/bug-report.ts` over posthog-js: unhandled errors and manual reports call `captureException` AND the existing `record_bug_report` send chain; the replay attached to the RPC payload comes from posthog-js's session-recording buffer (`payload.replay.events`, same shape the admin player consumes); verify a triggered error writes a `bug_reports` row with replay events and an `$exception` event in the events table. *(Settled 2026-12-19: errors write both records. The replay was never attached, because posthog-js keeps no recent events to ask for; see 1.5.)*
- [x] 1.4 Remove the parallel rrweb capture (the kit's own `record({emit})` buffer) once 1.3 is verified live; verify the Bugs tab still loads and replays a report captured through posthog-js. *(Settled 2026-12-19: done, and it took every replay with it; see 1.5.)*
- [x] 1.5 The replay is the kit's own again (`bug-replay.ts`): bounded, playable from its start, masked, sent once for each error; an error is counted once though both entry files start the capture; no analytics source means no posthog-js. Verified by `bug-capture.test.mts`, which fails on the code before it, and by playing recordings made in a browser.

## 2. Heatmaps

Heatmaps are specified and verified in the heatmap-build-mode-scope change (page versions, page copies, elements matched in the copy); 2.1–2.3 below are carried there.

- [x] 2.1 Add `admin_heatmaps(days, path_prefix)` to `30-analytics.sql`: aggregates `$autocapture` events per page path — distinct clicked elements with normalised coordinates (0–1 viewport grid, bucketed by viewport width) and counts; `may_see_figures()` gate, grants to `authenticated`/`service_role` with the two-line REVOKE; verify with `declarations.test.mts` and by applying to the local stack. *(Settled 2026-12-19: built as `heatmap-build-mode-scope` specifies it.)*
- [x] 2.2 Add the Heatmaps section to `AnalyticsAdmin.vue` (+ `analytics.css`, strings in `content/ui/analytics.md`): a page selector, a canvas wireframe of the recorded viewport with click density as radial gradients, and the top-clicked elements with their selectors; verify live with real autocapture data at desktop and mobile widths. *(Settled 2026-12-19: built as `heatmap-build-mode-scope` specifies it: on a copy of the page, not a wireframe.)*
- [x] 2.3 Verify the heatmap renders from a real browsing session: click around a page as a guest, confirm the events land and the Heatmaps section draws the clicks where they were made. *(Settled 2026-12-19: verified in `heatmap-build-mode-scope`.)*

## 3. Edge functions: request events

- [x] 3.1 Record a `$function_request` event (function, method, status, duration) per request in `_shared/serve.ts`'s wrapper, fire-and-forget through the `ingest` door; verify a local function call produces the event and a failed post never fails the request. *(Settled 2026-12-19: verified by `serve-reports.test.mts`; the local stack holds the events.)*
- [x] 3.2 Extend `serve-everywhere.test.mts` to assert the event wiring beside the existing shared-import rule; verify the test passes and refuses a function that bypasses `serve()`. *(Settled 2026-12-19: `serve-reports.test.mts` asserts the event; `serve-everywhere.test.mts` already refused a function that bypasses `serve()`.)*
- [x] 3.3 Never report the analytics function's own requests: it runs in the same wrapper, so each event it received posted another, without end. `serve-reports.test.mts` fails without the rule.
- [x] 3.4 The event carries the status that was answered, not 200 for every answer returned. Verified by `serve-reports.test.mts`.

## 4. Verification and docs

- [x] 4.1 Run the narrowest kit checks over the touched surfaces: `declarations.test.mts`, `strings-floor.test.mts`, `serve-everywhere.test.mts`, `docs-check.mjs`; all pass. *(Settled 2026-12-19: `declarations`, `strings-floor`, `serve-everywhere`, `serve-reports`, `heatmap`, `bug-capture` and the docs check pass.)*
- [x] 4.2 End-to-end in the live browser: browse as a guest (pageviews, autocapture clicks), trigger an error (report + replay + `$exception`), call an edge function (request event), then confirm all three surfaces in the admin: Events, Bugs (with replay), Heatmaps. *(Settled 2026-12-19: page views, clicks and request events are in the local stack's events, and the heatmaps are verified in `heatmap-build-mode-scope`. An error thrown on the demo was reported once with its replay, and the replay played in the admin's Bugs tab at 1440px light, with the report handed to the tab rather than stored.)*
- [x] 4.3 Docs: update `analytics-sdk.md` (the theme uses posthog-js itself), `bug-reporting.md` (the capture is posthog-js's), a new heatmaps page naming its sources; `docs-check.mjs` passes. *(Settled 2026-12-19: `analytics-sdk.md`, `bug-reporting.md` and `heatmaps.md` say what each part does.)*