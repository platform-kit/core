# tracking-consent Specification

## Purpose
A visitor's choice about third-party advertising tags: who is asked before anything loads, who can opt out, and how the rest of the site reads that choice so no advertising tag or server-side send happens against it.

## Requirements

### Requirement: Consent is asked or offered by region

The site SHALL decide a visitor's region from the host's country header when it has one, and otherwise from the browser's time zone. A visitor in an opt-in region (the European Economic Area, the United Kingdom and Switzerland), or one whose region cannot be told, SHALL see a banner with Accept and Decline as equal choices and a link to the privacy policy. No advertising tag SHALL load and no advertising data SHALL be sent for them until they accept. Every other visitor SHALL be treated as consenting until they opt out. Every page footer SHALL carry the link "Do not share my personal information", which opens a page where they can stop sharing or share again. A site SHALL be able to choose opt-in for everyone in its configuration. The banner and footer link SHALL appear only while a module that uses advertising tags is on and configured.

#### Scenario: an opt-in visitor
- **WHEN** a browser with the time zone Europe/Berlin and no country header opens the site
- **THEN** the banner shows, no Meta script or request is made, and after Accept the Pixel loads; after Decline nothing loads and the banner does not return on later pages

Verified by: `tracking-consent.test.mts`, a headless browser against the served demo, with requests to Meta's hosts recorded

#### Scenario: an opt-out visitor
- **WHEN** a browser with the time zone America/Los_Angeles opens the site
- **THEN** no banner shows, the footer has the opt-out link, and after "Don't share" no advertising tag loads on any later page

Verified by: `tracking-consent.test.mts`

#### Scenario: the banner, seen
- **WHEN** the banner and the opt-out page are shown
- **THEN** they are inspected at 1280 and 390 wide, light and dark, with Accept and Decline the same size and weight

Verified by: rendered screenshots of both states at both widths and themes

### Requirement: A browser's privacy signal is an opt-out

A browser that sends Global Privacy Control SHALL be treated as having opted out, wherever it is, and SHALL see that it has: the opt-out page says the browser's signal is being honoured.

#### Scenario: Global Privacy Control
- **WHEN** a browser with `navigator.globalPrivacyControl = true` and the time zone America/New_York opens the site
- **THEN** no advertising tag loads, and nothing is sent server-side for this visitor

Verified by: `tracking-consent.test.mts`

### Requirement: The choice is one answer the whole site reads

The choice SHALL be kept in the browser and, for a signed-in person, with their account, so a later server-side send can respect it. Every advertising tag and every server-side advertising send SHALL check this one answer. The answer is yes only when the person accepted, or is in an opt-out region and has not opted out and sends no privacy signal.

#### Scenario: a server-side send after an opt-out
- **WHEN** a signed-in person in an opt-out region opts out, then buys something
- **THEN** the purchase is recorded on the site and nothing about it is sent to Meta

Verified by: `meta-conversions-db.test.mts`
