# A page's address ends in a slash, and every host has one catch-all to the app

## Why

On a host that serves a file only at its exact address, an address that is no page shows a blank page instead of the not-found page.

The build writes each page as `<address>/index.html`. Every host serves that file at `<address>/`, but some find no file at `<address>` without the slash. So such a host was given a fallback, `/*` → `/*/index.html`, to reach the page at `/pricing`. The same rule sends `/test` to `/test/index.html`, which does not exist, and the host answers with an empty page. The app never loads, so its not-found page never shows. Each module also had to list the addresses it draws after the build (`shellRoutes`) so the host could send them to the app ahead of that fallback.

A host serves a file before any rule. So if every address the site publishes is the address of a real file, one catch-all to the app is enough everywhere.

## What changes

- **Every page address the site publishes ends in a slash:** links, the canonical address, `og:url`, the sitemap, and the address bar.
  - The router corrects an address reached without the slash in place, with no reload.
  - Routes inside the app stay as they are (`/pricing` is the page, `/pricing/` its address).
- **One host rule after the site's own:** `/*` → `/shell.html`, the same on every host.
  - A page the build wrote is served as a file at its slash address: to a person, a search engine and a link preview alike.
  - Every other address reaches the app, which draws it or the not-found page.
- **The links a template draws get the slash form as the template is compiled:** a written `href`, a bound `:href`, and the links inside `v-html`.
  - The browser's build and the server render compile the same way, so a baked page is taken over with no difference.
  - A site's own components get it too.
- **`shellRoutes` is retired.** The catch-all reaches every address without a file, so no module lists its own. A manifest that still names it is told the field is retired.
- **Unchanged:** nginx and dev already serve both forms.

## Non-goals

- A redirect from `/pricing` to `/pricing/`. A host's single rule cannot tell a page from an address that is no page. A generic redirect would also send `/test` to `/test/`, and the app corrects the address bar anyway.
- Absolute links written outside a page (emails, function answers): they still work, because the app draws the page and corrects the address.

## Impact

- `src/lib/address.ts` (new): `pageAddress`, `pageLinks`.
- `src/lib/router.ts`, `src/lib/seo-head.ts`, `build/prerender.mts` (the sitemap).
- `vite/page-links.mts` (new) and `vite/index.mts`: the template transform.
- `build/host-config.mts`, `build/nginx.mts`, `build/modules/manifest.mts`, `build/modules/kit.mts`, `modules/courses/module.ts`.
- Tests: `build/page-address.test.mts` (new), `build/host-config.test.mts`.
- Docs: the host rules, modules, and the address form.
- A site on a host whose rules the build sets gets the new list at its next deploy. A host set by hand needs its rules replaced by the two the build log lists.
- Analytics keep a page's path without the slash, so a page's history stays one row.
