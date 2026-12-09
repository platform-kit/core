# Serve a site with nginx

## Why

A site is deployed as static files. That works only where the host serves a folder's page at its clean address (`/pricing` → `pricing/index.html`) and sends every other page address to the app. Some static hosts do neither: they serve `pricing/index.html` only at `/pricing/`, and their rewrites cannot fall back from "the file the build wrote" to "the app". The kit works around this with rules that depend on what the build wrote, and an address the build did not write (a tab inside a page, a person's own page) answers with an empty page.

The standard answer for a prerendered site with an app fallback is a server that does it natively: the file, else the folder's page, else the app. nginx does exactly that.

## What changes

- **`npx platformkit deploy`** still deploys to a static host, with one change: like the nginx option, it builds the site before it changes the backend, so a failed build changes nothing and the backend changes as late as possible.
- **`npx platformkit deploy --nginx`** builds the site, writes an nginx configuration for it and checks the result with real requests before the backend is changed. **`npx platformkit serve`** runs nginx over the result. A platform runs the first as its build command and the second as its start command. A developer runs `npx platformkit build` then `npx platformkit serve` to see a build exactly as production will serve it: `serve` uses nginx when it is installed, and on a machine without it (a Mac) the official nginx image in Docker.
- **nginx is installed when missing:** a pinned official version is placed in the project, checked against a recorded checksum. No root and no system change.
- **`--docker`** (with `--nginx`) writes a two-stage Dockerfile when the repository has none, for a platform that builds images. The first stage runs the deploy with the platform's environment; the shipped image is nginx with the built files and nothing else.
- **One rule file in Netlify's `_redirects` format** is written into every build. It is the kit's rules, merged with the site's own `_redirects` when the site has one; the site's rule wins where both name the same address. nginx's configuration is generated from it.
- **Dev follows the same rules:** `npx platformkit dev` applies the same merged rule list, so an address goes to the same place in dev as in production. Only prebuilt pages need a build and `serve` to see; dev builds none.
- **Two deploys never change the backend at once:** the backend step holds a lock in the database.
- **An address that is no page shows a not-found page** at that address, which search engines are told not to index. Today such an address is redrawn as the home page. A site can replace the page with its own.

## Non-goals

- Changing the static option's host rules.
- Naming or calling any hosting vendor.
- Keeping releases, scaling or rolling back: the platform does that.
- A CDN, or rendering pages on request.
- Pausing the functions while the backend changes, and offering old pages a reload: that is `maintenance-mode`, which every deploy uses.

## Impact

- `build/deploy.mts` (the flags, the order, the lock), `build/content-export.mts` (a read-only mode), a new `build/nginx.mts` (the output `_redirects`, the configuration, the install and the check), a new `serve` command in the CLI, the kit's Vite plugin (the rules in dev), the Dockerfile template, the router and the page table (an unknown address stays as typed) and a new `NotFoundPage.vue`.
- The workspace's own nginx setup (`deploy/nginx`, its front door and its hand-written templates) is untouched by this change; moving its built-files mode onto the generated configuration is a later tidy-up.
- The static option's host rules (`build/host-config.mts`) and their tests are unchanged; its deploy order changes as above.
- A site that moves to this option changes its platform service to run the build and start commands, or to build its Dockerfile. That is the site's own work.
