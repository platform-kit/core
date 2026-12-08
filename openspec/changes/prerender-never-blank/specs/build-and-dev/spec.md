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
- **Verified by:** `platformkit test --e2e --only <site> --run packages/kit/build/site-build-pages.e2e.mjs`

### Requirement: A running page experiment never shows the other variant first

A baked page under a running page experiment SHALL carry every variant, the first in `#app` and each other in a `<template>`, and inline scripts SHALL put the visitor's own variant in place before the first paint, so nothing is hidden while scripts load. The first variant's markup SHALL remain in `#app` for crawlers.

#### Scenario: A visitor dealt the other variant opens the baked page
- **WHEN** the build baked variant B and the visitor is dealt variant A
- **THEN** nothing of B is visible; A is in `#app` at the first paint, with the app's script blocked as well
- **Verified by:** `build/prerender-app.test.mts` (the variant scripts, a new and a returning visitor) and `page-delivery.test.mts`

### Requirement: Every public page is readable without a script

Every page the build writes, the app's own pages included, SHALL hold the whole page an anonymous visitor gets, body and head, so a crawler reads its content with no script. A page that belongs to a person SHALL be written as the sign-in prompt a stranger is shown. A browser holding a session SHALL keep the baked page hidden until the app knows who is signed in and has drawn their own page; it SHALL show it early only when the app cannot start (a script fails to load, an error before the app mounts), and after thirty seconds as the last resort.

#### Scenario: A crawler reads the course catalogue
- **WHEN** `/courses` is fetched with scripts off from a site's production build
- **THEN** the course's title, description and modules are in the HTML
- **Verified by:** a whole a managed site build on its test stack (`site-build-pages.e2e.mjs`), its pages read in a browser with JavaScript disabled

#### Scenario: A member opens a baked page
- **WHEN** a browser holding a session loads a baked page
- **THEN** the guest's page is not shown; the member's own appears once the app has drawn it, and the baked page at once if the app's script fails to load
- **Verified by:** `build/prerender-member-guard.test.mts`
