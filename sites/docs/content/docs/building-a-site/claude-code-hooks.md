---
title: Claude Code hooks
description: The hooks the workspace turns on for an assistant working in it, what each refuses, and how to add your own.
order: 54
sources: [.claude/settings.json, .claude/hooks, packages/kit/build/claude-hooks.test.mts]
reviewed: 2026-12-20
---

## What the workspace turns on

The repository ships `.claude/settings.json` and the hooks it runs, in `.claude/hooks`. Claude Code reads them when it is started in the workspace, so an assistant working on the framework or on a site meets the same rules as everyone else.

| Hook                 | When it runs                                                                    | What it does                                                                                                                                                              |
| -------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs.mjs`           | after an edit, before a commit, at the end of a turn, at the start of a session | Names the documentation pages that describe a changed file, and refuses a commit while they disagree with the code. It runs `packages/kit/build/docs-check.mjs`.          |
| `commit-message.mjs` | at the end of a turn                                                            | A commit message handed over in a reply is run through the commit's own checks first.                                                                                     |
| `test-scope.mjs`     | before a shell command                                                          | Refuses a run of the whole test suite. One named test runs; `ALLOW_FULL_TEST_SUITE=1` in front of the command lets through a run the person asked for.                    |
| `openspec.mjs`       | on each message, before a write or a commit, and at the end of a turn           | A small edit is written straight away; a change waits for an approved OpenSpec change. Keeps the task list current, and checks a small edit against the specs. See below. |
| `no-production.mjs`  | before a shell command, a page fetch or a browser step                          | Refuses anything that would touch production.                                                                                                                             |

## How work goes through OpenSpec

Every request is a small edit or a change. A small edit is one specific change to what exists: a font size, a player that shows a progress bar, a label. A change is anything a team would plan first: a feature, a redesign, new data. A model reads the request once, before its first write, and decides. Some work is a change whatever the model says: more than five files changed since the message, a database schema, a new page or route, or a new module.

- **A small edit** is written straight away. At the end of the turn, a model reads its diff beside the requirements that name the files it touched, and names any requirement it made untrue. The turn does not end until the requirement is corrected, the edit is undone, or the edit is proposed as a change. The docs guard checks the documentation pages the same way.
- **A change** waits. The assistant writes its OpenSpec change (`openspec/changes/<name>/`) without asking, shows the proposal and stops. The person's reply approving it ("approved", "yes", "go") is the approval; a message asking for a change by name ("build the X change") approves it too. Writing under `openspec/` is never held.
- **A split.** When a change has work for the framework and for a site, its proposal has a `## Split` section, and the approval must name the split ("split approved"). A one-sided change has no split to approve.
- **The task list.** A turn that changed code under an approved change cannot end while its `tasks.md` is untouched. A change with every task ticked must be archived (`npx openspec archive <change> -y`) before the turn ends, and a commit is refused while its repository holds a finished change that is not archived.

Approvals are kept in each repository's `.git/openspec-approved.json`, so an approved change stays approved across sessions.

## Protecting a site's production

The production guard holds no address of its own. Each site lists what to protect in `.claude/production.json` in its own folder, and the guard reads the list of every site in the workspace:

```json
{
  "hosts": [{ "name": "example.com", "what": "the production site", "read": true }],
  "patterns": [{ "pattern": "example-project-id", "what": "the production database" }],
  "commands": [{ "pattern": "\\bhostctl\\s+deploy\\b", "what": "the host's deploy" }]
}
```

- **hosts**: a host and every address under it, in any call. With `"read": true` a plain read of a page goes through: a GET with no body, header, cookie or credentials, a page fetch, or opening the page in a browser.
- **patterns**: a regular expression refused in any call, such as a database project's id or a family of addresses.
- **commands**: a regular expression refused in shell commands, such as a hosting provider's command line or the name of a deploy credential.

The framework's own deploy command is refused whether or not a site lists anything. A list that cannot be read refuses every call until it is corrected, and the refusal names the file.

## Turning a hook off, and adding your own

Your own hooks and settings go in `.claude/settings.local.json`, which the repository ignores. Claude Code reads it beside the shared file and runs the hooks of both, so a person's or a site's own rules are added without changing what everyone else gets. To turn a shared hook off for yourself, run Claude Code with the shared settings left out (`--setting-sources user,local`) and copy into your local file the hooks you keep.

A change to a shared hook is a change to the framework: it is proposed, tested in `packages/kit/build/claude-hooks.test.mts` and described here.
