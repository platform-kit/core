# Tasks

## 1. Decide the approach

- [ ] 1.1 The maintainer chooses fresh history, paths removed, or history left (design, Options).

## 2. A whole-history check

- [ ] 2.1 `site-boundary --history` checks every commit's message, paths and added lines against each fetched site's names and compiled-content identifiers, less those the generic sites share; a test covers a fixture repository with a leaking commit.

## 3. Rewrite and verify

- [ ] 3.1 Build the chosen history in a scratch clone and fetch it in as a branch.
- [ ] 3.2 The whole-history check reports nothing on that branch, and its tip tree equals the current tip's.

## 4. Publish

- [ ] 4.1 The maintainer force-pushes the branch over the published one (`git push --force-with-lease=main origin <branch>:main`).
- [ ] 4.2 Contributors are told to re-clone.
