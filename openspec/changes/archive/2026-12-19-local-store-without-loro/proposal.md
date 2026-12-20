# The reader's state without Loro

## Why

Every page downloads Loro's WebAssembly, 3.2 MB, for every visitor. It is fetched once the page has loaded, so it
holds nothing up on screen, but it is most of what a page weighs, and a guest never uses what it does. The store
already answers every read and write from a plain JSON copy in `localStorage`; Loro is a second copy kept beside it,
whose one job is to merge a device's state with the account's copy in `user_docs`. That merge is one person's keys
from two places, and a time per key decides it as well.

## What changes

- `src/lib/store.ts` keeps the JSON copy as the only one, with the time each key last changed (a deletion keeps its
  time too, so it is not undone by an older copy).
- `src/lib/sync.ts` sends that JSON to `user_docs` and merges what comes back key by key, the later change winning:
  on sign-in, after a change, when the tab regains focus. A guest's state still survives their first sign-in.
- A `user_docs` row in Loro's format cannot be read without Loro and is set aside: the device's copy replaces it at
  the next push. Answers are rows in `answers` and are not affected.
- The `loro-crdt` package is removed, and the Loro snapshot a browser kept (`dl.loro`) is deleted on its next visit.
- The form and support embeds' light store keeps the same shape.

## Out of scope

The `answers` rows and their rebuild on sign-in (`src/lib/records.ts`) stay as they are.
