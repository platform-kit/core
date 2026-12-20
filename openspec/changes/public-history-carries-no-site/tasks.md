# Tasks

## 1. Decide the approach

- [x] 1.1 The maintainer chose to keep the history and rewrite every mention in it (messages, paths and file contents).

## 2. A whole-history check

- [ ] 2.1 `site-boundary --history` checks every commit's message, paths and added lines against each fetched site's names and compiled-content identifiers, less those the generic sites share; a test covers a fixture repository with a leaking commit.

## 3. Rewrite and verify

- [x] 3.1 Built in a scratch clone and put on the local `main`: the same commits, authors, dates and current files. A search of every message, path and file version for the site's name found none.
- [ ] 3.2 The whole-history check reports nothing on that branch, and its tip tree equals the current tip's.

## 4. Publish

- [ ] 4.1 The maintainer force-pushes the branch over the published one (`git push --force-with-lease=main origin <branch>:main`).
- [ ] 4.2 Contributors are told to re-clone.
