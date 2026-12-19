# posthog-capture Specification

## ADDED Requirements

### Requirement: The theme captures through posthog-js

The theme's own pages SHALL load posthog-js against the site's own analytics door, and session recording, autocapture and exception capture SHALL come from posthog-js rather than a parallel kit implementation.

#### Scenario: posthog-js on a page

- **WHEN** a reader opens a page of a site with analytics on
- **THEN** posthog-js is loaded (after first paint, never blocking it) with `api_host` pointing at the site's own origin and the site's registered browser source key
- **AND** `$pageview` is captured on load and `$pageleave` on unload, as the kit's analytics already did

#### Scenario: autocapture sends interaction data

- **WHEN** the reader clicks, or moves the pointer over, the page
- **THEN** `$autocapture` events arrive at the site's `/api/events` door carrying the element's selector, the viewport coordinates and the viewport size
- **AND** the door's existing rate limits apply unchanged

#### Scenario: a site with analytics off

- **WHEN** a site's configuration switches analytics off
- **THEN** no posthog-js is loaded and no capture runs; the page behaves exactly as before this change

### Requirement: Errors are captured once and stored durably

An unhandled error on a page SHALL be captured by posthog-js as an `$exception` event and written to the `bug_reports` table with the session's replay attached — one capture, two records, both first-party.

#### Scenario: an unhandled error

- **WHEN** a page throws an unhandled error
- **THEN** an `$exception` event is captured through the site's analytics door
- **AND** a `bug_reports` row is written (or its hits incremented) through the existing send chain, with the replay events from posthog-js's session-recording buffer attached to the payload
- **AND** the reader's page continues; nothing is shown unless the modal is opted into

#### Scenario: recording unavailable

- **WHEN** posthog-js is blocked, or session recording is off or empty
- **THEN** the report is still written, without a replay, and the admin's Bugs tab says no replay was captured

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