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

### Requirement: No split without a site
With no site fetched into `sites/external`, the split hook SHALL hold no write and ask for no approval.

#### Scenario: the framework alone
- **WHEN** the workspace has no fetched site and a file is written
- **THEN** the write is not held

Verified by: `packages/kit/build/claude-hooks.test.mts`
