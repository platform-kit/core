# Spec Delta

## ADDED Requirements

### Requirement: A known address never answers empty

When the prerender cannot bake a page it was asked for or found by following links, the build SHALL write the app shell at that address where no file exists, and SHALL warn naming each address and its error. With `PRERENDER=strict` the build SHALL fail instead. However the prerender ends, including when it is skipped or has no browser, every route it was given SHALL have a non-empty page, and a route that cannot be given one SHALL fail the build.

#### Scenario: A page times out during the prerender
- **WHEN** a public route fails to draw within the prerender's limits
- **THEN** its `index.html` is the app shell, the app draws the page in the browser, and the build log names the route and the error
- **Verified by:** `build/prerender-app.test.mts`

#### Scenario: A site's whole production build
- **WHEN** a site is built as its deploy builds it, on its test stack
- **THEN** every address in its sitemap has a non-empty page
- **Verified by:** `platformkit test --e2e --only dharmalab-site --run packages/kit/build/site-build-pages.e2e.mjs`

### Requirement: A running page experiment never shows the other variant first

A baked page whose landing page shows a variant dealt by a running page experiment SHALL keep `#app` hidden until the landing page has mounted with the visitor's own variant, and SHALL show it regardless after three seconds. The baked markup SHALL remain in the HTML.

#### Scenario: A visitor dealt the other variant opens the baked page
- **WHEN** the build baked variant B and the visitor is dealt variant A
- **THEN** nothing of B is visible; A appears once the landing page mounts, and with the app's script blocked the baked page appears after three seconds
- **Verified by:** `build/prerender-app.test.mts` and browser inspection with the guard served on the demo home page
