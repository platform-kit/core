# store-pricing Specification

## Purpose
Defines how a site sells named units of assistant usage through prepaid packs or provider-metered subscriptions.

## Requirements

### Requirement: An offer may be sold by the unit, and the site names the unit

An offer MAY declare a unit it is sold by — what the unit is called, and what one costs — and the
platform SHALL convert what something actually cost to serve into that unit by the declared rate.
The unit SHALL be the site's own word, never a model's token, a provider's name or a figure of what
the platform paid, so that changing which model answers SHALL NOT change what anybody is charged or
what any invoice says. An offer declaring no unit and no meter SHALL behave exactly as it does
today.

#### Scenario: the model changes and the price does not

- **WHEN** the model a bot uses is changed to one that costs twice as much per word
- **THEN** what a person is charged per unit is unchanged, and the site's own margin per unit falls

Verified by: `build/usage.test.mts`

#### Scenario: an offer with no unit

- **WHEN** an offer declares neither a unit nor a meter
- **THEN** it is pushed to Stripe and sold exactly as before, with no usage recorded against it

Verified by: `build/usage.test.mts`; `build/catalog.mjs --check` in `npm test`

#### Scenario: a rate that would lose money

- **WHEN** a site sets a unit price below what one unit has actually been costing to serve
- **THEN** the admin says so beside the field, with both figures, and still allows it

Verified by: screenshots of the pricing panel in both themes, read before reporting

### Requirement: Usage is sold either as a pack bought up front or as a meter billed in arrears

The platform SHALL support both: an offer bought once that grants a quantity of units, and a
subscription whose usage is reported to the payment provider and invoiced by it. A site SHALL
choose per offer, and both SHALL be expressible in the offer's own file with no code.

#### Scenario: a pack is bought

- **WHEN** somebody buys an offer that grants units
- **THEN** their balance rises by that quantity, once, and is theirs to spend against any bot billed to that offer

Verified by: `build/usage-db.test.mts` against a reset stack, through the mock checkout

#### Scenario: a metered subscription is used

- **WHEN** a subscriber on a metered offer uses units
- **THEN** the usage is reported to the provider against their subscription, and the provider's invoice is the sum of what was reported

Verified by: `build/usage.test.mts` against the Stripe mock — the events reported, and their sum compared with the usage rows

#### Scenario: a metered offer with no provider configured

- **WHEN** a site declares a metered offer and has no payment provider configured
- **THEN** the deploy refuses before it runs anything, naming the offer and the keys

Verified by: `build/deploy-checks.mjs --test`

#### Scenario: metered offers have isolated currencies and meter names

- **WHEN** two metered offers share one Stripe meter event name, or a metered offer is assigned a price in another currency
- **THEN** catalog compilation refuses the configuration before it can be sold

Verified by: `build/usage.test.mts`

### Requirement: Usage offers authorize access before provider work

A usage offer SHALL distinguish prepaid authorization from subscription-metered authorization.
Prepaid use SHALL require enough available units to cover an atomic reservation for the
invocation's bounded maximum. Metered use SHALL require a currently active subscription
associated with that same stable offer identity and SHALL be reported only under the offer's
declared meter and overage terms. An exhausted prepaid balance, an expired or unrelated
subscription, or an unbounded invocation without a further authorization boundary SHALL not
authorize paid provider work. Offers without usage settings SHALL retain their existing behavior.

#### Scenario: prepaid units do not cover the invocation

- **WHEN** a prepaid subject's remaining units are less than the invocation's maximum reservation and no active usage subscription authorizes it
- **THEN** the invocation is refused before provider work, and the balance is unchanged

Verified by: `build/usage-db.test.mts` and `build/usage.test.mts`

#### Scenario: an active matching subscription covers metered use

- **WHEN** a subject has an active subscription for the usage offer and the offer declares metered overage
- **THEN** work may proceed under that offer, including after its included allowance is used, and overage is attributed to its stable offer identity

Verified by: `build/usage-db.test.mts` and `build/usage.test.mts`

#### Scenario: the matching subscription is no longer active

- **WHEN** a subscription has expired or is not associated with the invocation's usage offer
- **THEN** it authorizes no new provider work, regardless of the client's claim about its status

Verified by: `build/usage-db.test.mts`

### Requirement: Automatic top-up is enabled by the site and controlled by the reader

A site MAY enable automatic top-up in its site configuration and SHALL make clear which
prepaid usage offers are eligible. Automatic top-up SHALL be off unless the site enables it
and the reader explicitly opts in. The reader SHALL choose an eligible pack, the balance
threshold that triggers a refill, and their own maximum automatic top-up spend per calendar
month. The site owner SHALL NOT set a per-reader spending cap. The reader SHALL be able to
change or disable their preference.

Before charging, the server SHALL verify the current site switch, the reader's opt-in and
remaining personal cap, the selected eligible offer, and the reader's explicit consent to
off-session use of a saved payment method. It SHALL use the declared offer's stable identity
and amount, create no more than one charge for a retryable top-up attempt, and grant units
only after Stripe confirms payment. Top-up SHALL not authorize provider work while payment
is declined, requires interactive authentication, or has not yet produced a recorded grant.

#### Scenario: the site has automatic top-up disabled

- **WHEN** a reader has previously opted in but the site disables automatic top-up
- **THEN** no automatic charge is attempted and the billable invocation is refused before provider work if the available balance cannot cover it

Verified by: `build/usage.test.mts` with the site switch off and a provider-call counter

#### Scenario: a reader's balance reaches their threshold

- **WHEN** the site enables automatic top-up, a reader has opted in with a saved payment method, the balance is at or below their threshold, and their personal monthly cap has room
- **THEN** the server charges one selected eligible pack off-session, records its confirmed grant once, and admits the invocation only if the resulting balance covers its bounded reservation

Verified by: `build/usage.test.mts` and `build/usage-db.test.mts` with the Stripe mock and a usage balance

#### Scenario: a reader reaches their personal monthly cap

- **WHEN** the next automatic top-up would exceed the reader's own monthly cap
- **THEN** no charge or grant is created and the invocation is refused before provider work; the site owner does not override or raise that cap

Verified by: `build/usage.test.mts` with repeated top-up attempts and a provider-call counter

#### Scenario: a top-up is retried or races with another invocation

- **WHEN** the same top-up attempt is retried, or concurrent invocations reach the low-balance threshold together
- **THEN** no duplicate charge or grant is created for that attempt, and no invocation proceeds without enough confirmed credits for its reservation

Verified by: `build/usage.test.mts` and concurrent cases in `build/usage-db.test.mts`

#### Scenario: payment is declined or requires authentication

- **WHEN** Stripe declines the off-session payment or requires the reader to authenticate it
- **THEN** no usage grant is written, the paid provider is not called, and the reader is told that payment action is needed

Verified by: `build/usage.test.mts` with declined and authentication-required payment fixtures

### Requirement: Readers manage usage outside chatbot conversations

The platform SHALL provide signed-in readers with balance, cross-operation usage history,
purchases, and automatic top-up preferences in the Usage section of `/billing`, independently
of any bot or conversation and showing only the reader's own usage. Assistant conversation-history
surfaces SHALL retain their conversation controls and SHALL NOT be replaced by usage statistics.
The former `/app/usage` address SHALL redirect to `/billing#usage`, preserving query parameters.

#### Scenario: a reader with usage from multiple operations checks their balance

- **WHEN** a reader opens `/billing#usage` or follows the former `/app/usage` address
- **THEN** they see their own balance and usage history across all billable operations, with no chatbot required

Verified by: `build/usage.test.mts` and the reader-page browser probe

#### Scenario: usage management is opened from an assistant conversation surface

- **WHEN** a reader follows a usage link from an assistant
- **THEN** the link opens `/billing#usage` while past conversations remain available in the assistant's history

Verified by: the reader-page browser probe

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

### Requirement: A pricing card reads its offer

A Pricing rung that names an offer by `sku` SHALL take every word and price it does not write itself from that offer's file: the name from `title`, the line from `subtitle`, the lines from `features`, the button from `cta`, and the price from the offer's terms or else its `price` and `period`. A word the rung writes SHALL win over the offer's. A rung with `use: <name>` SHALL be the storefront's `rungs.<name>`, with the rung's own fields over it. The card SHALL derive no line from any other field of the offer; the kit SHALL ship no words for it.

#### Scenario: a page lists an offer by its sku alone

- **WHEN** a rung is `{ sku: member-monthly }` and the offer file has a title, subtitle, features and cta
- **THEN** the card shows that title, subtitle, those lines in order and that button, with the offer's prices
- Verified by: `pricing-rungs.test.mts`

#### Scenario: an offer's words change in one place

- **WHEN** an offer's `features` are edited
- **THEN** every page whose rung names that sku shows the new lines with no page edited
- Verified by: `pricing-rungs.test.mts`

#### Scenario: a page writes its own words

- **WHEN** a rung names a sku and writes its own `tagline`
- **THEN** the card shows the rung's tagline and the offer's other words
- Verified by: `pricing-rungs.test.mts`

#### Scenario: a shared offer-less rung

- **WHEN** a rung is `{ use: free }` and the storefront holds `rungs.free`
- **THEN** the card is that plan; a missing name shows no card rather than an empty one
- Verified by: `pricing-rungs.test.mts`

#### Scenario: nothing is generated

- **WHEN** an offer has `chat-hours` and no feature mentioning it
- **THEN** the card shows no reply-time line
- Verified by: `pricing-rungs.test.mts`
