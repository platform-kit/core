# The workspace's Claude Code hooks

## Why
The hooks an assistant meets in the workspace lived in one site's folder and were linked in, so anyone else who opened the framework got none of them, and the ones that came with that site named its own hosts.

## What Changes
- The workspace ships its Claude Code settings and five hooks: the documentation guard, the commit-message check, the limit on running the whole test suite, the split between framework and site work, and the production guard.
- The production guard holds no address: each site lists what to protect in its own `.claude/production.json`.
- A person's own hooks go in an ignored local settings file.

## Impact
Specs: assistant-hooks (new). Code: `.claude/hooks`, `.claude/settings.json`, `.gitignore`, `packages/kit/build/claude-hooks.test.mts`.
