# Tasks

- [ ] 1.1 Server-safety pass: move every load-time use of `window`, `document` and `localStorage` in the kit into `onMounted` or behind a guard; the theme's server bundle builds.
- [ ] 1.2 Add the server entry with `render(url) → { html, head }`, setting the router path from the URL and collecting the head.
- [ ] 1.3 Switch `app.ts` to `createSSRApp`, remove the markup-clearing code, and add the inline head script that sets `data-theme` before paint.
- [ ] 1.4 Replace the browser path in `build/prerender.mts` with `render()`; keep share pictures as their own browser step; delete the preview server and the snapshot code.
- [ ] 1.5 Experiments: sections under a running experiment hydrate as built and switch after mount behind the existing guard.
- [ ] 1.6 Hydration test over every demo route; register it in `build/test.mts`.
- [ ] 2.1 Cloud shape: the on-demand renderer service with its cache, loading live rows on the server; nginx serves cache hits and hands misses to it.
- [ ] 2.2 Purge on publish: a webhook on `public.content` calls the renderer's authenticated purge endpoint with the affected addresses.
- [ ] 2.3 Files-only hosts: the same webhook calls the host's deploy hook.
- [ ] 2.4 Remove the Chrome prerender sidecar and its crawler branch from the nginx deployment; update `build/share-cloud.test.mts`.
- [ ] 3.1 Documentation: dev-build-and-deploy, testing, the deploy pages, and the theme authoring rule for server rendering; docs-check passes.
- [ ] 3.2 A whole DharmaLab build on its test stack (`site-build-pages.e2e.mjs`) and a browser check of the home page, an article and pricing, light and dark, 1440 and 390.
