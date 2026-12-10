## Why

A page's own content comes from the build and is drawn at once. A page that also shows a signed-in reader's own data (their courses, orders, bookings, a member panel) waited for the backend to answer before the app swapped to it. On a slow connection a click changed the address and left the old page on screen for seconds, with nothing to show the click had registered.

## What Changes

- A page waits at most 300 ms for a reader's own data. After that it is shown, and the reader's parts fill in where their space is already held, without moving the layout.
- Data the reader saw earlier in the visit is drawn at once and refreshed behind the page.
- A thin bar shows along the top whenever a page change takes longer than 150 ms, including the wait for a reader's data.
- Prefetching a page also starts the reader's own queries that page declares.
- The backend client is loaded while the browser is idle, so the first click that needs it does not wait for its download.
- Every kit screen that waited on a reader's data holds its space with a placeholder until the data arrives; none shows an empty message before the answer is in.

## Impact

`packages/kit/src/lib/page-data.ts`, `theme/src/App.vue`, `theme/src/main.ts`, `theme/src/lib/page-code.ts`, the kit screens that call `pageQuery` or `firstLoad`, and the courses and funnels modules' screens that do. Documentation: the page-delivery page of the documentation site.
