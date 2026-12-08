## ADDED Requirements

### Requirement: A page shows the moment it arrives

A public page's HTML SHALL be visible as soon as the browser has it and its stylesheet. Nothing SHALL hide the page while scripts load or the backend answers. A page under a running A/B test SHALL carry every variant, and an inline script SHALL show the visitor's own variant before the first paint. A visitor SHALL never see one version of a page and then another. A browser holding a stored session SHALL keep the page hidden until the app has drawn the signed-in visitor's page, and SHALL read the session, entitlements and profile while the app's code downloads; the page SHALL be shown early only when the app cannot start (a script fails to load, an error before the app mounts), and after thirty seconds as the last resort.

#### Scenario: a guest opens a page under a running experiment

- **WHEN** a guest with no stored assignment opens a page whose experiment is running
- **THEN** the first paint shows one variant, the one the visitor is then assigned, and the page is never blank or hidden

Verified by: `page-delivery.test.mts` and `prerender-app.test.mts` (the variant scripts, a new and a returning visitor); Playwright on a production build on the end-to-end stack: the visitor's variant is in `#app` when the page is first parsed, nothing hidden, no hydration mismatch

#### Scenario: a signed-in visitor opens a page

- **WHEN** a browser with a stored session opens a public page
- **THEN** the first thing it shows is the signed-in visitor's page, never the guest's

Verified by: `prerender-member-guard.test.mts` (hidden while the app loads, shown at once when a script fails); Playwright on a production build on the end-to-end stack with a seeded member on a throttled phone: the guest header is never visible

### Requirement: Each page carries only its own data

A page SHALL ask for the data it shows through queries (TanStack Query). The server render SHALL wait for them, and the build SHALL write what they answered into the page for its first load. No content SHALL be compiled into the JavaScript; the build SHALL fail when an emitted chunk contains content. A listing page's payload SHALL carry the fields its cards show, not the records' bodies.

#### Scenario: the bundle holds no content

- **WHEN** a site with articles, books, courses and products is built
- **THEN** no emitted chunk contains any record's body text, and a planted record's text in a chunk fails the build

Verified by: a kit build test on the demo site

#### Scenario: a page's payload

- **WHEN** an article page is built
- **THEN** its payload holds that article and the fields the page's lists show, and no other record's body

Verified by: a kit test of the prerender output

#### Scenario: a large record is not in the bundle

- **WHEN** a site with books and their companions is built
- **THEN** the bundle holds each book's index entry without its text, each record whole is its own chunk, and a page that shows a chapter carries that book in its page data

Verified by: `page-delivery.test.mts` (every collection a file of data, the query layer, the content check); Playwright on a production build: a page that renders a chapter carries it in `pk-data`, and the browser takes it over without fetching the book's chunk

### Requirement: The app takes over a page from its own payload

The app SHALL hydrate a page from that page's payload without fetching content, and moving to another page SHALL load only that page's code and payload. Search SHALL load its index the first time a visitor searches.

#### Scenario: a first load fetches no content

- **WHEN** a guest opens an article and the app takes the page over
- **THEN** no request is made for content other than the page and its own files, and the hydration test reports no mismatch

Verified by: Playwright request log on a local build; the hydration test from `static-rendering`

#### Scenario: moving to another page

- **WHEN** the visitor follows a link to a book's page
- **THEN** the browser fetches that page's code and payload only

Verified by: Playwright request log

### Requirement: A published edit shows without a rebuild

Where PlatformKit runs a server, publishing SHALL regenerate the affected pages and their payloads. On a static host, the build SHALL carry the version of the content it was made from. Once the page has loaded, the browser SHALL ask for the current version and, only when it differs, fetch the published content and hold it. The page on screen SHALL never change; the next page drawn SHALL show the edit. The check SHALL never delay the first paint or the take-over, and when it fails the page SHALL stay as built.

#### Scenario: an edit published on a static host

- **WHEN** an article's title is published and a guest then opens the article
- **THEN** the page paints as built and does not change, the version differs, the content is fetched, and the next page the guest opens shows the new title without a reload

Verified by: Playwright on a production build served as files, on the end-to-end stack: a title patched after the build stays off the open page and shows after a navigation

#### Scenario: nothing changed

- **WHEN** a guest opens a page that has not changed since the build
- **THEN** the only content request beyond the page's own files is the version

Verified by: Playwright request log on the same build: one `reader-content` call, `{ action: 'version' }`

### Requirement: A page loads only the code and words it shows

Each route SHALL be its own code chunk. A landing page SHALL load the code of its own sections, skins and hero stage before the take-over, and no other section's. Interface strings SHALL load per scope with the code that reads them, and each content collection SHALL load only when a page reads it. Overlays that are not on screen at first paint (sign-in, cart, call-to-action, command palette, footer) SHALL load after the page is up, and a request made to them before then SHALL be answered when they arrive.

#### Scenario: a landing page on a phone

- **WHEN** a guest opens a landing page
- **THEN** the scripts loaded before the take-over hold that page's sections and the scopes they read, and no other page's sections, overlays or collections

Verified by: `page-delivery.test.mts` (loaders, scope split, literal scopes); the Rollup report on the site's build (what is in the startup graph); Playwright: the page is taken over with no mismatch and no `[strings]` error on every written page

### Requirement: Content reaches a page through queries, never through its code
A page SHALL get its content through named content queries (`src/lib/content-query.ts`). The server render SHALL answer every query and write the answers into the page and into a data file beside it (`/_data/<route>.json`), and the app SHALL fetch that file before it draws the page after another. A query that takes no argument SHALL also have its answer written at build (`/_data/q/<name>.json`). A list collection SHALL NOT be part of any chunk of code, inside it or imported statically by it, and the build SHALL fail naming the collection and the chunk. A collection of one record is configuration and MAY be imported by code.

#### Scenario: a page drawn after another is drawn whole
- **WHEN** a reader opens a built page from another page
- **THEN** the app fetches that page's data file before it swaps pages, and the page is drawn with its content in place, never empty and then filled

#### Scenario: a collection imported by a page's code fails the build
- **WHEN** a page's code imports a list collection from `#content`
- **THEN** the build fails naming the collection and the chunk

Verified by: `page-delivery.test.mts`; every built page of the demo and of a site opened in a browser, taken over with no hydration mismatch (`site-pages-run.e2e.mts`).

### Requirement: The next page is fetched before the click
The app SHALL fetch the data file and code of every page an in-app link opens before the link is pressed: when the link comes into view, while the browser is idle, and at once when the pointer rests on it or it takes focus. It SHALL NOT prefetch when the connection asks to save data or is 2G, or for a link marked `data-no-prefetch`. Hashed files (scripts, styles, fonts, images) SHALL be cached for a year; pages and data files SHALL be revalidated on each visit, so a deploy never pairs an old page with new code.

#### Scenario: a link in view
- **WHEN** a page with an in-app link to another page has loaded and the browser is idle
- **THEN** that page's data file and code are fetched, and pressing the link fetches neither again

#### Scenario: a link the pointer rests on
- **WHEN** the pointer rests on an in-app link whose page has not been fetched
- **THEN** its data file and code are fetched before the press

Verified by: the demo opened in Chromium; the request log after load, after a hover and after a click.
