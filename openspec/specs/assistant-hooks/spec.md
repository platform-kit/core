# assistant-hooks

## Purpose
The rules an assistant meets when it works in the workspace: the hooks the repository ships and turns on, what each refuses, and how a site says what its production is.

## Requirements

### Requirement: The workspace ships its assistant hooks
The workspace SHALL ship a Claude Code settings file that turns on the documentation guard, the commit-message check, the limit on running the whole test suite, the split between framework and site work, and the production guard, and each hook it names SHALL be in the repository. No shipped hook or setting SHALL name a person, a site, a host or a project. A person's own hooks SHALL go in an ignored local settings file.

#### Scenario: a fresh clone
- **WHEN** someone clones the workspace and starts Claude Code in it
- **THEN** every hook the settings name is there, and nothing in them names anyone

Verified by: `packages/kit/build/claude-hooks.test.mts`, `packages/kit/build/site-boundary.test.mts`

### Requirement: Production is what a site says it is
The production guard SHALL refuse a call that names a host, pattern or command a site lists in its `.claude/production.json`, SHALL let a plain page read through for a host the site marks readable, and SHALL refuse the framework's own deploy with or without a list. A list that cannot be read SHALL refuse every call and name the file.

#### Scenario: a site lists its host
- **WHEN** a site lists its host as readable and an assistant reads a page of it, then posts to it
- **THEN** the read passes and the post is refused

#### Scenario: a broken list
- **WHEN** a site's list is not valid JSON
- **THEN** every call is refused, naming the file

Verified by: `packages/kit/build/claude-hooks.test.mts`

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
