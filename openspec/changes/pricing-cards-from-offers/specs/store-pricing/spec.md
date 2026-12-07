# Spec Delta

## ADDED Requirements

### Requirement: A pricing card reads its offer

A Pricing rung that names an offer by `sku` SHALL take every word and price it does not write itself from that offer's file: the name from `title`, the line from `subtitle`, the lines from `features`, the button from `cta`, and the price from the offer's terms or else its `price` and `period`. A word the rung writes SHALL win over the offer's. A rung with `use: <name>` SHALL be the storefront's `rungs.<name>`, with the rung's own fields over it. The card SHALL derive no line from any other field of the offer; the kit SHALL ship no words for it.

#### Scenario: a page lists an offer by its sku alone

- **WHEN** a rung is `{ sku: group-coaching-monthly }` and the offer file has a title, subtitle, features and cta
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
