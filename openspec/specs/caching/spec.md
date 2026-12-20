# caching Specification

## Purpose
How long a browser and a host keep each of a site's files: one list of response headers for every host, and the service worker that keeps the app's own files and lets go of them at a deploy.

## Requirements

### Requirement: A site's response headers are one list, like its rules

The kit SHALL ship a default header list, `deploy/_headers`, in Netlify's `_headers` format: a path pattern on its own line, then indented `Name: value` lines. A site MAY keep its own `_headers` beside its configuration. The two SHALL merge by path and header name, the site's value replacing the kit's and a site's new path added after the kit's. A line that is neither a path nor an indented header SHALL be refused at build time, naming the file and the line.

The kit's defaults SHALL be:

| path | `Cache-Control` |
|---|---|
| `/assets/*`, `/_fonts/*` | `public, max-age=31536000, immutable` |
| `/sw.js`, `/build.json`, `/_redirects`, `/_headers` | `no-cache` |
| `/form.js`, `/form.css`, `/analytics.js`, `/static/array.js`, `/packs/js/*` | `public, max-age=300, stale-while-revalidate=86400` |
| `/*` | `public, max-age=0, must-revalidate` |

#### Scenario: a site adds and overrides

- **WHEN** a site's `_headers` sets `/images/*` to `Cache-Control: public, max-age=86400` and `/*` to `Cache-Control: no-store`
- **THEN** the merged list has the kit's paths with `/*` saying `no-store`, and `/images/*` after them

Test: `build/headers.test.mts`

Verified by: `packages/kit/build/headers.test.mts`

#### Scenario: a line that is not a header

- **WHEN** a site's `_headers` has an indented line without a colon
- **THEN** the build stops, naming `_headers` and the line

Test: `build/headers.test.mts`

Verified by: `packages/kit/build/headers.test.mts`

### Requirement: The build puts the headers where each host reads them

The build SHALL write the merged list to `dist/_headers`. The nginx configuration SHALL send each path's headers, the most specific pattern deciding: an exact path before a prefix, a longer prefix before a shorter, `/*` last. Where `RENDER_API_KEY` and `RENDER_SERVICE_ID` are set, the build SHALL replace the service's headers through Render's API with the list; a refused call SHALL be reported in the build log without failing the build. Every build SHALL list the headers in its log.

#### Scenario: nginx

- **WHEN** the nginx configuration is made from the defaults
- **THEN** `/assets/x.js` is answered with `public, max-age=31536000, immutable`, `/sw.js` with `no-cache`, and a page with `public, max-age=0, must-revalidate`
- **AND** an error answer, such as a 404 under `/assets/`, carries none of them, so a missing file is never kept

Test: `build/headers.test.mts`

Verified by: `packages/kit/build/headers.test.mts`

#### Scenario: Render

- **WHEN** the build runs with Render's key and service set
- **THEN** it sends Render the list, one entry per path and header, in order

Test: `build/headers.test.mts`

Verified by: `packages/kit/build/headers.test.mts`

### Requirement: A service worker keeps the app's own files

The build SHALL write `dist/sw.js` with Workbox. It SHALL precache the app's core — the scripts and styles the shell loads, every file the entry preloads, and the fonts — each with a revision: none for a hashed file under `/assets/` or `/_fonts/` (its name is its version), its content hash otherwise. On install it SHALL fetch only entries whose URL or revision is new, and on activation delete the entries no longer listed. Other files of the build SHALL be cached on first use, files over 2 MB never. Navigations SHALL be fetched from the network first, falling back to the cached copy after three seconds or offline. Images SHALL be answered from the cache and refreshed behind, at most a hundred for seven days. Requests to `/v1/`, `/api/`, `/xrpc/`, `/.well-known/`, other origins, and every request that is not a GET SHALL never be cached.

#### Scenario: a deploy that changes one file

- **WHEN** two builds differ only in one chunk of the core
- **THEN** their manifests differ in that entry alone, and every other entry keeps its URL and revision

Test: `build/service-worker.test.mts`

Verified by: `packages/kit/build/service-worker.test.mts`

#### Scenario: the backend is never cached

- **WHEN** the worker sees a GET to `/v1/x`, a POST to a page, or a GET to another origin
- **THEN** none of them matches a route that caches

Test: `build/service-worker.test.mts`

Verified by: `packages/kit/build/service-worker.test.mts`

#### Scenario: large files

- **WHEN** a build holds a 28 MB file under `/assets/`
- **THEN** it is not in the manifest

Test: `build/service-worker.test.mts`

Verified by: `packages/kit/build/service-worker.test.mts`

### Requirement: A new worker takes over at a navigation

The app SHALL register `/sw.js` in a production build with `updateViaCache: 'none'`, so the browser checks the worker on every load. A new worker SHALL wait rather than take over a page that is open. When one is waiting, the next navigation inside the site SHALL activate it and load the address in full, so a page never runs files of two builds at once.

#### Scenario: a tab open across a deploy

- **WHEN** a worker for a new build is waiting and the reader follows a link inside the site
- **THEN** the new worker is activated and the address is loaded in full

Test: `build/service-worker.test.mts`

Verified by: `packages/kit/build/service-worker.test.mts`

### Requirement: A site can turn the worker off

`serviceWorker: false` in `platformkit.config.js` SHALL make the build write a `sw.js` that deletes every cache the worker made and unregisters itself, and the app SHALL register none. Any other value than `true`, `false` or absent SHALL be refused when the config is read.

#### Scenario: turned off

- **WHEN** a site sets `serviceWorker: false`
- **THEN** `dist/sw.js` clears the caches and unregisters, and nothing is precached

Test: `build/service-worker.test.mts`

Verified by: `packages/kit/build/service-worker.test.mts`
