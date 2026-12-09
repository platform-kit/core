# Spec Delta

## ADDED Requirements

### Requirement: A page's address ends in a slash

Every address of a page the site publishes SHALL end in a slash: a link a template or a document draws, the canonical address and `og:url`, the sitemap's entries, and the address bar. The root, files, and the backend's, the share pictures', the build's and the API shapes' addresses SHALL be left as they are. An address reached without the slash SHALL be corrected in place without a reload. The server render and the browser SHALL draw the same links, so a baked page is taken over with no difference.

#### Scenario: a page's links and head

- **WHEN** a page is baked that links to `/pricing` and has the path `/about`
- **THEN** its link reads `/pricing/`, its canonical and `og:url` end in `/about/`, and the sitemap lists `/about/`

Test: `build/page-address.test.mts`, `build/hydration.test.mts`

#### Scenario: an address without the slash

- **WHEN** a reader opens `/pricing`
- **THEN** the pricing page is drawn and the address bar reads `/pricing/`, with no reload, the query and anchor kept

Test: `build/page-address.test.mts`, a served build in a browser

### Requirement: An address with no file reaches the app on every host

After the site's own rules, a host's list SHALL end with one rule, `/*` to `/shell.html`, the same for every host. No module SHALL list addresses of its own.

#### Scenario: an address that is no page

- **WHEN** a reader opens an address that has no page, on any host
- **THEN** the app is served and shows the not-found page at that address

Test: `build/host-config.test.mts`, a served build in a browser

#### Scenario: a page the build wrote

- **WHEN** a crawler asks for `/pricing/`
- **THEN** it is served the page's own baked HTML, before any rule

Test: `build/host-config.test.mts`, a served build

#### Scenario: a manifest that still lists its addresses

- **WHEN** a module's manifest names `shellRoutes`
- **THEN** it is refused with the field named as retired

Test: `build/host-config.test.mts`

## MODIFIED Requirements

### Requirement: The kit makes a site's whole rule list

The kit SHALL make a site's rewrite rules, in the order a first-match host applies them: `/v1/*` to the project, with its address filled in, and the outside tools' API shapes for the modules that are on only where `deployment.apis` is true; then `/*` to `/shell.html`, the same on every host. `platformkit host-config --print` SHALL show the list.

#### Scenario: a managed site's list

- **WHEN** the list is made for a site for Render
- **THEN** it holds `/v1/*`, then `/*` to `/shell.html`: two rules

Verified by: `build/host-config.test.mts`, and `platformkit host-config --print` in a managed site

## REMOVED Requirements

### Requirement: A module declares the addresses made after the build

**Reason**: one catch-all to the app reaches every address without a file, on every host, once every published address is a file's slash address.
**Migration**: remove `shellRoutes` from a module's manifest; nothing replaces it.
