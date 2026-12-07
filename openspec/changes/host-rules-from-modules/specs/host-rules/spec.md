## ADDED Requirements

### Requirement: A module declares the addresses made after the build

A module manifest MAY declare `shellRoutes`: address patterns whose pages are created after the build, such as a post or a person's page, which the host SHALL answer with the app's shell. `{community}` in a pattern SHALL stand for the site's community address. A pattern SHALL NOT cover an address the build writes a page for.

#### Scenario: a module off takes its addresses with it

- **WHEN** a site has the store module off
- **THEN** its rule list has no `/cart/*` rule, and with the store on it has one, to `/shell.html`

Verified by: `build/host-config.test.mts`

### Requirement: The kit makes a site's whole rule list

The kit SHALL make a site's rewrite rules, in the order a first-match host applies them: `/v1/*` to the project, with its address filled in, and the outside tools' API shapes for the modules that are on only where `deployment.apis` is true; then each enabled module's `shellRoutes` to `/shell.html`; then the host's fallback. On Render the fallback SHALL be `/*` to `/*/index.html`, so each page the build wrote is served at its address without a trailing slash. `platformkit host-config --print` SHALL show the list.

#### Scenario: a managed site's list

- **WHEN** the list is made for a managed site for Render
- **THEN** it holds `/v1/*`, then `/spaces/*`, `/community/post/*`, `/p/*` and `/certificates/*` to the shell, and `/*` to `/*/index.html` last: six rules

Verified by: `build/host-config.test.mts`, and `platformkit host-config --print` in a managed site

### Requirement: The site's own pages need no outside tool's rule

Everything the site's own pages call on the backend SHALL go through `/v1/<function>`, its analytics included. A rule that gives outside software another product's API shape (Contentful's, cal.com's, Typeform's, Chatwoot's, Shopify's, PostHog's, atproto's) SHALL be in the host's list only where the site sets `deployment.apis: true`.

#### Scenario: the site works on the base rules

- **WHEN** the host has only the base list
- **THEN** the site's own analytics reach the ingest function at `/v1/ingest`, and `--print` names the outside tools' rules it left out

Verified by: `build/host-config.test.mts`, and a managed site's `--print`

### Requirement: Every picture a baked page names is a file

A page SHALL name its share picture at the `share-image` function's address on the functions base (`/v1` on the site where the host has that rule), so a record published since the build has a picture drawn on request in every shape. Every picture a page the build writes names SHALL be a file of the build, the page rewritten to name it: photographed from its card, or, where its card cannot be drawn, the default picture. The function SHALL answer without a login, since link previews carry none. It SHALL draw the record the address names, of any kind, read live from the index the content API answers from (in cloud mode the published rows), and the site's own card, in its own name and tagline, for an address that names no published record. The host's list SHALL hold no `/share` rule in any shape.

#### Scenario: a landing page's picture

- **WHEN** a managed site is built
- **THEN** `/pricing` names `/share/pages/pricing.png` and the build wrote it, and no baked page names a picture the build did not write or the function's address

Verified by: a managed site build, every `og:image` checked against `dist/`; `build/host-config.test.mts`

#### Scenario: a card from live data

- **WHEN** the function is asked for `pages/pricing`, a book, and an unpublished article
- **THEN** it draws the Pricing page's title and description, the book's title, description and cover, and the site's own name and tagline for the article

Verified by: a managed site's local stack, each card drawn and looked at

### Requirement: A deploy on Render sets the host's rules

When the build runs with `RENDER_API_KEY` set, it SHALL replace the Render service's rewrite rules with the site's list through Render's API, for the service Render names in `RENDER_SERVICE_ID`. With either missing it SHALL do nothing. A refused call SHALL fail the build with Render's answer. The site's repository SHALL hold no host rule file.

#### Scenario: the rules follow the code

- **WHEN** a build runs on Render with `RENDER_API_KEY` set
- **THEN** the service's rules become exactly the site's list, in order, and a rule set by hand that the list lacks is gone

Verified by: `build/host-config.test.mts` against a stand-in for Render's API
