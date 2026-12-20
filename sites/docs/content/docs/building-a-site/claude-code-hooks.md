---
title: Claude Code hooks
description: The hooks the workspace turns on for an assistant working in it, what each refuses, and how to add your own.
order: 54
sources: [.claude/settings.json, .claude/hooks, packages/kit/build/claude-hooks.test.mts]
reviewed: 2026-12-20
---

## What the workspace turns on

The repository ships `.claude/settings.json` and the hooks it runs, in `.claude/hooks`. Claude Code reads them when it is started in the workspace, so an assistant working on the framework or on a site meets the same rules as everyone else.

| Hook                 | When it runs                                                                    | What it does                                                                                                                                                                                |
| -------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs.mjs`           | after an edit, before a commit, at the end of a turn, at the start of a session | Names the documentation pages that describe a changed file, and refuses a commit while they disagree with the code. It runs `packages/kit/build/docs-check.mjs`.                            |
| `commit-message.mjs` | at the end of a turn                                                            | A commit message handed over in a reply is run through the commit's own checks first.                                                                                                       |
| `test-scope.mjs`     | before a shell command                                                          | Refuses a run of the whole test suite. One named test runs; `ALLOW_FULL_TEST_SUITE=1` in front of the command lets through a run the person asked for.                                      |
| `boundary.mjs`       | on each message, and before a write                                             | With a site fetched into `sites/external`, work is split into framework and site parts and the person approves the split before anything is written. With no site fetched it holds nothing. |
| `no-production.mjs`  | before a shell command, a page fetch or a browser step                          | Refuses anything that would touch production.                                                                                                                                               |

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
