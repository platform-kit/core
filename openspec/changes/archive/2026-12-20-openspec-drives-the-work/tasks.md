# Tasks

## 1. The gate
- [x] 1.1 Classify each request (small edit or change; framework, site or both) on the person's message; verify with recorded examples of each kind — `.claude/hooks/openspec.mjs` reads the request once, before its first write (no cost for a question). Real model, four recorded requests: "make the h2 font bigger on the pricing page" and "make the audio player use a progress bar" → edit; "add gift cards to the store…" and "redesign the admin dashboard…" → change. Which side is decided by the paths written, not the model.
- [x] 1.2 Hold a change's writes until an approved proposal names it; let `openspec/changes` writes and small edits through; verify in `claude-hooks.test.mts` — "a change waits for an approved proposal", "its own OpenSpec files are always written", "the reply approving the proposal shown is the approval", "and opens the code", "a small edit is written without a change"
- [x] 1.3 The backstop: five files, schema, a new page or route, a new module; verify each trips it — four checks in `claude-hooks.test.mts` ("a schema file makes it a change" … "more than five files changed since the message")
- [x] 1.4 The split inside the proposal, approved with it; skipped when one-sided; verify both — "a proposal with a split is not approved by a plain yes", "it is approved when the split is named", "asking for a one-sided change by name approves it, with no split to approve"

## 2. Upkeep
- [x] 2.1 End of turn: a changed code path under an active change with an untouched task list blocks; verify — "a turn that wrote code and left the task list is sent back", "but only once, so it never loops", "a ticked list lets the turn end"
- [x] 2.2 A change with every task ticked blocks the turn and the commit until archived; verify — "a change with every task ticked is sent back to be archived", "and a commit waits until it is", "once archived, the commit goes"

## 3. Small edits
- [x] 3.1 End-of-turn spec check on the diff; verify it names a requirement a sample edit made untrue, and passes an edit that changes nothing a requirement says — "a small edit that makes a requirement untrue is named at the end of the turn", "an edit that leaves every requirement true ends the turn" (the model's answers are fixed in the test; requirements are chosen by the paths, file names and module names they mention)

## 4. Replace and document
- [x] 4.1 Remove the split approval cycle from `boundary.mjs`; settings updated — `boundary.mjs` deleted, its write detection moved into `openspec.mjs`; `.claude/settings.json` runs `openspec.mjs` on each message, before a write and at the end of a turn; `.husky/pre-commit` no longer reads `.git/claude-platformkit`
- [x] 4.2 The Claude Code hooks page and `AGENTS.md` say how work goes through OpenSpec — "How work goes through OpenSpec" on the Claude Code hooks page; `AGENTS.md` "Assistant hooks" and "Repository boundaries"; the pre-commit paragraph of "Several sites on one host". Docs check: 99 pages agree.
- [x] 4.3 The person applies the hook changes and restarts; one change and one small edit run end to end — applied with two fixes found in use (a flag such as `grep -ln` read as `ln`; a message may name several changes, and a go-ahead carries on the changes before it). A change: `typescript-throughout`, held until the person asked for it, then built, its tasks ticked, filed before its commit (cf2f16315). A small edit: the end-of-turn spec check with the real model named the requirement an edit made untrue, and let a harmless edit end the turn
