# Tasks

## 1. Measure first

- [x] 1.1 A Playwright measurement on a production cloud-mode build served as files, on the end-to-end stack: first paint, page visible, largest paint, time to interactive and JavaScript per page, desktop and throttled mobile. Recorded as the baseline (in the site's repository, which owns the numbers).

## 2. Show the page at once

- [x] 2.1 The prerender writes every variant of a running experiment's page, and inline scripts put the visitor's own in place before paint; the experiment guard is removed.
- [x] 2.2 A signed-in visitor never sees the guest's page: the member guard stays, lifts only when the app has drawn their page or cannot start (thirty-second last resort), and the session, entitlements and profile are read while the app's code downloads (`auth-early.ts`).
- [x] 2.3 Bring `prerender-never-blank`'s delta in line with the member guard (no timer lift) before either change is archived.
- [x] 2.4 The local store's CRDT library loads its WebAssembly asynchronously, after the page has loaded (its default browser build blocks the main thread).
- [x] 2.5 The avatar generator, the video player and the MP3 encoder are fetched when first used, not on every page.

## 3. Each page carries only its own data

- [x] 3.1 TanStack Query is the page's data contract: the server render awaits a page's queries, the page carries what they answered (`pk-data`), and the browser starts from it.
- [x] 3.2 Books and companions reach the app as a light index; each record whole is its own chunk, read through `useFullEntry`.
- [x] 3.3 Interface strings load per scope with their code; each collection loads on first read; landing sections, skins and stages are per-page chunks; overlays, palette and footer load after the page is up.
- [x] 3.6 The Supabase client is a chunk loaded on first use; i18next is replaced by the catalog lookup the site uses.
- [x] 3.7 No collection at startup or in any page's code: content through queries (lib/content-query.ts), the light indexes and the 64 KB rule replaced by the content check.
- [x] 3.4 A build check fails when the chunks every page loads carry a split collection whole or any content file past 64 KB (`startupCheck`).
- [x] 3.5 Search builds its own index file, fetched on first search (already so).

- [x] 3.8 Prefetch: the data file and code of every in-app link in view at idle, and on hover or focus (`theme/src/lib/prefetch.ts`); pages and data files revalidated, hashed files kept a year (`build/hosts.mts`).
- [x] 3.9 Done by `slash-addresses`: every host's list ends with that one rule, and every page is addressed with its slash. An address the build did not write reaches the app on every host. Tried and reverted (2026-12-08): one rule `/*` → `/shell.html`; on Render a folder's index.html is served only at `/x/`, and a rewrite to `/shell.html` answered an empty 200, so every page but the home went blank.
- [x] 3.10 The last screens that filled in after they were shown (FormRun, UsagePanel, CommentsEmbedPage) read what they show before they are shown (`firstLoad`); the form embed has a Suspense of its own.

## 4. Nothing loaded up front

- [x] 4.1 Remove the startup `loadContent()`: the app starts from the built content, and the live rows follow after the page has loaded.

## 5. Published edits without a rebuild

- [x] 5.1 `reader-content` answers the content's version; the build writes the version it was made from, and the bundle carries it.
- [x] 5.2 The browser fetches the rows only when the version differs, holds them, and puts them in place before the next page is drawn; the page on screen never changes.
- [x] 5.3 The version answer carries a digest per collection, and a changed site fetches only the collections that changed, not every row.
- [x] 5.4 Moved to `static-rendering` (2.1 and 2.2), which requires it. Server shape: regeneration through `static-rendering`'s renderer and purge (its tasks 2.1–2.2).

## 6. Verify

- [x] 6.1 The measurement from 1.1 repeated; the Playwright checks (take-over, variants, reader, live edit, request log) pass; `page-delivery.test.mts` registered.
- [x] 6.2 Docs updated (`docs-check`).
