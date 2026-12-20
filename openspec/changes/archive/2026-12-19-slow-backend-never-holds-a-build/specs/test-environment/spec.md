## ADDED Requirements

### Requirement: A deploy can be rehearsed on a failing connection

`platformkit rehearse --slow` SHALL run the rehearsal with the functions' data and the build reaching the run's own stack over a connection where each read of the rows takes three seconds and a call to a function is never answered. The rehearsal SHALL pass only when the build finishes.

#### Scenario: a build that would wait for ever

- **WHEN** a step waits on a function's answer
- **THEN** the rehearsal shows it, and no host is needed to find it

Verified by: `build/rehearse.test.mts`; `platformkit rehearse --slow`
