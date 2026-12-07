# Tasks

- [x] 1.1 Write the shell for a page that fails to bake, in both prerender passes, and warn with each address; verify with `build/prerender-app.test.mts`.
- [x] 1.2 Mark a dealt variant on the landing page (`data-experiment`), add the guard to such baked pages, and remove it when the landing page mounts; verify with `build/prerender-app.test.mts` and in a browser (guard lifted when the landing page draws, about 1.4s on the dev server; after 3s with the app's script blocked).
- [x] 1.2a However the prerender ends, give every route a non-empty page or fail the build (`ensureEveryAddress`); verify with `build/prerender-app.test.mts` and a whole a managed site build on its test stack (`site-build-pages.e2e.mjs`).
- [x] 1.2b Bake every page the app keeps whole as a guest gets it, with the member guard; verify with `build/prerender-member-guard.test.mts` and a whole a managed site build read with JavaScript off.
- [x] 1.3 Document both in dev-build-and-deploy and ads-and-experiments; docs-check passes.
- [ ] 1.4 After the next deploy: the live article and the home page checked on production.
