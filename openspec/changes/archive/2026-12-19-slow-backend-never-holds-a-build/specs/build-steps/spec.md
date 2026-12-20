## ADDED Requirements

### Requirement: The runner says how long a step took

After a step that took a second or more, the runner SHALL print its title and its time, in a build and a deploy. The dev server's runs SHALL print none.

#### Scenario: a slow step

- **WHEN** a step takes three minutes in a deploy
- **THEN** the log names the step and the three minutes

Verified by: the log of `platformkit rehearse`
