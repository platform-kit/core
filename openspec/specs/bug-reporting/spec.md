# bug-reporting Specification

## Purpose
When a site built on the kit breaks in a reader's browser, the site's own admin learns it: unhandled errors captured with a rolling visual recording of the session, grouped, ranked and replayable from the dashboard, with no third party holding the data.

## Requirements

### Requirement: Browser errors are captured and reported

An unhandled error in a reader's browser — `error` and `unhandledrejection` — and a manual report (`window.reportPlatformKitBug(message, details)`) SHALL be written to the site's own `bug_reports` table through the `record_bug_report` RPC, with the edge function `bug-report` as a fallback door when the RPC is not reachable. A report SHALL carry the message, the stack (or the file, line and column when the browser gives no stack), the route, the source (`browser`, `manual`), and the build's identity — the kit version, the site version and the commit SHA the build was made from — so an admin can tell which build broke. Reports SHALL be grouped by a fingerprint of the message, the route and the top of the stack, and each repeat of the same fingerprint SHALL count a hit on one row, never a new row. The capture SHALL never break the page it watches: a failure anywhere in it — the recorder, the send, the door — leaves the reader's page running exactly as it would without it.

#### Scenario: an unhandled error reaches the admin

- **WHEN** a reader's browser throws an unhandled error on `/content/articles/a-page/` and the page's admin opens the Bugs tab
- **THEN** one row is there with the message, the stack, the route, the build identity and a hit counted, and a second reader hitting the same error raises the hit count on that row instead of adding another

#### Scenario: the door is down

- **WHEN** the RPC cannot be reached and a report is sent
- **THEN** the edge function door takes the same payload, and if neither door answers, the page keeps running with no error shown to the reader

### Requirement: A report carries a replay of what the reader saw

A report SHALL carry a visual recording of the session up to the error, kept in the page's memory and sent nowhere but with a report. It SHALL begin with a whole picture of the page and include the reader's interactions after it, with what they type masked, so an admin can watch the session that broke. A repeat of an error the page has already sent a recording for SHALL leave the stored one in place. A report with nothing recorded yet SHALL carry none rather than an empty one.

#### Scenario: the replay is attached

- **WHEN** a reader moves through a page and a report is sent
- **THEN** the stored report's payload contains a replay of the session's events, and the admin's **Load replay** plays what the reader saw before the error

#### Scenario: nothing to show

- **WHEN** a report is sent before anything has been drawn or moved on the page
- **THEN** the report carries no replay, and the admin's Bugs tab says no visual replay was captured for this report

### Requirement: The reader is never interrupted by default

The reader-facing bug modal SHALL be opt-in only: a page address carrying `?bug=1` shows the modal on an error, and every other page view captures and reports silently with nothing shown to the reader. The modal, when shown, SHALL offer a note field, a technical-details disclosure, a dismiss and a send, and its send SHALL attach the note to the report.

#### Scenario: a silent capture

- **WHEN** an unhandled error fires on a page without `?bug=1`
- **THEN** the report is written and the reader sees nothing — no modal, no banner, no console-visible change to the page

#### Scenario: the modal on request

- **WHEN** the address carries `?bug=1` and an unhandled error fires
- **THEN** the modal appears with the message, a note field and the technical details, and sending it writes the report with the note

### Requirement: The admin reads and works the bugs

The dashboard's Analytics area SHALL have a **Bugs** tab beside its others: the reports of the last N days ranked by hits and recency, each opening its message, stack, route, source, build identity, first and last seen, hit count and status; a status (open, muted, resolved) the admin can set on a report; and the replay player for a report that carries one. The list SHALL say which reports carry a replay without carrying any, and a replay SHALL be fetched only when the admin asks for it. The reads SHALL refuse anyone not an administrator, exactly as the dashboard's other reads do.

#### Scenario: the admin works a bug

- **WHEN** an administrator opens the Bugs tab and sets a report's status to resolved
- **THEN** the report shows the new status on every later read, and a non-administrator calling the same read is refused

#### Scenario: a report is replayed

- **WHEN** an administrator clicks **Load replay** on a report that carries a recording
- **THEN** the player renders the recorded session inside the report's detail, and a report without a recording says so instead
