## MODIFIED Requirements

### Requirement: Every module has a switch, and the switch removes the whole module

Every module — the kit's own and any a site or theme registers — SHALL be switched off in the
config, and switching one off SHALL remove its routes, its theme pieces, its admin sections, its
analytics panels, its schema's use, its deploy requirements and its nav items together, never
leaving a dead link, an empty tab or a demanded secret. What a module owns SHALL be read from its
manifest rather than from a list of module names written into the code, so the set of modules is
open and a twenty-fifth needs no edit to the router, the deploy's check, the build steps or the
deployment matrix.

#### Scenario: no instrument

- **WHEN** a site's config still names `modules.instrument`, a module the kit no longer has
- **THEN** `/app` shows only the kit's tabs and the site's own, and the kit draws no tab, route, admin section or deploy requirement of its own for it

Verified by: `build/deploy-checks.mjs --test`

#### Scenario: one module off touches no other

- **WHEN** any single module is switched off and every other left as it was
- **THEN** only that module's steps stop, only its secrets stop being demanded, and nothing starts

Verified by: `build/modules-off.test.mts` over every module the manifests declare

### Requirement: A site registers what a member's card says about somebody

The private half of a member's card SHALL be seen only by that person and by staff, and SHALL show the kit's panels for the modules the site has on, in this order unless the site sets another:

- **Read**, where the library and analytics are on: the books and articles the person has opened, most recent first, each under the title it had when they read it.
- **Bought**, where the store is on: their paid purchases, newest first, with no payment provider's reference and nothing of any card.

Every panel's words SHALL be the site's strings, with the theme's defaults, and each title SHALL read differently on the person's own card and on somebody else's. A panel with nothing to show SHALL say so in its own sentence. A site SHALL be able to turn off any kit panel, add panels of its own (each a key, a title and a component), and set the order. A site's own panel SHALL be given the person's id and nothing else and fetch what it shows itself.

Every panel, the kit's and a site's, SHALL be drawn only after the database has said the reader may see the private half. Every read behind a panel SHALL ask the same rule again before answering, and a refusal SHALL look the same as nothing to show. A person's purchases SHALL be read from one source by the card's Bought panel and by the admin's person page, so the two never disagree.

#### Scenario: a site with no panels

- **WHEN** a site turns every kit panel off and registers none of its own, and a card is opened
- **THEN** the card draws its public half and nothing else, and no read for any panel is attempted

Verified by: `build/spaces.test.mts` and `build/member-panels.test.mts`

#### Scenario: the panels are site-registered

- **WHEN** a site registers panels of its own for its member card
- **THEN** the card draws them with the kit's, in the order the site set, for staff and for the person
- **AND** no site-specific name appears in the theme or the kit

Verified by: `build/sections.test.mts`, `build/overrides.test.mts` and `build/member-panels.test.mts`

#### Scenario: a site with every module on

- **WHEN** a member opens their own card on a site with the library, analytics and store on
- **THEN** the private half shows Read and Bought, titled for them ("What you have read", "What you have bought")

Verified by: `build/member-panels-db.test.mts` under `platformkit test --e2e`, and the demo's card rendered at phone and desktop width in both themes

#### Scenario: a module that is off

- **WHEN** a site has the store off and a card is opened by staff
- **THEN** no Bought panel is drawn and no read of purchases is made for it

Verified by: `build/member-panels-db.test.mts` under `platformkit test --e2e` on `sites/club`

#### Scenario: another member asks

- **WHEN** a signed-in member who is not staff asks for somebody else's read or bought answer directly
- **THEN** each answers exactly as it would for a person with nothing to show

Verified by: `build/member-panels-db.test.mts` and `build/ownership.test.mts` under `platformkit test --e2e`

#### Scenario: a site rewords, turns off and adds

- **WHEN** a site overrides a panel's strings, turns Bought off and registers a panel of its own after Read
- **THEN** the card shows its words, no Bought panel, and its own panel in the place it set
- **AND** no site's name, wording or panel appears in the kit, the theme or a kit specification

Verified by: `build/member-panels.test.mts`

#### Scenario: the card and the admin agree on purchases

- **WHEN** a person's purchases are read by the card's Bought panel and by the admin's person page
- **THEN** both list the same purchases in the same order

Verified by: `build/member-panels-db.test.mts` under `platformkit test --e2e`

#### Scenario: the instrument's own words

- **WHEN** a site wants a panel about a scored test of its own
- **THEN** it registers that panel as its own component; the kit draws no such panel and holds no level words

Verified by: `build/member-panels.test.mts`
