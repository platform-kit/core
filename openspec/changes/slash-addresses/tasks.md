# Tasks

Archive after `host-rules-from-modules`, whose requirements this one modifies and removes.

## 1. The address

- [x] 1.1 `src/lib/address.ts`: `pageAddress` (the slash form; the root, files and the backend's, share, build and API addresses left as they are) and `pageLinks` (the links of a piece of HTML).
- [x] 1.2 `build/page-address.test.mts`: the rule, the links, the canonical, and the template transform in the browser's compile and the server render's.

## 2. Where it is published

- [x] 2.1 `vite/page-links.mts`, `vite/index.mts`: a template's written and bound `href` and its `v-html` take the slash form as it is compiled; the two functions are imported into a component that calls them.
- [x] 2.2 `src/lib/seo-head.ts`: the canonical and `og:url`. `build/prerender.mts`: the sitemap.
- [x] 2.3 `src/lib/router.ts`: every address written in the slash form; an address reached without it corrected in place, the query and anchor kept. The components that wrote or compared the address themselves (`SpacesPage.vue`, `ArticleIndex.vue`, `CartDrawer.vue`, `theme/src/lib/prefetch.ts`) do the same.
- [x] 2.4 Analytics record a page's path without the slash (`src/lib/analytics.ts`, `src/sdk/core.ts`).

## 3. The host

- [x] 3.1 `build/host-config.mts`: the site's rules, then `/*` → `/shell.html`, the same for every host. `build/nginx.mts` calls it the same way.
- [x] 3.2 `shellRoutes` removed from the manifest and the kit's modules; a manifest naming it is refused as retired. `build/host-config.test.mts`.

## 4. Proof

- [x] 4.1 The demo built: every page link in the baked pages in the slash form, the canonical and the sitemap too, `_redirects` two rules.
- [x] 4.2 A host that serves a file only at its exact address, with the two rules, in a browser: `/pricing/` the baked page, `/pricing` the app drawing it and the address corrected, `/test` and `/test/` the not-found page, an in-app link keeping the slash; no hydration warning.
- [x] 4.3 `platformkit dev` answers both forms with the app.

## 5. The docs

- [x] 5.1 `building-a-site/dev-build-and-deploy.md`: "A page's address ends in a slash"; the host rules and the prerender's account of them. `building-a-site/modules.md`: `shellRoutes` retired.
