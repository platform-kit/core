## ADDED Requirements

### Requirement: Heatmaps work wherever the content is kept

The admin's Heatmaps tab SHALL work the same on a site whose content is files and on a site whose content is rows: in both, the build SHALL keep a copy of every page it draws and name its version.

#### Scenario: a site whose content is rows

- **WHEN** a site whose content is rows is built and deployed, a visitor clicks on a page, and an admin opens the Heatmaps tab
- **THEN** the click is drawn on that page's copy

#### Scenario: a site whose content is files

- **WHEN** the same happens on a site whose content is files
- **THEN** the click is drawn on that page's copy

### Requirement: A click carries the page version it was made on

Every autocaptured click SHALL carry the version of the page it was made on (`page_version`) and, on a page that shows an A/B variant, that variant (`page_variant`). A page's version SHALL be a hash of its rendered content and the variants it shows, never its head, scripts or stylesheet links, so a styling change keeps the version and its clicks together. A built site SHALL publish the map of address to version beside its pages (`page-versions.json`). The dev server SHALL answer the same at `/page-versions.json?path=<page>`, rendering the page with its own server renderer when it is next visited after a file is saved, never on every save.

#### Scenario: a click on a built page

- **WHEN** a visitor clicks a link on a prerendered page
- **THEN** the click's event carries that page's version from `page-versions.json`

#### Scenario: a click on the dev server after an edit

- **WHEN** a developer saves a page's source and then clicks on that page in the browser
- **THEN** the dev server renders the page again, answers its new version, and the click carries the new version

### Requirement: Every page version keeps a copy

Each version of each page SHALL be kept as a copy of its markup, without scripts, with the stylesheets it used, in the private `heatmaps` bucket, readable only by those who may see the figures. A deploy SHALL upload the copies insert-only: a file already there is never replaced, so an unchanged page costs nothing and an old version keeps its old styling. The dev server SHALL put a copy of a version it has not seen before in the local stack's bucket, and SHALL never write to a remote stack.

#### Scenario: an unchanged page is deployed again

- **WHEN** a site is deployed and a page's version is already in the bucket
- **THEN** nothing is uploaded for that page

#### Scenario: the dev server points at a remote stack

- **WHEN** the dev server runs with a Supabase URL that is not a local stack
- **THEN** it still answers page versions and uploads no copy

### Requirement: The heatmap is drawn on the copy, by element

The Heatmaps tab SHALL show, for a chosen page and version, the copy of that version with the clicks drawn on it. It SHALL open on the home page when the home page has clicks or views, else on the busiest page. A click SHALL be placed by the element it was made on, never by its screen coordinates: first by the element's place in the page (its path from the app's root, each step a tag and its position among its same-tag siblings, which the click's element chain records), confirmed by the element's key (tag, text and page region, or its accessible name when it has no text); where the copy holds no element at that place, or the key does not confirm it, by the key alone. Each click SHALL record where inside its element it landed, as shares of the element's width and height, and SHALL be drawn at that share of the element as laid out in the copy; a click with no such spot (from the keyboard) is drawn at the element's middle. The clicks SHALL be drawn as a colour density layer (heatmap.js) inside the copy's frame, with each element's count, and drawn again whenever the copy is laid out again. Clicks whose element is not found, or not shown at the width viewed, SHALL be counted as not shown, and the most-clicked elements SHALL be listed under the copy. The copy SHALL be view-only (no link is followed, no control reacts, the page still scrolls) and SHALL show the page a guest is served.

#### Scenario: identical elements

- **WHEN** visitors click the second of two links with the same text in the same region
- **THEN** the clicks are drawn on the second link, not the first

#### Scenario: where in the element

- **WHEN** visitors click near the right end of a wide button
- **THEN** the heat is drawn near the right end of that button, at every device width it is shown at

#### Scenario: an icon button with no text

- **WHEN** clicks were made on a button that has no text but has an accessible name
- **THEN** they are drawn on that button, not on another button without text

#### Scenario: clicking inside the copy

- **WHEN** an admin clicks a link in the copy
- **THEN** nothing happens and the copy stays where it is

### Requirement: The heatmap is chosen by device and variant

Each click and page view SHALL carry the kind of device it came from (phone, tablet or desktop). The Heatmaps tab SHALL offer Desktop, Tablet and Phone, each with its count, and SHALL lay the copy out at that device's width (scaled down to fit, never enlarged) and draw only that device's clicks or views. When the chosen version holds more than one A/B variant, the tab SHALL offer every variant the copy holds, each with its count for the chosen device, including a variant with none, and SHALL draw the copy as that variant with its clicks or views.

#### Scenario: phone clicks

- **WHEN** an admin chooses Phone
- **THEN** the copy is laid out at a phone's width and only clicks made on phones are drawn

#### Scenario: a variant with no clicks yet

- **WHEN** a version holds two variants and only one has clicks
- **THEN** both are offered, the other with a count of 0

### Requirement: The scroll map shows how far down views got

Each page view SHALL record the deepest block of the page that came into view, by its place in the page, and how much of that block was seen, sent once per page view when the reader moves to another page or leaves. The Heatmaps tab SHALL offer Clicks and Scroll; Scroll SHALL shade the copy from hot (every view reached this depth) to cool (few did), reading each view's depth from its block as laid out in the copy so the map holds at any width, with a line labelled with the share still reading wherever that share falls past three quarters, a half or a quarter. Views whose block the copy does not hold, or does not show at the width viewed, SHALL be counted as not shown.

#### Scenario: half the views stop mid-page

- **WHEN** half of a page's views ended at a block in the middle of the page
- **THEN** the scroll map is hot above that block, cooler below it, with a line there labelled with the share that read on

#### Scenario: the same views on a phone

- **WHEN** an admin chooses Phone for the scroll map
- **THEN** each phone view's depth is drawn at its block in the copy laid out at a phone's width

#### Scenario: the page is drawn again while it is read

- **WHEN** a part of the page is replaced by a fresh copy of itself during a view
- **THEN** that view's depth is still sent, measured on the blocks that are in the page

### Requirement: Clicks without a page version are counted

Clicks that carry no page version (made before versions were recorded, or on a page that had none) SHALL be listed with their page and count. When such a page has other versions, the tab SHALL say that this version has no saved copy and offer the others; nothing is drawn for it.

#### Scenario: a page with only unversioned clicks

- **WHEN** an admin picks a page whose clicks carry no version
- **THEN** the page is in the list with its click count, and no copy is drawn
