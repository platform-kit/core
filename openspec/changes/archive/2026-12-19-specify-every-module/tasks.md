## Tasks

- [x] A spec for each module with none: library (articles, books, wiki, docs), coaching, staff-push, spaces, space-encryption, network, events, forms, funnels, emails, social-publishing, instrument, recommendations
- [x] Each requirement names the test that verifies it, and each named test exists
- [x] `openspec validate specify-every-module --strict` passes
- Moved to `framework-finish` (task 14): the eleven scenarios no test verifies yet, each given one:
    - coaching: chat outside a plan's window
    - staff-push: a purchase reaches an opted-in browser only
    - spaces: a purchase appears in its operations room
    - network: a suspended member cannot post
    - events: a full event takes no further "going"
    - funnels: a chat-prompt step on a chosen page
    - emails: every email the site sends has a compiled design
    - emails: an order confirmation names its lines and total
    - emails: a tracked click is recorded against its send
    - instrument: the app area has no chat tab with coaching off
    - recommendations: assessment results carry recommendations
- Moved to `framework-finish` (task 14): tests that cite a spec by a name this repository never had (`social-network`, `community-layouts`, `atproto-api`, `streamline-social-layout`) cite these specs instead
- [x] Archive, which brings the specs into `openspec/specs`. Every test the specs name was run first: the static ones in the workspace, the database ones on the test stack.
