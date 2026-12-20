# host-rules Specification

## Purpose
Which addresses a host must route itself, where that list comes from, and the one written form of every address.

## Requirements

### Requirement: The kit makes a site's whole rule list

The kit SHALL make a site's rewrite rules, in the order a first-match host applies them: `/v1/*` to the project, with its address filled in, and the outside tools' API shapes for the modules that are on only where `deployment.apis` is true; then `/*` to `/shell.html`, the same on every host. `platformkit host-config --print` SHALL show the list.

#### Scenario: a managed site's list

- **WHEN** the list is made for a site for Render
- **THEN** it holds `/v1/*`, then `/*` to `/shell.html`: two rules

Verified by: `build/host-config.test.mts`, and `platformkit host-config --print` in a managed site

### Requirement: The site's own pages need no outside tool's rule

Everything the site's own pages call on the backend SHALL go through `/v1/<function>`, its analytics included. A rule that gives outside software another product's API shape (Contentful's, cal.com's, Typeform's, Chatwoot's, Shopify's, PostHog's, atproto's) SHALL be in the host's list only where the site sets `deployment.apis: true`.

#### Scenario: the site works on the base rules

- **WHEN** the host has only the base list
- **THEN** the site's own analytics reach the ingest function at `/v1/ingest`, and `--print` names the outside tools' rules it left out

Verified by: `build/host-config.test.mts`, and a managed site's `--print`

### Requirement: Every picture a baked page names is a file

A page SHALL name its share picture at the `share-image` function's address on the functions base (`/v1` on the site where the host has that rule), so a record published since the build has a picture drawn on request in every shape. Every picture a page the build writes names SHALL be a file of the build, the page rewritten to name it: photographed from its card, or, where its card cannot be drawn, the default picture. Where the default picture could not be drawn either, the page SHALL keep the function's address, which draws the picture on request. The function SHALL answer without a login, since link previews carry none. It SHALL draw the record the address names, of any kind, read live from the index the content API answers from (in cloud mode the published rows), and the site's own card, in its own name and tagline, for an address that names no published record. The host's list SHALL hold no `/share` rule in any shape.

#### Scenario: a landing page's picture

- **WHEN** a managed site is built
- **THEN** `/pricing` names `/share/pages/pricing.png` and the build wrote it, and no baked page names a picture the build did not write or the function's address

Verified by: a managed site build, every `og:image` checked against `dist/`; `build/host-config.test.mts`

#### Scenario: a card from live data

- **WHEN** the function is asked for `pages/pricing`, a book, and an unpublished article
- **THEN** it draws the Pricing page's title and description, the book's title, description and cover, and the site's own name and tagline for the article

Verified by: a managed site's local stack, each card drawn and looked at

#### Scenario: a build that drew no picture

- **WHEN** no picture could be drawn, the default included
- **THEN** each page keeps the function's address, and none names a file the build does not have

Verified by: `build/share-images.test.mts`

### Requirement: A deploy on Render sets the host's rules

When the build runs with `RENDER_API_KEY` set, it SHALL replace the Render service's rewrite rules with the site's list through Render's API, for the service Render names in `RENDER_SERVICE_ID`. With either missing it SHALL do nothing. A refused call SHALL fail the build with Render's answer. The site's repository SHALL hold no host rule file.

#### Scenario: the rules follow the code

- **WHEN** a build runs on Render with `RENDER_API_KEY` set
- **THEN** the service's rules become exactly the site's list, in order, and a rule set by hand that the list lacks is gone

Verified by: `build/host-config.test.mts` against a stand-in for Render's API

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
