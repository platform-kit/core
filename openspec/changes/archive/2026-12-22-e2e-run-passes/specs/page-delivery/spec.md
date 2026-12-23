## MODIFIED Requirements

### Requirement: A published edit shows without a rebuild

The build SHALL carry the version of the content it was made from. Once the page has loaded, the browser SHALL ask for the current version and, only when it differs, fetch the published content and hold it. The page on screen SHALL never change; the next page drawn SHALL show the edit. The one exception is a page that found nothing (a form, a record or an address the build did not have): it SHALL put the live content in place as soon as it is fetched, so something published since the build shows at its own address on the first visit. The check SHALL never delay the first paint or the take-over, and when it fails the page SHALL stay as built.

#### Scenario: an edit published on a static host

- **WHEN** an article's title is published and a guest then opens the article
- **THEN** the page paints as built and does not change, the version differs, the content is fetched, and the next page the guest opens shows the new title without a reload

Verified by: Playwright on a production build served as files, on the end-to-end stack: a title patched after the build stays off the open page and shows after a navigation

#### Scenario: nothing changed

- **WHEN** a guest opens a page that has not changed since the build
- **THEN** the only content request beyond the page's own files is the version

Verified by: Playwright request log on the same build: one `reader-content` call, `{ action: 'version' }`

#### Scenario: a form published since the build, opened at its address

- **WHEN** a form is written through the Forms API after the build and a visitor opens `/to/<id>` directly
- **THEN** the page shows the form once the live content is fetched, without a reload or a second page

Verified by: `build/forms-api.test.mts` on the end-to-end stack: the runner shows the form the API wrote
