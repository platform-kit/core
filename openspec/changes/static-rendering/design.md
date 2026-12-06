# Design

## One renderer, three callers

The theme gains a server entry beside `app.ts`: `render(url) → { html, head }`. Vite builds it as an SSR bundle from the same components. It sets the router's current path from `url` (the router already guards `typeof location`, `src/lib/router.ts`), renders `App` with `renderToString` from `vue/server-renderer`, and collects the head the page sets (`seo-head`).

- **Build:** the pages step calls `render()` for every route from `publicRoutes()` and writes the shell with the HTML in `#app` and the head in `<head>` to `dist/<route>/index.html`. Content is a synchronous import of `#content` (`src/lib/content.ts`), so every page's data exists before rendering. No preview server and no browser are involved.
- **Browser:** `app.ts` uses `createSSRApp` and hydrates. The code that clears baked markup belonging to another route goes, since every file holds its own route's markup.
- **On request (cloud shape):** a small Node service in the deployment container answers a public address that has no file. It loads the record's rows from Supabase on the server, as `content-live.ts` does in the browser today, renders, stores the result in the cache and serves it. nginx serves cache hits directly.

## Why this removes the failures rather than patching them

- Server rendering produces each component's starting state. `onMounted` hooks, observers, timers and measured styles never run on the server, so nothing a script does at runtime can reach the file. Nothing has to be stripped.
- The build calls the app's own renderer, so the build tool never needs to know about a theme.
- The HTML and the live app come from one component tree, and Vue checks they agree during hydration. The check becomes a test.
- The same `render()` serves the build and requests, so a page published after the deploy is identical to a built one, for crawlers and people alike.

## Cache and publish

Rendered pages are stored by address. A database webhook on `public.content` calls the renderer's purge endpoint, authenticated with a shared secret, with the addresses the change affects: the record's own page, the library index it appears in, and the sitemap. The next request renders them fresh. The build pre-renders every known route, so the cache starts warm.

A files-only host cannot run the renderer. There, the same webhook calls the host's deploy hook, and the site rebuilds.

## Server safety

About 35 kit modules touch `window`, `document` or `localStorage` when they load. Each moves into `onMounted`, or behind a guard where it's genuine module setup. State kept in the browser (theme, session, consent) renders its default on the server. Dark mode gets a small inline head script that sets `data-theme` before the first paint, so there is no light flash.

## Experiments, signed-in pages, share pictures

- **Experiments:** the HTML carries the control. A section under a running experiment hydrates as built and switches to the visitor's variant after mount, behind the existing guard that hides `#app` until then (`prerender-never-blank`).
- **Signed-in pages** are written as the shell with their own head, as now.
- **Share pictures** are photographs of a rendered card, so drawing them stays a browser step at build time, separate from the pages. Records published later keep using the `share-image` function.

## Hydration test

A test builds the theme with `__VUE_PROD_HYDRATION_MISMATCH_DETAILS__` on, renders every route of the demo site, loads each in a browser, and fails on any hydration mismatch warning or page error.

## Risks

- **A publish lands between render and load:** the browser's live content is newer than the HTML. Vue repairs the mismatched nodes and logs a warning. The purge-on-publish keeps that window short.
- **A module overlooked in the server-safety pass:** it fails the build loudly, naming the module, not silently in production.
