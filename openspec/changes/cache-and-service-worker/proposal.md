# Caching on every host: `_headers` like `_redirects`, and a service worker that busts by content

## Why

Every file a site serves goes out as `cache-control: public, max-age=0` on a host that sets no headers of its own. A browser therefore asks the server again for every script, stylesheet and font on every full page load — about sixty requests before the app can start — even though the build names each of those files by its content and they never change under that name. On a static host behind a CDN, the CDN's copy expires too, so each request travels to the origin.

For a visitor the page waits on those round trips; for a signed-in visitor, whose page is shown once the app has drawn it, they are most of the delay left.

Frameworks fix this in two layers. The framework writes the host's cache rules (Nuxt's server layer marks its hashed files immutable and writes each host's configuration), and a service worker built with Workbox (`@vite-pwa/nuxt`, `vite-plugin-pwa`) keeps the app's own files in the browser, invalidated file by file from a manifest the build writes. The first layer depends on the host reading the rules; the second does not.

## What changes

- **`_headers`, like `_redirects`.** The kit ships a default `deploy/_headers` in Netlify's format, and a site may add its own beside its config; the two merge by path and header name, the site's winning.
  - The build writes `dist/_headers` (what Netlify and `platformkit serve` read), renders the headers into the nginx configuration, sets them through Render's headers API where `RENDER_API_KEY` is set, and lists them in the build log for a host set by hand.
  - The defaults: the build's hashed files and fonts kept a year and immutable; pages, the shell, the rule files and `build.json` asked again every time; the fixed-name scripts other sites embed kept five minutes and served stale while refreshed for a day; the service worker never cached.
- **A service worker the build generates with Workbox.**
  - It precaches the app's core: the entry, every chunk the entry preloads, their styles and the fonts. Each entry carries a revision — a hashed file's name, any other file's content hash — so a deploy downloads only what changed, and what is no longer listed is deleted.
  - Other files of the build are cached when first used (a page's own code), never ahead; files over 2 MB are never cached.
  - Pages are fetched from the network first, with a three-second wait before a cached copy answers, so a deploy is always seen and an offline visitor still gets the last copy.
  - Images are answered from the cache while a fresh copy is fetched, up to a hundred for a week.
  - The backend (`/v1`), the API shapes, other origins and every request that is not a GET are never cached.
  - A new worker waits. The app activates it at the next navigation inside the site by loading that address in full, so a tab open across a deploy keeps the files it started with until then.
- **`serviceWorker: false`** in `platformkit.config.js` ships a worker that removes itself and every cache it made — the documented way to retire one — and the app registers none.

## Non-goals

- The first visit. Nothing is cached before it; it is as fast as before.
- Offline use of the app's features. Only the last copy of a page is kept; actions need the network.
- Push notifications or installation as an app.

## Impact

- New: `deploy/_headers`, `build/headers.mts`, `build/service-worker.mts`, `build/steps/service-worker.mts`, `src/lib/sw-register.ts`, tests `build/headers.test.mts` and `build/service-worker.test.mts`.
- Changed: `build/nginx.mts` (headers from the list), `build/steps/served-rules.mts` (writes `dist/_headers`), `build/host-config.mts` (Render's headers, the build log), `build/site.mts` (`serviceWorker`), `theme/src/app.ts` (registration), `package.json` (`workbox-build`, `workbox-window`, the published `deploy/_headers`).
- Docs: the build-and-deploy guide, the config keys.
