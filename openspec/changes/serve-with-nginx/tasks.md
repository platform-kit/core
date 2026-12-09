# Tasks

## 0. Verified before building

- [x] 0.1 The nginx binary: the unpacked official package runs in common platform runtimes, or the libraries it links are bundled. A finding that changes the design goes to the person first.
- [x] 0.2 Build arguments: several platforms' own documentation confirms they pass environment variables to a Dockerfile build as build arguments.
- [x] 0.3 Chromium: a platform's native build runtime has the prerender's libraries.

## 1. The rule file and the configuration

- [x] 1.1 `build/nginx.mts` (`outputRules`, `outputRedirects`): write `dist/_redirects` (the kit's rules for the enabled modules, merged with the site's own by `siteRules`); the configuration generated from it by `nginxConfig` (the old workspace image keeps `renderNginx`). The rule-file scenarios are in `build/nginx.test.mts`, shown failing first.
- [x] 1.2 `build/nginx.mts`: the configuration (port, rendered locations, cache headers moved from `build/hosts.mts`, files `=404`, pages `$uri $uri/index.html /shell.html`, no redirects), written to `dist/.platformkit/nginx/`.
- [x] 1.3 `build/nginx.mts`: the install when missing (pinned version, recorded checksum, `.platformkit/bin/`).
- [x] 1.4 `build/nginx.mts`: the check (`nginx -t`, then the requests on a free port).
- [x] 1.5 The CLI's `serve` command: nginx on the path, else the pinned nginx on Linux, else the official image in Docker (a developer's preview); prints the local address.
- [x] 1.6 The not-found page: `theme/src/pages/NotFoundPage.vue` (words in the `pages` scope, `noindex`), the page table's last entry in place of the home page, and the router keeps an unknown address as it is. The route census recorded again: every change was the home page becoming the not-found page.
- [x] 1.5a The build's rule file: the `served-rules` step writes `dist/_redirects` (left to the host-config step where HOST_CONFIG names netlify).
- [x] 1.5b Dev: the kit's Vite plugin applies `outputRules` (a proxy, a path, a redirect; a missing file 404; else the app); `build/nginx-dev.test.mts`, shown failing first. The plugin is `vite/served-rules.mts`; without it the test fails 4 of 8 (the proxy, the 404, the redirect), with it 8 of 8.
- [x] 1.6b The not-found page through the served result: a wrong address shows it with `noindex`, in `build/nginx.test.mts` over a real build. Three checks over the demo's dist, nothing leaving the page.
- [x] 1.7 `build/nginx.test.mts` (24 checks: the rule file, the configuration in the official image, the check passing and naming an unreachable backend, the pinned install as a non-root user on amd64 and arm64, and a checksum mismatch installing nothing; the install failed first on `access_log /dev/stdout`, fixed) over the demo's build: every scenario of "A deploy can serve the site with nginx", "nginx is installed when missing", the conflict and prebuilt-page scenarios of "One rule file", "A wrong address is not indexed" and "The kit names no hosting vendor". Shown failing on the current code first.

## 2. The deploy

- [x] 2.1 `build/content-export.mts`: `exportRows(..., { toDatabase: false })` and `{ toFiles: false }`; `build/content-export.test.mts`. (`--files-only`, or `PLATFORMKIT_EXPORT=files`; `--database-only`), on the test stack 3 of 3.
- [x] 2.2 `build/deploy.mts`: `--nginx` runs guards → nginx → site → configuration and check → backend; without the flag, guards → site → backend. `build/modes.test.mts` asserts both, shown failing first. The order is `runDeploy` in `build/deploy-order.mts`; the prepare and functions steps (local files, read by the build) run in the site part. `modes.test.mts` failed on the old deploy (no order), passes now.
- [x] 2.3 The deploy lock: a Postgres advisory lock held on the deploy's connection for the backend step. `takeDeployLock` in `build/deploy-order.mts`.
- [x] 2.4 `build/nginx-deploy.test.mts`: "The backend is changed last" and "One deploy changes the backend at a time". 7 of 7 on the test stack, the real lock included.

## 3. The image

- [x] 3.1 The Dockerfile template (two stages, the kit's marker) and `.dockerignore`, written by `--docker` when none exists or when the existing one carries the marker. `build/nginx-docker.mts`; stage 2 fills `${PORT}` with the official image's template step.
- [x] 3.2 The generated key list: the core keys, each enabled module's keys, the site's declared keys; the deploy's check that each is present. `deployKeys`; the backend step's secrets read the same list.
- [x] 3.3 `build/nginx-docker.test.mts`: every scenario of "An image carries no key". 6 of 6: the generated file built for real with a stand-in `npx` in stage 1.

## 4. The sites and the docs

- [ ] 4.1 The demo site deploys with `--nginx` and with `--nginx --docker` on the test stack, and its pages are read through the served result. Not possible in the workspace: a deploy refuses a site with no pinned PlatformKit install (`deploy-pins`), by design; run from a site's own repository. Each part is proven: the build and served check (`platformkit serve` over the demo's build), the order and lock on the test stack, the image.
- [x] 4.2 Docs: the three options, the order, the rule file and its merge, the keys, what each option needs from a platform, and the CLI reference for `serve`; `docs-check` passes.
- [ ] 4.3 For the person: one deploy to a separate test service of their platform, and the same addresses read on it, before production.
