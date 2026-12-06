# Proposal

## Why

A site's public pages are written as HTML by opening each one in headless Chrome and saving the page as the browser shows it. Whatever a script has done by then is saved too. In production the home page's scroll-reveal state was saved into every article, hiding the close and the footer. The same model puts theme code in the build tool, makes the browser throw the saved page away and draw it again, makes the build depend on Chrome (slow, capped, with pages that time out falling back to the bare shell), and runs a second Chrome beside cloud deployments that renders pages for crawlers only. The standard approach for a Vue content site (VitePress, Nuxt, Astro) is to render the components to HTML without a browser and have the browser take over that HTML.

## What Changes

- Every public page is rendered to HTML by the app's own components at build time, with its content already in it. No browser runs during the build, except to draw the share pictures.
- The browser takes over the HTML it was sent (hydration) instead of discarding it and drawing the page again.
- A cloud deployment renders on request any public page that has no file yet, with the same renderer, for every visitor, and keeps the result in a cache. Publishing a record clears the cached pages it affects. The Chrome sidecar and its crawler-only branch are removed.
- A site on a host that serves files only rebuilds when a record is published.
- Kit build tooling names no theme. Theme components follow Vue's one rule for server rendering: no browser APIs while a component is being set up.
- A test renders every route, hydrates it in a browser, and fails on any mismatch, so the server and browser output cannot drift apart.

**Non-goals:** server rendering of signed-in pages (they stay the shell with their own head, as now); deciding a visitor's A/B variant on the server; moving the kit onto Nuxt or any other framework.

## Capabilities

### Modified Capabilities

- `build-and-dev`: the pages step renders components to HTML instead of saving a browser page; the browser hydrates; a hydration test joins the suite.
- `deploy`: the cloud shape replaces the Chrome prerender sidecar with an on-demand renderer behind a cache cleared on publish; a files-only host rebuilds on publish.

## Trace

| Promise | Where it is required |
| --- | --- |
| Every public page is rendered by the app's own components at build time, with no browser | build-and-dev — The build is content, then code, then pages, then pictures |
| The browser hydrates instead of drawing the page again; a test fails on any mismatch | build-and-dev — The browser takes over the page it was sent |
| Kit build tooling names no theme | build-and-dev — Build tooling names no theme |
| A cloud deployment renders unbuilt pages on request for every visitor, cached | deploy — A cloud deployment renders unbuilt pages on request |
| The Chrome sidecar and its crawler-only branch are removed | deploy — A cloud deployment may run a prerender sidecar |
| Publishing clears the cached pages it affects; a files-only host rebuilds | deploy — Publishing clears what it changes |
