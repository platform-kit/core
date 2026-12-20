# Tasks

## 1. The gate
- [ ] 1.1 Classify each request (small edit or change; framework, site or both) on the person's message; verify with recorded examples of each kind
- [ ] 1.2 Hold a change's writes until an approved proposal names it; let `openspec/changes` writes and small edits through; verify in `claude-hooks.test.mts`
- [ ] 1.3 The backstop: five files, schema, a new page or route, a new module; verify each trips it
- [ ] 1.4 The split inside the proposal, approved with it; skipped when one-sided; verify both

## 2. Upkeep
- [ ] 2.1 End of turn: a changed code path under an active change with an untouched task list blocks; verify
- [ ] 2.2 A change with every task ticked blocks the turn and the commit until archived; verify

## 3. Small edits
- [ ] 3.1 End-of-turn spec check on the diff; verify it names a requirement a sample edit made untrue, and passes an edit that changes nothing a requirement says

## 4. Replace and document
- [ ] 4.1 Remove the split approval cycle from `boundary.mjs`; settings updated
- [ ] 4.2 The Claude Code hooks page and `AGENTS.md` say how work goes through OpenSpec
- [ ] 4.3 The person applies the hook changes and restarts; one change and one small edit run end to end
