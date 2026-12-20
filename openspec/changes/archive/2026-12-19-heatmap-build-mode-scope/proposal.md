# Proposal

## Why

Heatmaps are built on page versions: a click is tied to the page as it looked when it was made. A site has to keep a copy of each version for that, and an owner has to be able to see the clicks on it, by device and by A/B variant, and how far down visits got.

This began as a limit: heatmaps for sites whose content is files only, on the understanding that a site whose content is rows has no build. It has one. Its build draws every page and names its version like any other, so the limit is gone.

## What Changes

- Every click and page view carries the version of the page, the variant shown and the kind of device.
- Each version of each page is kept as a copy, uploaded once by the deploy or the dev server.
- The admin's Heatmaps tab draws clicks and scroll depth on the copy, by device and variant, on every site that reports events, wherever its content is kept.

## Non-goals

Recording sessions; screenshots; a third-party analytics service.
