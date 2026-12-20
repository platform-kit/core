## The gate
On each message a model classifies the request: a small edit or a change, and framework, site or both. The record is kept per session. Before a write:
- a write under an `openspec/changes` folder (the framework's or a site's) always passes;
- a small edit passes, until the backstop trips: more than five files changed since the message, a schema file, a new page or route, or a new module folder. Then the request is a change;
- a change passes only when an active OpenSpec change names it and the person's approval of its proposal is recorded. Approval is a message from the person after the proposal was written ("approved", "yes", "go" …). When the request touches both sides the proposal carries a "Split" section, and the approval must name it ("split approved") unless the review finds it plainly one-sided.

## The checklist
At the end of a turn, for each active change whose code changed in the turn: its `tasks.md` must have changed too. When every task is ticked, the turn and the next commit are refused until `openspec archive` has filed it (`spec-upkeep.test.mts` already fails on such a change; this makes it block the work, not only the suite).

## Small edits
The docs guard already refuses a stale page. It gains a spec check: at the end of a turn with no active change, a model reads the turn's diff beside the requirements whose files or behaviour it touches, and names any requirement now untrue. The turn cannot end until the requirement is corrected or the change is undone.

## What goes
`boundary.mjs`'s propose-and-approve cycle. The commit-time checks that a framework commit names no site (`site-boundary`, `boundary-review`) stay.
