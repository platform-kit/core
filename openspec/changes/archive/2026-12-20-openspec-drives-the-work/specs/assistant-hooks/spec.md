## ADDED Requirements

### Requirement: A major change goes through OpenSpec
An assistant SHALL NOT write the code of a major change until an OpenSpec change for it exists and the person has approved its proposal. A request SHALL count as a major change when a model reading it says so, or when its work reaches more than five files, a database schema, a new page or route, or a new module. Writing an OpenSpec change's own files SHALL always be allowed.

#### Scenario: a large request
- **WHEN** a person asks for a new feature and the assistant starts writing its code
- **THEN** the write is refused until a change is proposed and approved

#### Scenario: a small edit
- **WHEN** a person asks for one font size to change
- **THEN** the edit is written without a change

Verified by: `packages/kit/build/claude-hooks.test.mts`

### Requirement: The split is approved with the proposal
When a request touches both the framework and a site, its proposal SHALL state the split and the person SHALL approve the split with it, in one approval. A request that is plainly one-sided SHALL need no split approval.

#### Scenario: a request for both
- **WHEN** a proposal splits work between the framework and a site
- **THEN** its code waits until the person approves the split with the proposal

Verified by: `packages/kit/build/claude-hooks.test.mts`

### Requirement: The task list keeps up with the work
A turn that changes the code of an active change SHALL NOT end while the change's task list is untouched, and a change whose tasks are all ticked SHALL be archived before the next commit.

#### Scenario: work without a tick
- **WHEN** a turn changes code under an active change and leaves its task list as it was
- **THEN** the turn is sent back to update the list

Verified by: `packages/kit/build/claude-hooks.test.mts`

### Requirement: A small edit is checked against the specs
At the end of a turn that made a small edit, its diff SHALL be checked against the documentation and the requirements it touches, and the turn SHALL NOT end while either now says something untrue.

#### Scenario: an edit that breaks a requirement
- **WHEN** an edit makes a requirement untrue
- **THEN** the turn names the requirement and does not end until it is corrected or the edit undone

Verified by: `packages/kit/build/claude-hooks.test.mts`

## REMOVED Requirements

### Requirement: No split without a site
**Reason**: the separate split approval is replaced by the split inside an OpenSpec proposal.
**Migration**: none; with no site fetched every request is framework-only and needs no split.
