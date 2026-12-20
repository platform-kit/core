# posthog-capture Specification

## Purpose
A site records what happens on its pages and in its functions with a standard analytics client, sent to its own database, with errors kept as reports that can be replayed.

# posthog-capture Specification

## Requirements

### Requirement: The theme captures through posthog-js

The theme's own pages SHALL capture page views, clicks and exception events with posthog-js, sent to the site's own analytics door. They SHALL NOT use posthog-js's session recording, and SHALL NOT ask for the parts of it the door does not serve, such as surveys.

#### Scenario: posthog-js on a page

- **WHEN** a reader opens a page of a site with an analytics source
- **THEN** posthog-js is loaded without holding up the first paint, with the site's own analytics door and browser source key, and the page view is recorded
- **AND** posthog-js records no session

Verified by: `bug-capture.test.mts`, and the page views and clicks stored by the local stack

#### Scenario: a site with no analytics source

- **WHEN** a site registers no analytics source
- **THEN** no posthog-js is loaded, and errors are still reported

Verified by: `bug-capture.test.mts`

### Requirement: The site's own pages need no listing

Events sent from the site's own address, with or without `www`, SHALL be accepted under a registered source key without that address being listed anywhere. Events from another website SHALL be accepted only when the source lists it in `hosts`, and refused otherwise.

#### Scenario: the site's own address

- **WHEN** a page of the site sends events and the source lists no hosts for it
- **THEN** they are stored

#### Scenario: another website that is listed

- **WHEN** a website in the source's `hosts` sends events under its key
- **THEN** they are stored under the source's name

#### Scenario: another website that is not listed

- **WHEN** any other website sends events under that key
- **THEN** they are refused and nothing is stored

Verified by: `analytics.test.mts`, against the served function

### Requirement: Errors are captured once and stored durably

An unhandled error on a page SHALL write one bug report, with a replay of what led to it, and one exception event, however many of the page's entry files start the capture. The exception event SHALL NOT carry the replay.

#### Scenario: an unhandled error

- **WHEN** a page throws an unhandled error
- **THEN** one bug report is written, or its hits go up by one, and one exception event is sent
- **AND** the reader's page continues; nothing is shown unless the modal is opted into

Verified by: `bug-capture.test.mts`

### Requirement: The replay is the kit's own recording

The kit SHALL record the page itself for a bug report's replay. The recording SHALL stay in the page's memory and leave it only with a report. It SHALL be bounded, and SHALL always begin with a whole picture of the page, so it can be played however long the visit was. What a reader types SHALL be masked. A page SHALL send a replay once for each different error. A site with no backend SHALL record nothing.

#### Scenario: an error late in a long visit

- **WHEN** an error happens after a long visit
- **THEN** its report carries a bounded replay that begins with a whole picture of the page

Verified by: `bug-capture.test.mts`

#### Scenario: the same error again

- **WHEN** the same error happens again on the same page
- **THEN** its report counts a hit, and the stored replay stays

Verified by: `bug-capture.test.mts`

#### Scenario: nothing recorded

- **WHEN** an error happens before the recording has begun, or the recorder is blocked
- **THEN** the report is still written, without a replay, and the admin's Bugs tab says none was captured

Verified by: `bug-capture.test.mts`

### Requirement: Edge functions report their requests

Every edge function's request, except the analytics function's own, SHALL be recorded as an event through the same analytics door the browser uses, and its unhandled errors as bug reports — enforced by the test that already forces the shared import.

#### Scenario: a request is recorded

- **WHEN** any edge function other than the analytics function serves a request
- **THEN** a `$function_request` event is posted (fire-and-forget) with the function's name, the method, the status and the duration
- **AND** a failure to post the event never fails the request it describes

#### Scenario: the analytics function's own requests

- **WHEN** the analytics function serves a request, at any of its addresses, answered or failed
- **THEN** no `$function_request` event is posted for it, so one event never causes another

#### Scenario: a function that bypasses the wrapper

- **WHEN** a function calls `Deno.serve` itself instead of the shared `serve()`
- **THEN** the existing test refuses it, as it does today
