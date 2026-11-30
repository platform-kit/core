## ADDED Requirements

### Requirement: A published post can be promoted where a network supports it

A network's adapter SHALL be able to declare promotion as a capability: what it can promote, checking a promotion, creating one from a published post, pausing and resuming it, and reading its results. The capability matrix SHALL refuse promotion on a network that does not declare it, before any call is made. Instagram SHALL support it through Meta's Marketing API.

#### Scenario: a network that cannot promote

- **WHEN** a promotion is asked of a network whose adapter does not declare promotion
- **THEN** it is refused by the capability matrix and nothing is called

### Requirement: A promotion is its own record

A promotion SHALL be recorded apart from the post it promotes: the post, the ad account, the budget and its currency, the start and end, the audience, its status, who created and approved it, each attempt, and the network's ids for what it made. Its spend, impressions, reach, clicks and actions SHALL be kept as snapshots in time.

#### Scenario: a promotion's results

- **WHEN** a promotion's results are collected
- **THEN** a snapshot is kept beside the promotion, and the post's own metrics are unchanged

### Requirement: Nothing is spent without a person and within limits

Promoting SHALL be a permission of its own. A promotion SHALL spend nothing until a person confirms the most it can spend. A site SHALL be able to set a cap per promotion and per day across promotions, and a promotion over either SHALL be refused. An account SHALL be able to require approval before a promotion starts. Nothing SHALL be promoted automatically.

#### Scenario: over the cap

- **WHEN** a promotion's budget would pass the site's cap per promotion or per day
- **THEN** it is refused, saying which cap

#### Scenario: not yet confirmed

- **WHEN** a promotion has not been confirmed with its most it can spend
- **THEN** nothing is sent to the network
