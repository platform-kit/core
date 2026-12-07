# Tasks

- [x] 1.1 Server-safety pass: move every load-time use of `window`, `document` and `localStorage` in the kit into `onMounted` or behind a guard; the theme's server bundle builds.
- [x] 1.2 Add the server entry with `render(url) → { html, head }`, setting the router path from the URL and collecting the head.
- [x] 1.3 Switch `app.ts` to `createSSRApp`, remove the markup-clearing code, and add the inline head script that sets `data-theme` before paint.
- [x] 1.4 Replace the browser path in `build/prerender.mts` with `render()`; keep share pictures as their own browser step; delete the preview server and the snapshot code.
- [x] 1.5 Experiments: sections under a running experiment hydrate as built and switch after mount behind the existing guard.
- [x] 1.6 Hydration test over every demo route; register it in `build/test.mts`.
- [ ] 2.1 Cloud shape: the on-demand renderer service with its cache, loading live rows on the server; nginx serves cache hits and hands misses to it.
- [ ] 2.2 Purge on publish: a webhook on `public.content` calls the renderer's authenticated purge endpoint with the affected addresses.
- [x] 2.3 Files-only hosts: the same webhook calls the host's deploy hook.
- [ ] 2.4 Remove the Chrome prerender sidecar and its crawler branch from the nginx deployment; update `build/share-cloud.test.mts`.
- [x] 3.1 Documentation: dev-build-and-deploy, testing, the deploy pages, and the theme authoring rule for server rendering; docs-check passes.
- [x] 3.2 A whole a managed site build on its test stack (`site-build-pages.e2e.mjs`) and a browser check of the home page, an article and pricing, light and dark, 1440 and 390.

## Verification of 3.2 (2026-12-06)

- `site-build-pages.e2e.mjs` on a managed site's test stack: every one of 40 addresses in the sitemap has a page. The first runs found two faults, both fixed: the functions' `#site` had no default export (eight functions failed to boot), and the pages step ran `prerender.mjs`, whose guard compared it with its own `.mts` URL and so wrote nothing.
- Browser, a production build baked by the pages step: the home page, an article and pricing at 1440 light and 390 dark are each the baked page for their address, taken over by the app (`__vue_app__` on `#app`), in the chosen theme, with no page error; the article and pricing draw their footer, the home page has none by its own `footer: false`.

## 2.3 already in place (2026-12-06)

A files-only host's rebuild on publish exists as the Publishing page's deploy hook (`cloud:hook` in `app_settings`, `_shared/github.ts` `saveHook`/`askRebuild`): an https URL the host supplies, called after every publish by the admin function and on demand from the page; off until a URL is saved. Documented in `running-a-site/settings/cloud-mode.md`. No second mechanism was added; a managed site has it off.
