---
title: Heatmaps
description: "Where people click and how far down they read on each page, drawn on a saved copy of the page as it was: page versions, the page copies a deploy and the dev server keep, how a click finds its element and the spot inside it, the scroll map, and the admin's Heatmaps tab by device and variant."
order: 56.86
sources:
  [
    packages/kit/build/heatmap-snapshots.mts,
    packages/kit/build/heatmap-built.e2e.mts,
    packages/kit/src/lib/heatmap-keys.ts,
    packages/kit/build/prerender.mts,
    packages/kit/vite/index.mts,
    packages/kit/theme/src/lib/posthog-capture.ts,
    packages/kit/theme/src/components/AnalyticsAdmin.vue,
    packages/kit/supabase/schemas/30-analytics.sql,
  ]
reviewed: 2026-12-19
---

## What a site gets

The admin's Heatmaps tab shows where people click on each page. It draws the clicks on a copy of the page as it was when they were made, so a click from last month lands on last month's page, not on today's. There are no screenshots and no third party: the clicks are PostHog's autocapture events, sent to the site's own analytics door (see [Analytics SDK](/docs/building-a-site/analytics-sdk)), and the copies are kept in the site's own storage.

Heatmaps are kept on a site that reports events (`analytics.sources` set). They need a built site or the dev server, and work the same whether the site's content is kept in files or in the database: either way the build draws every page and keeps its copy.

## Page versions

Every page has a version: a hash of its rendered content and the A/B variants it shows (`pageVersion` in `build/heatmap-snapshots.mts`). The head, scripts and stylesheet links are left out, so restyling a site keeps every page's version and its clicks stay together; changing a page's words or structure starts a new version.

The prerender writes the map of address to version beside the pages, as `page-versions.json`. The browser reads it (`lib/posthog-capture.ts`), and posthog-js labels every event with `page_version` and, where the page shows a variant, `page_variant`.

## Page copies

The prerender also writes, beside `dist/`, a copy of each page with its scripts removed, and the content-hashed styling files it uses. The deploy's backend step uploads them to the private `heatmaps` bucket, insert-only: a file already there is never replaced, so an unchanged page or stylesheet costs nothing, and an old version keeps its old styling. A build with no prerender uploads nothing.

The bucket is read only by those who may see the figures (the storage policy in `30-analytics.sql`), and written only with the service key.

## On the dev server

The dev server does the same one page at a time (`devHeatmaps`, wired in by the `heatmapsDev` plugin in `vite/index.mts`). Saving a file only marks pages out of date; a page is rendered again, with the dev server's own server renderer, when it is next visited. Its version is answered at `/page-versions.json?path=<page>` as soon as the page is rendered, its copy kept just after, and the browser asks again when the route changes or after a hot update. A click made before the answer has arrived waits for it, and is sent with the version of the page it was made on.

A version not seen before has its copy put in the **local** stack's bucket, with the styles the dev server is serving gathered into one file. A dev server pointed at a remote stack still answers versions and uploads nothing: it writes nowhere but the machine it runs on.

## How a click finds its element

A click is placed by the element it was made on, never by its screen coordinates. Coordinates only hold for one screen width and one layout; the element holds across both. `admin_heatmaps` returns, for each page, version, variant and kind of device, every clicked element chain with its count.

The admin finds each chain's element in the copy by its **place**: its path from the app's root (`#app`), each step a tag and its position among its same-tag siblings, as the chain records it (`placeOfChain` and `elementAt` in `lib/heatmap-keys.ts`). Within one page version the markup is fixed, so a place names one element, and two identical links keep their own clicks. The element's **key** — its tag, its text and the region of the page it sits in, or its accessible name (`aria-label` or `title`) when it has no text — confirms the place; where the copy holds no element at the place, or the key does not confirm it, the key alone finds it.

**Where inside the element.** When a click is captured, `lib/posthog-capture.ts` records where inside its element it landed, as shares of the element's width and height (`spot_x`, `spot_y`: 0 at the left or top, 1 at the right or bottom). The heat is drawn at that share of the element as laid out in the copy, so a click near the right end of a button stays near its right end at any width. A click from the keyboard has no point, and is drawn at the element's middle.

An element with no size at the width being viewed — a header link inside a closed mobile menu — gets no heat; its clicks are counted under "clicks not shown".

## The scroll map

Each page view records how far down it got: the deepest block of the page that came into view (a heading, paragraph, list item, image, section and the like), named by its place, and how much of that block was seen. It is sent once per page view, as a `page_scroll` event, when the reader moves to another page or leaves. A place, not a pixel depth: the same view is drawn at the right depth on the page as laid out at any width.

The map shades the copy from hot, where every view got this far, to cool, where few did, with a line labelled with the share still reading wherever that share falls past three quarters, a half or a quarter. Views whose block the copy does not hold, or does not show at the width viewed, are counted as not shown.

## The Heatmaps tab

The tab opens on the home page when it has clicks or views, else on the busiest page. Pick a page, a version, **Clicks** or **Scroll**, and a device: **Desktop**, **Tablet** or **Phone**, each with its count. The copy is laid out at that device's width (scaled down to fit the card, never enlarged) and only that device's clicks or views are drawn. When the version holds more than one A/B variant, every variant it holds is offered, each with its count, and the copy is drawn as the one chosen.

The clicks are drawn by [heatmap.js](https://github.com/pa7/heatmap.js) as a colour density layer inside the copy's frame, weighted by count, with each element's count beside it; the most-clicked elements are listed under the copy. The layer is drawn again whenever the copy is laid out again. The frame runs no script, and a canvas in a page without scripts shows nothing, so heatmap.js's drawing is shown as an image.

The copy is view-only: nothing in it takes a pointer or the keyboard, so no link is followed and no button reacts, but it still scrolls. It is shown as a guest is served it, so the parts of the header that wait for a session are shown.

Clicks that carry no version — made before versions were recorded, or on a page that had none — are counted with their page. When such a page has other versions, the tab says this version has no saved copy and offers the others.
