# Design

## Context

A downstream site was developed inside this repository before sites were fetched into `sites/external/` from their own repositories. Its files were committed at the repository root (content, store, application code, seeds and probe files) and later moved out, and kit tests and docs borrowed its catalogue as sample data. The working tree no longer holds any of it; the history does. Replacing words in old commits removes the site's name but not its content: whole books and store listings remain in early blobs.

## Options (decision pending)

1. **Fresh history.** The published branch becomes one commit holding today's clean tree. Guaranteed clean and the simplest to verify; all earlier history and blame is gone.
2. **Remove the site's paths from every commit**, plus replace its name and catalogue terms throughout. Keeps most history; early commits of code that began as the site's may still carry traces of its subject, so the check may need further passes.
3. **Leave the published history.** The tree and all future commits are clean; the past stays public.

Recommended: option 1, unless the history is needed, in which case option 2 with the whole-history check as the gate.

## Verification

- A whole-history check (`site-boundary --history`) lists every commit whose message, path or added text matches a fetched site's terms: its names (as today) and the titles, slugs, authors and offer names of its compiled content, less anything the generic demo and docs sites also use. It must report nothing for the rewritten branch.
- The rewritten tip's tree is identical to the current tip's.
- The rewrite runs in a scratch clone and is fetched in as a branch; the published branch is replaced only by the maintainer's push.

## Risks

- Every commit id changes: anyone with a clone or an open branch re-clones or rebases.
- Caches of the old history (forks, mirrors, package registries that recorded commit ids) are outside this change.
