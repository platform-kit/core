# OpenSpec drives the work

## Why
The workspace has two approval processes: an OpenSpec plan, and a separate split approval the assistant hooks ask for before any write. They stack, so a person approves the same work twice, and a plan they asked for still waits for a second yes. Meanwhile nothing makes a large change go through OpenSpec, nothing keeps a plan's task list current as work goes on, and a small edit can leave a spec saying something no longer true.

## What Changes
- A major change cannot touch code until it has an OpenSpec change whose proposal the person approved. Writing the change's own files is always allowed.
- The split between framework and site work is part of that proposal. When a request touches both, the person approves the split explicitly, with the proposal, in one approval; a request that is plainly framework-only or site-only skips it.
- Whether a request is a major change is decided by a model reading it, with a backstop: more than five files, any database schema, a new page or route, or a new module always needs a change.
- While a change is active, a turn that changes its code and leaves its task list untouched cannot end until the list says what was done; a change whose tasks are all ticked must be archived before the next commit.
- A small, specific edit needs no change. At the end of its turn its diff is checked against the documentation and the specs, and the turn cannot end while either now says something untrue.
- The separate split approval is removed.

## Impact
Specs: assistant-hooks. Code: `.claude/hooks` (the split hook replaced, the docs guard extended), `.claude/settings.json`, `packages/kit/build/claude-hooks.test.mts`, the Claude Code hooks documentation page. The hooks are applied by the person, not the assistant, since they govern the assistant.
