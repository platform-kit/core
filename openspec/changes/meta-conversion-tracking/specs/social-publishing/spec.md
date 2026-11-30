# Spec Delta

## ADDED Requirements

### Requirement: Meta is told about conversions from the server

With a Pixel ID and a Conversions API access token set in Paid ads, the site SHALL send each selected conversion to Meta's Conversions API, for each person whose consent answer is yes. The conversions are sign-ups, form leads, applications, bookings, purchases and subscriptions, sent as Meta's CompleteRegistration, Lead, SubmitApplication, Schedule, Purchase and Subscribe. Each send SHALL carry a stable event id made from the record, so a retry or a browser event for the same record is counted once. It SHALL carry the person's email and account id hashed with SHA-256, never in plain text, and the match data kept with consent. It SHALL also carry the value and currency where there is one. A failed send SHALL be retried and then kept as failed with Meta's message. The access token SHALL be write-only. A test event code, when set, SHALL be sent with every event.

#### Scenario: a purchase reaches Meta once
- **WHEN** a consenting buyer's purchase is paid, and the send is retried after a timeout
- **THEN** Meta receives Purchase events with one event id, the value and currency, a hashed email and no plain email

Verified by: `meta-conversions.test.mts` (the payload, under Node) and `meta-conversions-db.test.mts` (the served flow, Meta mocked)

#### Scenario: not configured, nothing sent
- **WHEN** no Pixel ID or access token is set
- **THEN** conversions are recorded on the site and nothing is sent or queued

Verified by: `meta-conversions-db.test.mts`

### Requirement: The Pixel loads only with consent

With tracking set up (a Pixel ID and an access token) and the visitor's consent answer yes, every page SHALL load the Meta Pixel and send a page view. Otherwise no Meta script or request SHALL be made.

#### Scenario: the Pixel and consent
- **WHEN** the same page is opened by a consenting and a declining visitor
- **THEN** only the consenting visitor's browser requests Meta's script

Verified by: `tracking-consent.test.mts`

### Requirement: Tracking is set up and checked in Paid ads

An account manager SHALL set the Pixel ID, the access token, the test event code and which conversions are sent, on a Tracking tab in Paid ads. The tab SHALL show how many conversions were sent and how many failed in the last seven days, and the last error.

#### Scenario: the Tracking tab
- **WHEN** the tab is shown with nothing set, and with sends and a failure
- **THEN** it is inspected at 1280 and 390 wide, light and dark

Verified by: rendered screenshots of both states

### Requirement: A promotion shows what it brought

A promotion's results SHALL include the leads, applications and purchases Meta attributes to it, and the value of those purchases, beside spend, impressions, reach and clicks. Where the network's promotion capability says it supports a website goal, a promotion SHALL be able to aim at one of the selected conversions instead of engagement or reach.

#### Scenario: conversions in the results
- **WHEN** Meta's results for a promotion include lead and purchase actions
- **THEN** the promotion shows its leads, purchases and their value

Verified by: `social-promotion-db.test.mts` with the Meta mock returning those actions
