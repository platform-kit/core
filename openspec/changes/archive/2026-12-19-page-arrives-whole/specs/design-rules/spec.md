## ADDED Requirements

### Requirement: A page arrives whole

A page's content and the footer under it SHALL fade in together as one thing, and no part of a page SHALL be drawn before the parts above it. Content that loads after the page SHALL hold its space with a placeholder of the same size, or wait with the rest of its section, so its arrival does not move the layout. A prerendered page that is already on screen SHALL NOT be faded in again when the app takes it over.

#### Scenario: A reader opens a page

- **WHEN** a reader navigates to any page
- **THEN** the page and its footer fade in together, and the footer is never visible before the content above it

#### Scenario: Recommendations take a moment

- **WHEN** a signed-in reader opens the content hub and the recommendations have not yet answered
- **THEN** a placeholder shelf of the same height stands in their place, and the recommended books fade into it without moving anything below

#### Scenario: The community home loads

- **WHEN** a member opens the community home
- **THEN** its cards and posts appear together once all have answered, or after 1.5 seconds at most, and the layout does not shift

#### Scenario: A prerendered page is taken over

- **WHEN** a guest opens a prerendered page and the app mounts over it
- **THEN** the page stays visible without fading out and in again, and the next page the guest opens fades in as usual

Verified by: `hydration.test.mts`
