# Proposal

> Revised 2026-12-19. The replay on a bug report is the kit's own recording, not posthog-js's, which cannot hand back its recent events (see the design). Where the text below gives session recording to posthog-js, the specification stands instead.

## Why

The kit ships its own bug-reporting capture (rrweb buffer, error hooks, a send chain) beside its PostHog-compatible analytics — but posthog-js, already a devDependency, ships session recording, autocapture (the click/mouse data heatmaps are made of), and `$exception` capture, and the kit's `/api/events` door already speaks PostHog's wire format. Two parallel implementations of the same three things is maintenance with no payoff: the drop-in (`sdk/posthog.ts`) stubs `startSessionRecording`, `sessionRecordingStarted` and exception autocapture as no-ops, so a site that loads real posthog-js against our backend gets recording and heatmaps data for free, and the kit's own capture duplicates what it then does anyway. Meanwhile the edge functions already report their unhandled errors through `_shared/lib.ts`'s error reporter into `bug_reports` — that half is done and stays.

## What Changes

- The theme's front end loads **real posthog-js** (the existing devDependency, moved to dependencies) pointed at the site's own `/api/events` door (`api_host` = the site, `capture_pageview` as configured), so session recording, autocapture and exception capture come from posthog-js itself rather than the kit's parallel implementation.
- The drop-in (`sdk/posthog.ts`) stays for other sites' scripts and PostHog-SDK compatibility; its recording/exception stubs remain (a drop-in script stays small), but the **theme** no longer uses the parallel rrweb capture for its own pages.
- `theme/src/lib/bug-report.ts` becomes a thin layer over posthog-js: unhandled errors and manual reports go to posthog-js's `captureException` (which posts `$exception` through the same door), and the bug-report RPC/edge send chain remains as the durable store the admin's Bugs tab reads — the `$exception` event and the `bug_reports` row are written from the same capture, not two systems.
- Session replay: posthog-js's `sessionRecording` (its own rrweb) records; the Bugs tab's replay player consumes the same rrweb event shape, so the admin replay keeps working — the recording is buffered by posthog-js and attached to the bug report at send time.
- **Heatmaps**: posthog-js autocapture (`capture_pageview` + autocapture on) sends `$autocapture` events with element selectors and viewport coordinates — the data heatmaps are made of. A new admin surface (the Bugs tab's neighbour, or a Heatmaps section) reads the aggregated autocapture events and renders click/mouse heat per page — a canvas overlay over a screenshot-less page outline, drawn from the recorded selectors and positions.
- **Edge functions**: every function already imports `_shared/lib.ts` (enforced by `serve-everywhere.test.mts`); its error reporter already writes `bug_reports` rows with source `edge`. Add the same for **events**: each request records a `$function_request` event (function name, method, status, duration) through the same analytics door, so edge activity appears in the dashboard beside browser events. The test that forces the shared import gains the assertion that the reporter is wired.

## Capabilities

### New capability

- `posthog-capture`: the front end uses posthog-js for session recording, autocapture and exception capture against the site's own analytics door; the admin renders heatmaps from autocapture data and replays from session recordings; edge functions report their requests and errors through the same door.

## Impact

- `packages/kit/package.json` — posthog-js moves from devDependencies to dependencies (the theme ships it to the browser).
- `packages/kit/theme/src/lib/bug-report.ts` — rewritten as the thin layer over posthog-js.
- `packages/kit/theme/src/main.ts`, `app.ts` — start posthog-js (init with the site's door and key) instead of the parallel capture.
- `packages/kit/src/sdk/posthog.ts` — unchanged for other sites; the theme no longer routes through it.
- `packages/kit/supabase/functions/_shared/lib.ts` — request-event recording beside the error reporter.
- `packages/kit/supabase/functions/_shared/serve.ts` — the request event hook (name, method, status, duration) where `serve()` wraps the handler.
- `packages/kit/theme/src/components/AnalyticsAdmin.vue` (+ `analytics.css`, `content/ui/analytics.md`) — the Heatmaps section; the Bugs tab reads posthog-js-shaped recordings.
- `packages/kit/supabase/schemas/30-analytics.sql` — the autocapture aggregation RPC (`admin_heatmaps`) and the request-event write the edge functions use.
- `packages/kit/build/serve-everywhere.test.mts` — asserts the request-event wiring beside the shared-import rule.
- Docs: `sites/docs/content/docs/building-a-site/analytics-sdk.md` (the theme now uses posthog-js itself), a new heatmaps page, `bug-reporting.md` updated to the posthog-js capture.