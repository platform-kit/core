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

### Requirement: Every public page is readable without a script

Every page the build writes, the app's own pages included, SHALL hold the whole page an anonymous visitor gets, body and head, so a crawler reads its content with no script. A page that belongs to a person SHALL be written as the sign-in prompt a stranger is shown. A browser holding a session SHALL keep the baked page hidden until the app knows who is signed in and has drawn their own page, and SHALL show it after three seconds regardless.

#### Scenario: A crawler reads the course catalogue
- **WHEN** `/courses` is fetched with scripts off from a site's production build
- **THEN** the course's title, description and modules are in the HTML
- **Verified by:** a whole DharmaLab build on its test stack (`site-build-pages.e2e.mjs`), its pages read in a browser with JavaScript disabled

#### Scenario: A member opens a baked page
- **WHEN** a browser holding a session loads a baked page
- **THEN** the guest's page is not shown; the member's own appears once the app has drawn it, and the baked page after three seconds if the app never lifts the guard
- **Verified by:** `build/prerender-member-guard.test.mts`
