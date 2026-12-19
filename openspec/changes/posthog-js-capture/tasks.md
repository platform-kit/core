# Tasks

## 1. Front end: posthog-js as the capture

- [ ] 1.1 Move `posthog-js` from devDependencies to dependencies in `packages/kit/package.json`; verify `npm install` and that the theme build resolves it.
- [ ] 1.2 Init posthog-js in the theme (`main.ts`/`app.ts`): dynamic import after first paint, `api_host` = the site's origin, the site's own browser source key from the analytics config, `autocapture: true`, `capture_pageview: true`; verify in the live browser that `window.posthog` is posthog-js (not the drop-in) and that `$pageview` and `$autocapture` events arrive at `/api/events`.
- [ ] 1.3 Rewrite `theme/src/lib/bug-report.ts` over posthog-js: unhandled errors and manual reports call `captureException` AND the existing `record_bug_report` send chain; the replay attached to the RPC payload comes from posthog-js's session-recording buffer (`payload.replay.events`, same shape the admin player consumes); verify a triggered error writes a `bug_reports` row with replay events and an `$exception` event in the events table.
- [ ] 1.4 Remove the parallel rrweb capture (the kit's own `record({emit})` buffer) once 1.3 is verified live; verify the Bugs tab still loads and replays a report captured through posthog-js.

## 2. Heatmaps

Heatmaps are specified and verified in the heatmap-build-mode-scope change (page versions, page copies, elements matched in the copy); 2.1–2.3 below are carried there.

- [ ] 2.1 Add `admin_heatmaps(days, path_prefix)` to `30-analytics.sql`: aggregates `$autocapture` events per page path — distinct clicked elements with normalised coordinates (0–1 viewport grid, bucketed by viewport width) and counts; `may_see_figures()` gate, grants to `authenticated`/`service_role` with the two-line REVOKE; verify with `declarations.test.mts` and by applying to the local stack.
- [ ] 2.2 Add the Heatmaps section to `AnalyticsAdmin.vue` (+ `analytics.css`, strings in `content/ui/analytics.md`): a page selector, a canvas wireframe of the recorded viewport with click density as radial gradients, and the top-clicked elements with their selectors; verify live with real autocapture data at desktop and mobile widths.
- [ ] 2.3 Verify the heatmap renders from a real browsing session: click around a page as a guest, confirm the events land and the Heatmaps section draws the clicks where they were made.

## 3. Edge functions: request events

- [ ] 3.1 Record a `$function_request` event (function, method, status, duration) per request in `_shared/serve.ts`'s wrapper, fire-and-forget through the `ingest` door; verify a local function call produces the event and a failed post never fails the request.
- [ ] 3.2 Extend `serve-everywhere.test.mts` to assert the event wiring beside the existing shared-import rule; verify the test passes and refuses a function that bypasses `serve()`.
- [x] 3.3 Never report the analytics function's own requests: it runs in the same wrapper, so each event it received posted another, without end. `serve-reports.test.mts` fails without the rule.
- [x] 3.4 The event carries the status that was answered, not 200 for every answer returned. Verified by `serve-reports.test.mts`.

## 4. Verification and docs

- [ ] 4.1 Run the narrowest kit checks over the touched surfaces: `declarations.test.mts`, `strings-floor.test.mts`, `serve-everywhere.test.mts`, `docs-check.mjs`; all pass.
- [ ] 4.2 End-to-end in the live browser: browse as a guest (pageviews, autocapture clicks), trigger an error (report + replay + `$exception`), call an edge function (request event), then confirm all three surfaces in the admin: Events, Bugs (with replay), Heatmaps.
- [ ] 4.3 Docs: update `analytics-sdk.md` (the theme uses posthog-js itself), `bug-reporting.md` (the capture is posthog-js's), a new heatmaps page naming its sources; `docs-check.mjs` passes.