## MODIFIED Requirements

### Requirement: An edit shows on the live site at once

In cloud mode a **save SHALL be a draft** — the admin's, and a write from the Management API or the Forms API the same, through the one pipe: the record's edit kept beside its row as a row of `content_drafts` (the text, data and body of the edit, who and when; `deleted` for a removal), the live version (`text`, `data`, `body` on `content`) untouched. The site SHALL NOT load collections at boot. A published row SHALL reach visitors after the page has loaded, when the content's version differs from the build's (`page-delivery`, A published edit shows without a rebuild), each row turned into the entry the components read through one adapter (`lib/entry.js`); an administrator's preview SHALL read the rows it shows through the admin, whole. The admin SHALL read the draft where there is one (`draft ?? live`): the grid marks such a row *Draft*, the drawer opens on it, the live preview renders it. A record saved for the first time SHALL be a draft with no live version and SHALL NOT be on the site; a record removed SHALL be a draft removal (its draft row marked `deleted`) — gone from the editor's list, still on the site — until published. **Publishing** a record SHALL make its draft the live version (or remove the row's live version for a draft removal), clear the draft, and mark the row pending for the push; the site SHALL show it on the next load. Velite's markdown SHALL render through the same renderer as the browser. A version or content request that fails SHALL leave the page as built. Git mode SHALL be untouched: a save writes the file, there is no draft and no Publish.

#### Scenario: an article saved, the site reloaded

- **WHEN** an article's title is changed and saved in the admin, and the site is loaded again by a guest
- **THEN** the hub, the article's page and the search show the title as it was; the admin's grid marks the article *Draft* and its drawer opens on the new title

Verified by: Playwright on the demo in cloud mode: save, reload as a guest, read the title on three surfaces; the grid's mark

#### Scenario: an article published

- **WHEN** Publish is pressed on that drawer, or Publish everything on Content → Publishing, and the site is loaded again by a guest
- **THEN** the hub, the article's page and the search show the new title, the row's draft is empty and the row is pending

Verified by: the same Playwright run; the row read with the service role in a kit test

#### Scenario: a new record, and a removal, before they are published

- **WHEN** a record is created and saved once, and another live record is deleted, neither published
- **THEN** a guest's site has neither the new page nor the deletion — the old page still answers; the editor's list shows the new one marked *Draft* and not the removed one; Content → Publishing lists both, the removal marked *removed*

Verified by: a kit test of the row store (a first save leaves `text` null and the anon client does not see the row; a removal sets `draft_deleted` and the anon client still sees the live row); Playwright for the lists

#### Scenario: a row and a build agree

- **WHEN** the demo's content is built by velite and loaded as rows through the adapter
- **THEN** every field the components read is equal entry for entry

Verified by: `build/entry.test.mts`

#### Scenario: the database is unreachable

- **WHEN** the version or the content cannot be fetched
- **THEN** the page stays as built, and nothing is thrown

Verified by: a Playwright run with the storage route blocked

#### Scenario: a write from the API is a draft like the admin's

- **WHEN** an entry is updated through the Management API under a management key
- **THEN** it is a row of `content_drafts` the admin lists under Content → Publishing with the API key's maker as who, the live version untouched until it is published — through the API or by a person — and the publish is the same publish, pushed as one commit

Verified by: `content-api.test.mts` on the demo in cloud mode — the draft row, the admin's Publishing page by Playwright
