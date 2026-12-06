## Why

Pages faded in block by block, but only blocks in certain positions took part. Anything built another way — a hub's lanes, a nested section, the footer — showed fully drawn while the blocks above it were still invisible, so the bottom of a page appeared first. Content that loads after the page (the content hub's recommendations, the community home's cards) then pushed the layout around as it arrived.

## What Changes

- A page and its footer fade in together as one thing; the per-block stagger is gone.
- A prerendered page the app takes over is not faded in a second time.
- The content hub holds a placeholder shelf of the same size while it decides what to recommend, then fades the shelf in.
- The community home shows its cards and posts together once they have all answered, or after 1.5 seconds.

## Impact

`packages/kit/theme/src/atlas.css`, `layouts/SiteLayout.vue`, `app.ts`, `App.vue`, `components/content/ContentHub.vue`, `components/spaces/home/CommunityHome.vue`.
