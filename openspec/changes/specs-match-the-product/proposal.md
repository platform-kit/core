# Proposal

## Why

The main specifications are meant to say what PlatformKit does today, and they do not. 56 changes are finished but were never filed into them, so 138 requirements that the product meets are missing from the place a reader looks. Other changes list work as left that was done long ago, or that moved to another change. Whoever plans from these files plans from an old picture.

One of them hid a fault: a change's open steps said bug replays were still to be verified, and they had stopped working.

## What Changes

- **The open changes are settled one at a time**, with the maintainer, each against the code and not its tick boxes. Work that is done is ticked with its evidence, work that moved says where, and what does not work is fixed or written down as left.
- **The finished changes are filed** into the main specifications, oldest first, so a later change to the same requirement lands on the earlier one.
- **A check names a finished change that is not filed**, so the list cannot grow again unseen.

## Non-goals

- Building the features still open in other changes. A fault found while settling one is agreed on its own.
- Rewriting specifications that are right.

## Review focus

Whether each settled change says what the product really does, and whether filing the finished ones loses a later correction.

## Impact

- New specification: `specification-upkeep`.
- Surfaces: the files under `openspec/`, the kit's own test suite (the check), the contributor guide. No site is affected.
