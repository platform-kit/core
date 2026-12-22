---
title: Architecture
description: The three layers — the kit, the theme, a site — the rules that decided every placement, and how the repository is laid out.
order: 40
sources:
  [
    docs/PLATFORMKIT.md,
    packages/kit/package.json,
    packages/kit/src/lib/store.ts,
    packages/kit/src/lib/store-light.ts,
    packages/kit/src/lib/sync.ts,
    packages/kit/src/lib/supabase.ts,
    packages/kit/src/lib/toast.ts,
    package.json,
    packages/kit/build/sites.mts,
    packages/kit/build/runtime-paths.mts,
    packages/kit/build/hyperswitch-test-stack.mts,
    packages/kit/build/hyperswitch-v2-test.compose.yml,
    packages/kit/bin/platformkit.mjs,
    sites/docs/package.json,
    sites/docs/platformkit.config.ts,
  ]
reviewed: 2026-12-17
---

PlatformKit sites use three packages. Before changing code, identify which package owns the behavior:

- **Kit** (`platformkit`): shared libraries, build pipeline, database declarations and functions, CLI, and deployment tools.
- **Theme** (`platformkit/theme`): pages, components, layouts, styles, the form runner's screens, and default interface text.
- **Site** (for example, `sites/demo`): `platformkit.config.js`, content, site-specific code and styles, database declarations, and tests.

Change a site's behavior through its config, content, or registered code. If a feature requires changing shared kit or theme behavior, make that change in the corresponding package rather than copying or patching the package inside a site.

## Repository layout

The workspace root contains tooling and package links. `packages/kit` is the one published package, `platformkit`: the reusable engine, with the default theme inside it at `packages/kit/theme`; `sites/` contains runnable sites and fixtures.

```text
package.json                 workspace tooling and scripts
openspec/                    capability specifications and proposed changes
packages/kit/                shared libraries, build tools, database, CLI
packages/kit/theme/      theme components, pages, styles, default strings
sites/<site>/                a site's config, content, registrations, and tests
  platformkit.config.js      enabled modules and site registrations
  content/                   site records and pages
  src/                        site components, styles, and application code
  db/                         site database declarations and functions
  supabase/                   assembled output; do not edit directly
platformkit.sites.json        local registry of separately owned site checkouts
sites/external/<name>/        fetched checkouts, outside the npm workspaces
deploy/                       shared hosting and deployment configuration
```

`sites/demo` is a generic example site. `sites/docs` is the documentation site, with its own config and content. Separately owned site repositories can be registered and fetched into `sites/external/`; those checkouts are managed locally and are not tracked as workspace packages.

## Package boundaries

Imports between the kit and theme use package specifiers such as `platformkit/lib/...` and `platformkit/theme/components/...`. The theme may import the kit; the kit must not depend on the theme or on a site. A site supplies its choices through `platformkit.config.js` and the registrations documented in [Configuration](/content/docs/building-a-site/configuration).

Some enabled features need extra packages at build time, such as `mjml`, the Typst compiler, or `onnxruntime-node`. Declare these in the site package that enables the feature. The build-step checks report missing packages.

The workspace root also provides an opt-in Docker-backed Hyperswitch v2 integration stack for
PlatformKit development. It builds from a local Hyperswitch checkout and is separate from site
builds and the default unit-test suite; the [payment-provider guide](/content/docs/building-a-site/payment-providers)
documents its setup and commands, including the Router prefix and Card Vault the Hyperswitch SDK's card fields need.

## Reader state

The browser stores reader state—such as answers, reading positions, and highlights—as one JSON copy in `localStorage` (`packages/kit/src/lib/store.ts`), each key with the time it last changed; reads and writes are synchronous and nothing is downloaded for them. After sign-in, the copy syncs with the account's cloud copy in `user_docs` (`sync.js`), merged key by key with the later change winning, so a guest's state survives their first sign-in and a deletion is not undone by an older copy; local changes are kept while offline. A cloud copy in the format of the earlier Loro store is set aside and replaced at the next push. The forms embed uses a smaller local-storage implementation (`store-light.js`) that keeps only a guest's id and never syncs.

The kit's `supabase.js` provides the shared Supabase client, and `toast.js` provides the shared toast interface.

## Extending a site

1. Set module switches and registrations in `platformkit.config.js`.
2. Add site-owned content under `content/`; add site components, routes, or admin code under `src/` and register them in the config.
3. Add site database declarations and functions under `db/`. The build assembles these with the kit's sources into `supabase/`.
4. Add tests under the site's registered test paths.

Sites can disable modules, replace theme components by name, add looks and landing sections, and register routes, navigation, app tabs, admin sections, analytics panels, and database sources. They must not edit files under `packages/` from a site checkout. For a shared behavior change, follow the [spec workflow](/content/docs/building-a-site/the-spec-workflow).

## Related guides

- [Configuration](/content/docs/building-a-site/configuration) describes the config keys and registrations.
- [The theme and overrides](/content/docs/building-a-site/the-theme-and-overrides) explains theme imports and component replacement.
- [The content pipeline](/content/docs/building-a-site/content-pipeline) explains how content is compiled.
- [The database](/content/docs/building-a-site/the-database) explains schema declarations and assembly.
- [Dev, build and deploy](/content/docs/building-a-site/dev-build-and-deploy) covers local development and production builds.
