# Spec Delta

## ADDED Requirements

### Requirement: An offer may be limited to one purchase per person

A product MAY be marked once per person. The server SHALL refuse a second purchase of such an
offer by an account that already holds a paid or suspended purchase of it, on every path that takes
money for it: a cart, the offer's own checkout and a paid session booking. A refunded purchase SHALL
NOT count. Buying it SHALL require a signed-in account, including where a guest may otherwise pay
for a session as they book it. A request for more than one of it at a time SHALL be refused. The
limit SHALL be read from the catalogue on the server, never from the request. A subscription SHALL
NOT be marked once per person, and the catalogue check SHALL refuse it, naming the file. An offer
not marked SHALL be bought exactly as before.

#### Scenario: the second purchase is refused

- **WHEN** a signed-in account that has already paid for a once-per-person offer starts its checkout again
- **THEN** the server refuses with the code `once`, and no checkout is opened

Verified by: `build/offer-once-checkout.test.mts` on the test stack (`platformkit test --e2e --run offer-once-checkout`)

#### Scenario: a refunded purchase does not use it up

- **WHEN** the account's only purchase of the offer has been refunded
- **THEN** the server does not refuse with `once`

Verified by: `build/offer-once-checkout.test.mts`

#### Scenario: a guest is asked to sign in

- **WHEN** someone not signed in starts a checkout for a once-per-person offer, or books it as a paid session as a guest
- **THEN** the server refuses with the code `signin`

Verified by: `build/offer-once-checkout.test.mts`

#### Scenario: one at a time

- **WHEN** a cart asks for two of a once-per-person offer
- **THEN** the server refuses with the code `once_quantity`

Verified by: `build/offer-once-checkout.test.mts`

#### Scenario: a subscription cannot be marked once

- **WHEN** a product file marks a subscription once per person
- **THEN** the catalogue check fails, naming the file and the field

Verified by: `build/offer-once.test.mts`

#### Scenario: an unmarked offer is unchanged

- **WHEN** a product does not declare once per person
- **THEN** its compiled catalogue record is the same as before the change

Verified by: `build/offer-once.test.mts`

#### Scenario: the checkout page says it has been used

- **WHEN** a signed-in reader who has bought a once-per-person offer opens its checkout page
- **THEN** the page shows the used state's heading and link in place of the ways to pay

Verified by: screenshots of the checkout page in the light and dark themes at 1280 and 390, read before reporting
