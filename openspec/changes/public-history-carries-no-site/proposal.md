# Proposal

## Why

PlatformKit's working tree is now kept free of any downstream site: the commit hooks refuse a fetched site's name, and a model reviews every kit commit for a site's content, motivation or site-only features. Its published history is not. Commits made while a site was developed inside this repository still carry that site's whole content (its books, store, companions, application and seed data), its name in messages and paths, and sample data taken from its catalogue. Anyone who clones PlatformKit receives all of it. The current requirement keeps historical records intact, which protects that content instead of the framework.

## What Changes

- **The published history carries no downstream site.** No commit's message, path or file names a fetched site or holds its content.
- **The history is rewritten once, on a branch, and checked before it is published.** The check runs every site's name and the titles, slugs, authors and offer names of its compiled content against every commit, and compares the rewritten tip with the current one.
- **The maintainer publishes it.** A force push replaces the published branch; nobody else rewrites published history. Existing clones must be cloned again.
- **The rule about historical records changes.** Archived changes and changelogs remain history, but history carries no site's content or name.
- **How the history is rewritten is decided before the work starts** (see design): a fresh single-commit history, the site's paths removed from every commit, or published history left as it is.

## Capabilities

### Modified Capabilities

- `site-repositories`: PlatformKit-owned material stays site-neutral, now including the published history.

## Impact

- A rewritten published branch: every commit id changes, open branches and clones must be rebased or re-cloned.
- `packages/kit/build/site-boundary.mts` gains a whole-history check used to verify the rewrite.
