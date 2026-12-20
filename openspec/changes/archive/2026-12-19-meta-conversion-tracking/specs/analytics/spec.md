# Spec Delta

## ADDED Requirements

### Requirement: Conversions are recorded where they happen

A sign-up, a sent lead form (a form its owner marks as a lead form, such as a contact form — and never a form that is not marked), a submitted application, a booking, a paid purchase and a started subscription SHALL each write one event to the site's own record, written server-side by the module that owns the record, once per record, and only while that module is on. Each SHALL carry the person, the record it came from and, for a purchase or subscription, its value and currency. Each SHALL count as a goal on the dashboard, beside sign-ups, purchases and memberships.

#### Scenario: a purchase
- **WHEN** a purchase is paid
- **THEN** exactly one purchase event exists for it, with its value and currency, even if the payment webhook arrives twice

Verified by: `conversion-events-db.test.mts` against the test stack

#### Scenario: only a lead form is a lead
- **WHEN** a form marked as a lead form is sent, and a form that is not one is finished
- **THEN** exactly one lead event exists, for the lead form's response, and none for the other

Verified by: `conversion-events-db.test.mts`

#### Scenario: a module off
- **WHEN** the sessions module is off
- **THEN** no booking event type is written or listed as a goal

Verified by: `conversion-events-db.test.mts`

### Requirement: Advertising match data is kept briefly and only with consent

For a visitor whose consent answer is yes, the site SHALL keep the Meta browser ids, the IP address and the browser's user agent, apart from the analytics record, only so a conversion can be matched. It SHALL delete them within seven days, or as soon as they are sent. The analytics record itself SHALL still never hold an IP address. Nothing SHALL be kept for a visitor whose answer is no.

#### Scenario: no consent, nothing kept
- **WHEN** a visitor who declined signs up
- **THEN** the sign-up event is recorded and no advertising match data exists for them

Verified by: `meta-conversions-db.test.mts`

#### Scenario: kept briefly
- **WHEN** match data is eight days old, or its conversion has been sent
- **THEN** it no longer exists

Verified by: `meta-conversions-db.test.mts`
