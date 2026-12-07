# Spec Delta

## MODIFIED Requirements

### Requirement: The build is content, then code, then pages, then pictures

`npm run build` SHALL run, in cloud mode, the content export first (`content-export.mjs`, the rows out as files — `cloud-content`), then velite (clean; its markdown rendered through the theme's `marked` pipeline, the one renderer the browser uses for a row in cloud mode — `cloud-content`), then the `prepare` steps (the funnels compile, the sales report, the content embedding), then `vite build`, then the `site` steps (the form embed, the models' JSON, the pages — every public route rendered to `dist/<route>/index.html` by the app's own components through `render(url)` (the theme's server entry, loaded through the site's own vite config), with `data-prerendered`, no browser involved — then the share images and the favicon photographed in a browser, and `sitemap.xml` when the site has a public address); `PRERENDER=0` skips the pages, `build:spa` is the plain build. The steps SHALL be the registry's (`build-steps`), the kit's and the site's alike.

#### Scenario: the routes

- **WHEN** `publicRoutes()` is read
- **THEN** it lists the landing pages, the library indexes and every published piece, and the store's pages only while the store is on

Verified by: `build/unpublished.test.mts` — `publicRoutes()` asked in a child process either side of a change to what is published (the module registry caches `#content`, so asking twice in one process would answer from the first compile both times)

#### Scenario: a page is rendered from its components

- **WHEN** a public route is written during the build
- **THEN** its file holds the route's own markup and head as the components render them before mount, and nothing a script changes after mount

Verified by: `build/static-render.test.mts`

## ADDED Requirements

### Requirement: The browser takes over the page it was sent

The app SHALL start with `createSSRApp` and hydrate the HTML in the page instead of discarding it, and server and browser output SHALL agree for every public route. A component SHALL NOT use browser APIs while it is being set up; browser state SHALL be read after mount.

#### Scenario: every route hydrates without a mismatch

- **WHEN** each public route of the demo site is rendered, then loaded in a browser
- **THEN** the app hydrates with no hydration mismatch warning and no page error

Verified by: `build/hydration.test.mts`

### Requirement: Build tooling names no theme

The kit's build tools SHALL NOT reference any theme's classes, attributes or components. What a page looks like in its file SHALL come only from the app's own render.

#### Scenario: a site on a different theme

- **WHEN** a site whose theme shares no class names with the default theme is built
- **THEN** its pages are rendered and written exactly as its components produce them

Verified by: `build/static-render.test.mts`, with a fixture theme
