## MODIFIED Requirements

### Requirement: The theme's default strings are the kit's own words

Every group in the theme's and the modules' default strings SHALL be read by a kit source file, and SHALL name no site, product or site-specific concept. A group only a site's code reads SHALL live in that site's strings. A default SHALL be a plain label or instruction: it SHALL NOT sell, SHALL NOT state a policy (refunds, delivery times or places, reply times) and SHALL NOT say what a site's membership or editions include. Where a surface has room for such a line, its default SHALL be blank and the surface SHALL draw nothing for it.

#### Scenario: a group no kit file reads

- **WHEN** a default group is read by no file under `packages/kit`
- **THEN** the strings check fails and names the scope and the group

Verified by: `packages/kit/build/strings.test.mts`

#### Scenario: a store with no words of its own

- **WHEN** a site that overrides no string opens its store, a product and its bag
- **THEN** no line promises a refund, delivery or membership policy, and no blank line leaves a mark, a bullet or a gap

Verified by: the store home, a product and the bag rendered from the defaults alone at 1280 px light and 390 px dark
