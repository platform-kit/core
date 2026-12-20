# Design

## Context

Measured on a production build of a content-heavy site (before this change): the main app chunk is 3.2 MB (877 KB gzipped) with a second 2.8 MB chunk (851 KB gzipped); the full text of the site's books is inside the main chunk. In cloud mode `main.ts` awaits `loadContent()`, which invokes the `reader-content` function for every published row, before `app.js` is imported. The prerender adds an experiment guard and a member guard that set `#app{visibility:hidden}` until the app lifts them, or after 3 s.

## The pattern

Static site generation, as Nuxt (`nuxt generate` with payload extraction) and Next.js (static props) do it:

1. **Render** each public page to HTML at build time (already done by `static-rendering`).
2. **Extract a payload** per page: the data that page's components read, serialised beside the HTML (`<route>/_payload.json`, inlined in the page for the first load).
3. **Hydrate from the payload**: the content modules become a store filled per page, not collections imported whole. A component asks the store for what it shows; on a page's first load the store is filled from the inlined payload, on navigation from that page's `_payload.json`.
4. **Split code by route**: each page's components are their own chunk (largely in place); no chunk imports a collection.
5. **Regenerate on publish** (server) or **revalidate in the browser** (static host).

The page's data contract is **TanStack Query** (`@tanstack/vue-query`), not a store of our own. A component asks for what it shows with a query. The server render waits for every query a page starts. The build writes what they answered into the page (`dehydrate`, `<script id="pk-data">`), and the browser's client starts from it (`hydrate`), so taking the page over fetches nothing. Stale-while-revalidate is the library's default behaviour.

Two other causes of the delay were found by measuring, and are part of this change:

- **A synchronous WebAssembly load.** The default browser build of the local store's CRDT library fetches its WebAssembly with a synchronous `XMLHttpRequest`. Until that megabyte arrives the browser cannot paint or run a timer, so the A/B guard's three-second fallback never fired either. The web build loads it asynchronously, after the page has loaded.
- **Libraries no page needs before it is on screen**, loaded on every page: the avatar generator, the video player and the MP3 encoder. Each is now fetched when it is first used.

## Decisions

- **Large records leave the bundle first.** A Vite plugin (`vite/entry-split.mts`) serves each split collection as a light index: every record without the fields only its own page reads, marked `__light`. Each record whole is its own chunk. `useFullEntry(collection, key)` (`src/lib/full-entries.ts`) is the TanStack query for one record. Books (text, introduction) and companions (chapter summaries, quizzes) are split. Node reads `.velite` whole, so build scripts and tests are unchanged. The remaining collections, and the theme's interface strings, follow; the build check that fails on content in a chunk comes with the last of them.
- **Lists and indexes are payloads too.** A hub or listing page's payload carries the card fields it shows, not the records' bodies. Search has its own index file, fetched on first search.
- **A signed-in visitor never sees the guest's page.** The member guard stays: `#app` is hidden while the app loads and shown once the member's page is drawn. It no longer lifts on a timer; it lifts when a script fails to load, on an error before the app mounts, or after thirty seconds. To shorten the wait, `auth-early.ts` reads the session and begins the entitlements and profile reads before the app's code is imported, and `auth.ts` takes those answers.
- **Code and words per page.** Each collection is a lazy chunk (`virtual:pk-content/loaders`); interface strings are split per scope by a build plugin that finds each file's literal `us('…')`/`ug('…')` calls and prepends that scope's module (`vite/strings-split.mts`); landing sections, skins and hero stages are async components, preloaded for the route before the take-over; overlays, the palette and the footer mount after the page is up, queueing any request made before.
- **A/B variants are chosen before paint.** The prerender renders every variant of a running experiment's page: the first in `#app`, each other in a `<template>` after it. An inline head script reads the visitor's stored assignment, or deals one by the same weights and under the same key as `decide()`. When it is not the one in `#app`, a script directly after `#app` puts that variant's markup in place while the page is still being parsed. The app takes over the variant it finds. No timer, nothing hidden while scripts load.
- **Member-specific parts render after hydration.** Components that differ for a signed-in visitor render their guest form on the server and switch after the session is read; the session is read from storage synchronously, not waited on from the network. The page is never hidden.
- **Static-host revalidation.** The app starts from the content it was built with, which is what the page's HTML shows. Once the page has loaded and the browser is idle, it asks `reader-content` for the content's version: a digest of the published rows as a guest reads them (`_shared/content-version.ts`). The build writes the version it was made from (`content-export`), and the bundle carries it. Only when the two differ are the rows fetched; they are held and put in place when the visitor moves to another page, before that page is drawn (`applyHeld` in `content-live.ts`). The page on screen is never redrawn: showing one version of a page and then another is the failure this change exists to remove. One small request per visit when nothing has changed. A signed-in administrator always loads the rows, drafts included, for the preview. Per-page payloads in storage, so a changed site fetches one page's data rather than all of it, come later.
- **Server regeneration** reuses `static-rendering`'s renderer and purge: publishing re-renders the affected routes and their payloads.
- **Gated content** stays gated: a payload holds only what a guest may read, exactly as `reader-content` cuts it today; a member's fuller text is fetched per item through the existing gate.

## Verification

A local cloud-mode build against the local stack, measured with Playwright before and after: total bytes and JS bytes per page, time to first paint, time to interactive, for a guest, a signed-in member, and each variant of a running experiment. Each scenario's `Verified by` names its test.

## Risks

- Every component that imports a collection directly must move to the store; a missed one pulls content back into the bundle, which the bundle check catches.
- Hydration mismatches where a member-specific part was rendered differently on the server; the hydration test from `static-rendering` catches them.
