# Design: serve a site with nginx

## Commands

| | Build | Run |
|---|---|---|
| Static | `npx platformkit deploy` | the host serves the files |
| nginx | `npx platformkit deploy --nginx` | `npx platformkit serve` |
| nginx in an image | the platform builds the Dockerfile that `npx platformkit deploy --nginx --docker` wrote once | the image starts nginx |

The kit keeps no state on a server. Scaling, health checks and rollback belong to the platform: every instance runs the same build output, and rolling back is the platform redeploying an earlier build.

## The order of `--nginx`

1. **Guards**, as today.
2. **nginx.** Use `nginx` on the path. If there is none, download the pinned version into `.platformkit/bin/` and verify it against the recorded checksum; a mismatch stops the deploy. Inside the image, nginx is already installed.
3. **The site.** The prepare steps, the bundle and the site steps (prerender, share pictures, sitemap). A site whose content lives in the database has it read without writing anything back: `exportRows(..., { toDatabase: false })`.
4. **The configuration and its check.** Written to `dist/.platformkit/nginx/`, then:
   - `nginx -t`;
   - nginx started on a free port over the output;
   - `/` and one prebuilt page without a trailing slash → 200, `text/html`, the page's own prerendered markup;
   - an address the build did not write → 200, the app shell;
   - `/assets/none.js` → 404;
   - `/v1/` → reaches the backend (a read-only request).
5. **The backend**, for a site that has one:
   - take the deploy lock: a Postgres advisory lock held on the deploy's own connection, so a second deploy waits, and the lock is released when the deploy ends, fails or dies, with no table and no cleanup;
   - mark the backend step in the maintenance file (`maintenance-mode`), refreshed before each part and cleared at the end;
   - the plan (compare and apply only the differences; data loss refused unless allowed);
   - functions and their secrets;
   - the after steps;
   - the content export's writes (`exportRows(..., { toFiles: false })`).

A failure in steps 1–4 leaves the database, the functions and the content bucket untouched.

Without `--nginx`, the deploy runs the same order without steps 2 and 4: guards, the site, the backend. Today it changes the backend first; the site build reads nothing the backend step produces, so moving the backend last is safe, and it keeps the time between the backend changing and the new site going live as short as the host's publishing.

## The rule file

The build writes `dist/_redirects` in Netlify's format:

- the kit's rules (`deploy/_redirects`), without those of switched-off modules;
- merged with the site's own `_redirects` when its repository has one, by the existing `siteRules`: a site rule with the same address replaces the kit's rule in place; a new site rule goes before the fallback (an `/api/` rule before the `/v1/*` proxy); an address twice in the site's file stops the build;
- the fallback is `/* /shell.html 200`.

A rule applies only where no file answers the address, as on Netlify. nginx's configuration is generated from this list by `nginxConfig` in `build/nginx.mts`: each rule is a location that tries the file first and hands the rest to a named location (a proxy to the backend, a path of the build, or a 301/302). The old workspace image keeps its own renderer (`renderNginx`) untouched. A rule nginx cannot express (a named placeholder such as `/:id`, a `*` that is not a trailing `/*`, another status) stops the build, naming the rule. The shell addresses the static option lists for its host are not needed: the fallback answers them.

## Dev

The kit's Vite plugin applies the same list in `platformkit dev` (`outputRules`, read again when either `_redirects` changes): a request for a file Vite serves goes through as today; a rule's address goes where the rule says (a proxy to the local stack's functions, a path of the build, or a redirect); a missing file with an extension answers 404; every other address gets the app. Dev cannot show prebuilt HTML, because it builds no pages; `platformkit build` then `platformkit serve` shows that.

## The configuration

The same for every site, filled in from the environment when nginx starts:

- `listen ${PORT:-80}`;
- the locations rendered from `_redirects`; a proxy to the backend carries the project's `Host` header, SNI, HTTP/1.1, `X-Forwarded-*`, no buffering and a 120 s read timeout;
- hashed files (`/assets/`, `/_fonts/`): `Cache-Control: public, max-age=31536000, immutable`; everything else `no-cache` (moved from `build/hosts.mts`, not repeated);
- a path with a file extension: `try_files $uri =404`;
- every other path: `try_files $uri $uri/index.html /shell.html`;
- `absolute_redirect off`, `port_in_redirect off`: nothing redirects.

`npx platformkit serve` runs nginx in the foreground with this configuration and the output folder as its root. It finds nginx in this order: `nginx` on the path; on Linux, the pinned nginx (installed into `.platformkit/bin/` when missing); otherwise, where Docker runs, the official nginx image with the output and the configuration mounted. So a developer previews exactly what production serves with `platformkit build` then `platformkit serve`, on any machine. `platformkit dev` keeps serving every address to the app, so the not-found page shows there too.

## The image

`--docker` writes, only when the repository has none:

- **`Dockerfile`, stage 1:** Node 22 with the browser libraries the prerender needs and nginx (for the check). It copies the repository, installs dependencies in their own layer, and runs `npx platformkit deploy --nginx`.
- **`Dockerfile`, stage 2:** the official nginx image, the built output and its configuration, `CMD` running nginx in the foreground. No Node, no source, no environment values.
- **`.dockerignore`:** `.env*`, `node_modules`, `.git`.

A Docker build sees only the variables a Dockerfile declares, so stage 1 declares the deploy's keys as build arguments. The list is generated by the kit from what the deploy reads: the core keys, each enabled module's keys and the keys the site declares for its own steps. A site never writes it. Running `--docker` again refreshes a Dockerfile the kit wrote (it carries a marker); a Dockerfile without the marker is the site's own and is never touched. The deploy checks the keys it needs before it changes anything, and a missing one stops it, by name.

Build arguments stay in stage 1. The shipped image is built from stage 2 alone, so its layers, history and environment hold none of them.

## The not-found page

Today the router turns an address that is no page into `/` and the page table's last entry draws the home page. Instead the router keeps the address, and the last entry is `NotFoundPage.vue`: a title, a line and a link home, words in the `pages` scope, `setHead({ noindex: true })`. A site replaces it by name with `overrides`. The shell stays indexable: it also serves real pages made after the build.

## Verified before building

1. **The nginx binary.** nginx.org publishes Debian packages, not standalone binaries. The bookworm package, unpacked without root into a plain `node:22-bookworm-slim` runtime as the `node` user, answered `/` 200, `/pricing` 200 with no redirect, an unknown address with the shell and a missing `.js` with 404, on amd64 and arm64. It needs OpenSSL 3, which a slim runtime lacks, so the install also unpacks Debian's `libssl3` beside it and runs nginx with that library path. PCRE2 and zlib are part of every Debian-based runtime. The runtime needs glibc 2.34 or later (Debian 12, Ubuntu 22.04 and later); on another system the install stops and names Docker as the way. The pinned files' SHA-256 values are recorded in the kit; a file no longer in the archive's pool is fetched from the archive's snapshot service by the same name and checked the same way. nginx is started with `-p` (its prefix in the project) and `-e stderr`, and the configuration puts every temporary path under the prefix.
2. **Build arguments.** Several platforms pass their environment variables to a Dockerfile build when it declares them with `ARG` (some pass all of them; one documents secret files instead, which also reach the build). At least one does not pass them by itself, and its deploy command takes them as flags; the docs say so. Docker warns that build arguments can reach the final image; they reach only stage 1 here, which the image test checks.
3. **Chromium.** The prerender needs the same libraries in the `--nginx` build as it does in the static option's build today, so the native option asks nothing new of a platform. Stage 1 of the image installs them itself (`playwright install --with-deps chromium`).

## Unchanged

The static option's host rules (`build/host-config.mts`) and their tests. Nothing in the kit names a hosting vendor; the documentation shows which field of a platform takes which command.
