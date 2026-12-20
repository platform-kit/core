# Tasks

- [x] The Heatmaps tab works whether the content is files or rows; the notice that hid it on the second is gone (`AnalyticsAdmin.vue`, `analytics.md`); verified by `heatmap-built.e2e.mts`.
- [x] Heatmaps on the dev server: page versions answered per page, copies in the local stack (`packages/kit/build/heatmap-snapshots.mts`, `packages/kit/vite/index.mts`, `packages/kit/theme/src/lib/posthog-capture.ts`); `heatmap.test.mts` passes.
- [x] The Heatmaps tab: unversioned clicks counted, the heatmap.js colour layer on the copy, the copy view-only and shown as a guest sees it, icon buttons matched by accessible name (`AnalyticsAdmin.vue`, `src/lib/heatmap-keys.ts`); verified at 1440 light and 390 dark in the dev server.
- [x] Device toggle (Desktop / Tablet / Phone, each with its count; the copy laid out at that width and scaled to fit), the home page first, and the A/B toggle listing every variant the copy holds with its count (`AnalyticsAdmin.vue`, `analytics.css`, `analytics.md`, `admin_heatmaps` in `30-analytics.sql`); verified at desktop and phone on the dev server.
- [x] Click accuracy: placed by the element's place in the page and confirmed by its key; the spot inside the element recorded (`spot_x`, `spot_y`) and drawn; clicks on elements hidden at the width counted as not shown (`lib/heatmap-keys.ts`, `lib/posthog-capture.ts`, `AnalyticsAdmin.vue`); `heatmap.test.mts` passes.
- [x] Scroll map: `page_scroll` once per page view (deepest block by place, part seen), and the Clicks / Scroll toggle shading the copy by the share of views reaching each depth; verified on the dev server.
- [x] See the A/B toggle with a page under a running test: the home page under a running test on a built site, both variants dealt, clicked, counted apart and each drawn with its own clicks; verified by `heatmap-built.e2e.mts`.
- [x] Verify in the browser on a site whose content is files and on one whose content is rows; verified by `heatmap-built.e2e.mts` (clicks, scroll and copies on the first; copies, a click and its heat on the second).
- [x] A page redrawn while it is read keeps that view's scroll depth (`watchScroll` in `lib/posthog-capture.ts` measures only blocks still in the page); verified by `bug-capture.test.mts`, which fails on the code before it.
- [ ] Archive this change once verified.
