## ADDED Requirements

### Requirement: A page never waits on a reader's own data
Content from the build or from a page's data file SHALL be drawn at once. A page that also shows data belonging to the signed-in reader SHALL wait for it at most 300 ms; after that the app SHALL show the page, and each part showing the reader's data SHALL hold its space with a placeholder of its size until the data arrives, then fill it without moving the layout. A part SHALL NOT state that the reader has nothing (no orders, no courses) before the backend has answered.

#### Scenario: a slow backend
- **WHEN** a signed-in reader opens a page that shows their own data and the backend takes 2 seconds to answer
- **THEN** the page is on screen within 300 ms of its code arriving, its reader parts show placeholders, and they fill when the answer arrives

#### Scenario: a fast backend
- **WHEN** the backend answers within 300 ms
- **THEN** the page is drawn once with the reader's data in place, never with placeholders first

#### Scenario: a page seen earlier in the visit
- **WHEN** the reader returns to a page whose data they saw earlier in the visit
- **THEN** that data is drawn at once and refreshed behind the page

Verified by: `page-wait.test.mts`.

### Requirement: A slow page change is seen
While a page change takes longer than 150 ms, whether for the page's code, its data file or a reader's data, the app SHALL show a progress bar along the top of the window, and SHALL remove it when the new page is shown.

#### Scenario: a click on a slow connection
- **WHEN** a reader presses a link and the next page is not ready within 150 ms
- **THEN** the bar appears until the page is shown

Verified by: a browser opening a page with every backend call held 2 s (the bar appears, then the page); not yet by an automated test.

### Requirement: The backend client is ready before it is needed
The app SHALL load the backend client while the browser is idle after the page has loaded, when a backend is configured, so a later page that reads from it does not wait for the client's download.

#### Scenario: a guest moves to a members' page
- **WHEN** a guest has had a page open for a moment and then opens a page that reads from the backend
- **THEN** the client is already loaded

Verified by: reading `theme/src/main.ts`; not yet by an automated test.

## MODIFIED Requirements

### Requirement: The next page is fetched before the click
The app SHALL fetch the data file and code of every page an in-app link opens before the link is pressed: when the link comes into view, while the browser is idle, and at once when the pointer rests on it or it takes focus. When the reader is signed in, it SHALL also start the reader's own queries that page declares (its `preload`), so their answers are usually in before the press. It SHALL NOT prefetch when the connection asks to save data or is 2G, or for a link marked `data-no-prefetch`. Hashed files (scripts, styles, fonts, images) SHALL be cached for a year; pages and data files SHALL be revalidated on each visit, so a deploy never pairs an old page with new code.

#### Scenario: a link in view
- **WHEN** a page with an in-app link to another page has loaded and the browser is idle
- **THEN** that page's data file and code are fetched, and pressing the link fetches neither again

#### Scenario: a signed-in reader has a link in view
- **WHEN** a link to a page that declares reader queries comes into view for a signed-in reader (or the pointer rests on it first)
- **THEN** those queries start, and pressing the link draws their answers without waiting for them again

#### Scenario: a link the pointer rests on
- **WHEN** the pointer rests on an in-app link whose page has not been fetched
- **THEN** its data file and code are fetched before the press

Verified by: a browser's request log after a hover
