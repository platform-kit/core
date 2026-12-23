# Tasks

## 1. Decide the approach

- [x] 1.1 The maintainer chose to keep the history and rewrite every mention in it (messages, paths and file contents).

## 2. A whole-history check

- [x] 2.1 `site-boundary --history` checks every commit's message, paths and added lines against each fetched site's names and compiled-content identifiers, less those the generic sites share; a test covers a fixture repository with a leaking commit. — `contentTerms` and `checkHistory` in `build/site-boundary.mts`; it also leaves out what the kit's files hold today (the tree check's to judge), and counts as generic only the sites the kit tracks. `site-boundary.test.mts` covers a made-up repository whose one commit added a site's book title. Run on the history before this pass, it named 16 terms (book and offer titles, an author's name, a chapter title).

## 3. Rewrite and verify

- [x] 3.1 Built in a scratch clone and put on the local `main`: the same commits, authors, dates and current files. A search of every message, path and file version for the site's name found none.
- [x] 3.2 The whole-history check reports nothing on that branch, and its tip tree equals the current tip's. — A second pass was needed: the check found titles and names the first pass's word list missed. They were replaced in every commit (the tip first fixed by its own commits, so the tip tree stayed the same), and `--history` on the new local `main` reports nothing; 393 commits, the same authors, dates and subjects. Backup of the history before it: a mirror clone beside the workspace.

## 4. Publish

- [x] 4.1 The maintainer force-pushes the branch over the published one (`git push --force-with-lease=main origin <branch>:main`). Note (2026-12-22): the published main is the first pass, which the check still faults (39 hits in 11 commits); a third pass on 2026-12-22 replaced the two words left on the local branch, and `--history` on the local main reports nothing (403 commits, its tip tree the same). Push the local main, not the first pass. Done: the published main is the local main (origin/main and main the same commit); `site-boundary.mts --history origin/main` reports nothing over its 413 commits (2026-12-22).
- [x] 4.2 Contributors are told to re-clone. Done: no one to tell — the repository has one contributor, the maintainer, and no forks (GitHub, 2026-12-22).
