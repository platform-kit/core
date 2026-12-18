# Proposal

## Why

Heatmaps are built on page versions. Build-mode sites produce a version per release, so a click can be tied to the page as it looked then. Cloud-mode sites have no build, and the way to produce their page copies is not yet designed. Shipping heatmaps for cloud sites now would show empty or misleading views.

## What Changes

- The admin's Heatmaps tab works for build-mode sites, as specified.
- On a cloud-mode site, the Heatmaps tab shows one plain line: "Heatmaps are not available for this site yet." The tab does not query heatmap data.
- Cloud-mode heatmaps are recorded as unfinished, unscoped future work.

## Open Questions (cloud mode, not in scope)

- How the page HTML is produced without a browser. Supabase Edge Functions cannot run one.
- How a cloud page's version identity is formed: a hash of its markdown plus the theme build is the current candidate.

## Non-goals

Cloud-mode heatmaps; changes to click capture; changes to the stored data.
