# Tasks

## 1. Headers

- [x] 1.1 `deploy/_headers`: the kit's defaults; published with the package.
- [x] 1.2 `build/headers.mts`: parse, merge the site's, Netlify's text, nginx's locations, Render's entries.
- [x] 1.3 `build/steps/served-rules.mts`: `dist/_headers` beside `dist/_redirects`.
- [x] 1.4 `build/nginx.mts`: each path's headers from the list.
- [x] 1.5 `build/host-config.mts`: Render's headers through its API where the key is set; the list in the build log.

## 2. The worker

- [x] 2.1 `build/service-worker.mts`: the core from the shell and the entry; Workbox `generateSW` with the revisions, the routes and the limits; the self-removing worker for `serviceWorker: false`.
- [x] 2.2 `build/steps/service-worker.mts`: after the pages, before the rule file.
- [x] 2.3 `src/lib/sw-register.ts` and `theme/src/app.ts`: registration, waiting, activation at a navigation.
- [x] 2.4 `build/site.mts`: `serviceWorker`, checked and published.

## 3. Proof

- [x] 3.1 `build/headers.test.mts` and `build/service-worker.test.mts`: each scenario of `specs/caching/spec.md`.
- [x] 3.2 A demo build served by nginx: the headers on the wire; the worker installs and a second load reads the core from it.

## 4. Docs

- [x] 4.1 The build-and-deploy guide and the config keys.
