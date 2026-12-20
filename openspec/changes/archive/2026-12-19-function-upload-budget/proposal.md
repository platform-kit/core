# Proposal

## Why

A deploy from a host with no Docker, such as Render, bundles Edge Functions on Supabase's servers, which refuse a function over 5 MB with a 413 that names no function. `share-image` reached 4.65 MB of upload, measured as the Supabase CLI walks it, and the production deploy failed. Most of the excess was compiled artefacts it never reads: it imported `compiled.ts`, which carries the forms, the funnels and the email designs beside the catalog it needs.

## What Changes

- The compiled rows and their freshness move to `_shared/compiled-rows.ts`, which imports no artefact file. `compiled.ts` keeps its exports and behaviour; `compiled-catalog.ts` reads the catalog alone. `share-image` imports the catalog reader and drops to 3.89 MB.
- `build/function-uploads.mts` measures each function's upload the way the CLI decides it: one pattern over every file reached, comments and JSON included.
- The deploy refuses, before anything is uploaded, when a function exceeds the budget (4.4 MB, under the server's 5 MB), naming the function, its size and its largest files.
- `build/function-uploads.test.mts` pins the walk to the CLI's rules and holds every function of the site under test within the budget.

## Capabilities

### Modified Capabilities

- `edge-functions`: a function's upload has a budget, checked by the test lane and the deploy.

## Impact

`_shared/compiled.ts`, `_shared/compiled-rows.ts`, `_shared/compiled-catalog.ts`, `share-image`, `build/deploy.mts`, `build/function-uploads.mts`, `build/test.mts`, and the deploy docs.
