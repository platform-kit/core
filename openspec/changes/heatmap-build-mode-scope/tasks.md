# Tasks

- [x] Add the cloud-mode notice string to the analytics copy file (`packages/kit/theme/src/content/ui/analytics.md`).
- [x] Show the notice on cloud-mode sites and skip heatmap queries there (`packages/kit/theme/src/components/AnalyticsAdmin.vue`).
- [x] Heatmaps on the dev server: page versions answered per page, copies in the local stack (`packages/kit/build/heatmap-snapshots.mts`, `packages/kit/vite/index.mts`, `packages/kit/theme/src/lib/posthog-capture.ts`); `heatmap.test.mts` passes.
- [x] The Heatmaps tab: unversioned clicks counted, the heatmap.js colour layer on the copy, the copy view-only and shown as a guest sees it, icon buttons matched by accessible name (`AnalyticsAdmin.vue`, `src/lib/heatmap-keys.ts`); verified at 1440 light and 390 dark in the dev server.
- [x] Device toggle (Desktop / Tablet / Phone, each with its count; the copy laid out at that width and scaled to fit), the home page first, and the A/B toggle listing every variant the copy holds with its count (`AnalyticsAdmin.vue`, `analytics.css`, `analytics.md`, `admin_heatmaps` in `30-analytics.sql`); verified at desktop and phone on the dev server.
- [x] Click accuracy: placed by the element's place in the page and confirmed by its key; the spot inside the element recorded (`spot_x`, `spot_y`) and drawn; clicks on elements hidden at the width counted as not shown (`lib/heatmap-keys.ts`, `lib/posthog-capture.ts`, `AnalyticsAdmin.vue`); `heatmap.test.mts` passes.
- [x] Scroll map: `page_scroll` once per page view (deepest block by place, part seen), and the Clicks / Scroll toggle shading the copy by the share of views reaching each depth; verified on the dev server.
- [ ] See the A/B toggle with a page under a running test (no page runs one in the dev data).
- [ ] Verify on a build-mode site and on a cloud-mode site, in the browser.
- [ ] Archive this change once verified.
