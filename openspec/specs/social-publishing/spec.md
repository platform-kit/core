# Social publishing Specification

## Purpose

Social publishers can prepare posts for multiple networks, while each site administrator controls whether images carry the site's brand. This capability makes that branding consistent without modifying the publisher's uploaded originals.

## Requirements

### Requirement: Administrators configure the social publishing logo

An administrator SHALL be able to set, replace, and remove an image logo for social publishing, and choose whether it is required. The system SHALL reject a required setting when no logo is configured and SHALL restrict these changes to administrators.

#### Scenario: An administrator requires a configured logo

- **WHEN** an administrator uploads a valid logo and saves the required setting
- **THEN** the setting is available to social publishers and every later delivery uses that logo
- Verified by: `social-branding.test.mts`

#### Scenario: Required branding cannot be enabled without a logo

- **WHEN** an administrator tries to require branding without a configured logo
- **THEN** the change is refused and the previous setting remains unchanged
- Verified by: `social-branding.test.mts`

#### Scenario: A publisher cannot change the site logo

- **WHEN** a social publisher without administrator privileges tries to change the logo or required setting
- **THEN** the request is refused and the administrator's setting remains unchanged
- Verified by: `social-branding.test.mts`

### Requirement: Optional logo use is chosen per post

When a logo is configured but not required, the post editor SHALL offer an opt-in to include it on images. A new post SHALL default to opting out, and saving or rescheduling a post SHALL retain the publisher's choice. When branding is required, the editor SHALL show that it is required and SHALL NOT offer an opt-out.

#### Scenario: Optional branding is off by default and persists when selected

- **WHEN** a publisher creates a post with an optional logo, selects “Include logo on images,” and saves or schedules it
- **THEN** the choice is on when the post is reopened
- Verified by: `social-publishing.test.mts`

#### Scenario: Required branding cannot be opted out of

- **WHEN** a publisher edits a post while the site requires its configured logo
- **THEN** the editor communicates that the logo is required and does not offer a control to disable it
- Verified by: `social-publishing.test.mts`

### Requirement: Branded images are composed before network delivery

Before a scheduled post is sent to any social network, the system SHALL overlay the current configured logo on every image when branding is required, or when optional branding is enabled for that post. This SHALL apply to direct and managed delivery paths. The original uploaded media SHALL remain unchanged, and video attachments SHALL not be altered. If a requested overlay cannot be produced, the system SHALL fail that delivery rather than send an unbranded image.

#### Scenario: Required branding applies to every delivery image

- **WHEN** a scheduled post has one or more images and the site requires a configured logo
- **THEN** the image bytes passed to each network include the logo, regardless of the post's saved opt-in value
- Verified by: `social-branding.test.mts`

#### Scenario: Optional branding applies only when selected

- **WHEN** a scheduled post has images and branding is optional
- **THEN** the images include the logo only when the post's saved opt-in is on
- Verified by: `social-branding.test.mts`

#### Scenario: Branding does not alter source files or videos

- **WHEN** a post with an image and a video is delivered with branding enabled
- **THEN** only the delivered image is composited, the video is passed through unchanged, and the stored image remains unchanged
- Verified by: `social-branding.test.mts`

#### Scenario: A failed overlay never falls back to the original

- **WHEN** the configured logo or source image cannot be decoded for a requested overlay
- **THEN** the delivery is marked failed before any network receives the unbranded image
- Verified by: `social-branding.test.mts`

### Requirement: Accounts on eight networks

The `social-publishing` module SHALL connect accounts on X, Reddit, Threads, Bluesky, YouTube, TikTok, Instagram and LinkedIn, directly or through a managed route (Zernio, Post for Me, PostFast). Each provider's tokens SHALL be kept in Vault, never in a table a client reads.

#### Scenario: what each provider can do

- **WHEN** an operation is asked of a provider that does not support it
- **THEN** it is refused by the capability matrix before any call is made

Verified by: `build/social-capabilities.test.mts`, `build/social-provider-matrix.test.mts`, `modules/social-publishing/tests/social-security.test.mts`

### Requirement: Publishers act only within their permissions

Staff SHALL invite publishers with permissions per account. An account MAY require approval, and a post to it SHALL wait in a "Needs approval" queue.

#### Scenario: a publisher without permission

- **WHEN** a publisher posts to an account they have no permission on
- **THEN** it is refused

Verified by: `modules/social-publishing/tests/social-permissions.test.mts`, `modules/social-publishing/tests/social-admin.test.mts`

### Requirement: Scheduled posts are delivered and their outcome kept

A post SHALL be drafted with media and scheduled in a chosen time zone. Each delivery to each account SHALL be recorded with every attempt and its outcome. A failed post SHALL be retryable or markable as published, and a published one removable from the platform.

#### Scenario: a failed delivery

- **WHEN** a provider rejects a scheduled post
- **THEN** the attempt and its reason are recorded and the post can be retried

Verified by: `modules/social-publishing/tests/social-delivery.test.mts`, `modules/social-publishing/tests/social-outcome.test.mts`, `modules/social-publishing/tests/social-publishing.test.mts`

### Requirement: An inbox and keyword automations

Verified provider activity SHALL arrive in an inbox. Keyword automations SHALL reply publicly or by message, either reviewed first or sent automatically, with a history that can be reviewed, edited or discarded.

#### Scenario: a matching comment

- **WHEN** a comment matches an automation's keyword
- **THEN** a reply is generated for it, held for review or sent as the automation says, and recorded once

Verified by: `modules/social-publishing/tests/social-automation.test.mts`, `modules/social-publishing/tests/social-automation-db.test.mts` under `platformkit test --e2e`, `modules/social-publishing/tests/social-webhooks.test.mts`

### Requirement: Analytics per post and per account

The module SHALL collect each delivery's impressions, reach, engagement, clicks, views, likes, comments and shares, as snapshots in time.

#### Scenario: a metrics snapshot

- **WHEN** a provider's measurements are collected for a delivery
- **THEN** a snapshot is kept with only the measurements that provider supports

Verified by: `modules/social-publishing/tests/social-metrics.test.mts`, `modules/social-publishing/tests/social-metrics-db.test.mts` under `platformkit test --e2e`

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
