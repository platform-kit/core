# Proposal

## Why

A host that serves only files at their exact address (Render) needs rewrite rules to reach the site's backend and to serve pages the build couldn't know about, such as a post. Those rules were typed into the host's dashboard by hand or kept in a committed `render.yaml`. A hand-kept list falls behind the kit: when a module is switched off or a new one adds addresses, nobody knows a rule changed. Production broke this way. With only `/* → /*/index.html` in the dashboard, the API, the community and every post answered with an empty page.

## What Changes

- **Each module declares the addresses whose pages are made after the build** (`shellRoutes` in its manifest): spaces `/spaces/*`, the network its posts and people's pages, courses `/certificates/*`, the store `/cart/*`.
- **The kit puts together the fewest rules the site needs:** `/v1/*` for the backend (every share picture a baked page names is now a file, so `/share/*` isn't needed), those addresses to the app's shell, and the host's own fallback last. The site's own analytics move to `/v1/ingest`. Rules that give outside tools another product's API shape (Contentful, cal.com, Typeform, Chatwoot, Shopify, PostHog, atproto) are added only where the site sets `deployment.apis: true`.
- **A deploy on Render sets the rules itself** through Render's API, when `RENDER_API_KEY` is in the service's environment. Render provides the service ID. Nothing is committed and nothing is typed into the dashboard, and each deploy sets the rules again, so they can't fall behind.
- **`platformkit host-config --print`** shows the list for any host, for checking or for a host without an API.
- **`render.yaml` and `platformkit hooks` are removed.** The per-page rewrites are no longer needed, because the build writes a file for every page it can know about.

## Capabilities

### New Capabilities

- `host-rules`: the host's rewrite rules, made from the site's modules and set on the host by the deploy.

## Impact

- Module manifests (`build/modules/manifest.mts`, `kit.mts`, `modules/courses/module.ts`) gain `shellRoutes`.
- `build/host-config.mts`: the rule list, Render's API sync and `--print`. The `render.yaml` writer and `build/hooks.mts` go.
- The `host-config` build step runs when `HOST_CONFIG` names a host or `RENDER_API_KEY` is set.
- Documentation: build and deploy, environment variables, the CLI, `deploy/README.md`.
