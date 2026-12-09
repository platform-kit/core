# The desk keeps an answered conversation until it is resolved

## Why

The staff's desk in the community lists a support conversation only while the contact is waiting on a reply, or once it is resolved. The moment a member of staff answers, the conversation leaves both tabs, Waiting and Done, and stays gone until the contact writes again. From the community there is then no way back to a conversation the staff are still in the middle of.

## What changes

- The desk's first tab is **Open**: every conversation not finished with. The ones waiting on a reply come first, longest wait at the top, then the rest by their last line. The tab's number still counts only the waiting.
- The second tab, **Done**, is unchanged.
- An answered support conversation stays under Open until somebody resolves it; a contact's next line puts it back among the waiting.

## Non-goals

- The admin's support inbox and its filters: unchanged.
- Coaching, comments and Social queues: what they list is unchanged; their first tab is named Open as well.

## Impact

- `src/lib/desk/support.ts`: `rowsOf` keeps every thread.
- `theme/src/components/spaces/SpaceDesk.vue` and the `spaces` strings: `tab-waiting` becomes `tab-open`, "Open".
- `build/desk.test.mts`, the docs.
