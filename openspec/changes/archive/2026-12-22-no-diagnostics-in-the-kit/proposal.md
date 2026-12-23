# No diagnostics in the kit

## Why
Removing scored quizzes from the framework left their traces in the theme. The member area at `/app` is keyed `diagnostics` in the router and its page is called the diagnostics page; its tab host is called the results sheet; eight display parts ship in the theme that only a site's scored-test tabs use (score bar, step list and row, empty state, action card, raw block) or nothing uses (stat tile, watch note); the form runner, the coaching panels, chat and trophies sit in a folder named `instrument`; the router keeps one site's former addresses; and comments, docs, specs and tests talk about "the diagnostic". The framework should carry no diagnostics at all.

## What Changes
- **Removed from the kit:** the eight display parts above (the six a site uses move to that site; the two nothing uses are deleted), the router's `diagnostics` key and its former-address redirects, the "results sheet" and "diagnostic" naming in code, comments, strings, docs, specs, tests and the demo.
- **Renamed or moved, unchanged in behaviour:** the member area keeps its address `/app`, its tabs for trophies, coaching and chat, and the existing `app.tabs` and `app.shell` settings; its route key becomes `app` and its page `AppPage`. The form runner and its screens move to the forms components, the coaching, booking and provider panels to the coaching components, the member area's shell, tab host, page hero, chat and trophies to an `app` folder. The `instrument` folder goes.
- **Kept in the kit, as features any SaaS site needs:** forms and the forms admin, scoring of lesson and chapter quizzes, coaching, chat, trophies, bookings, the member area.

## Split
- **PlatformKit:** the removals, renames and moves above, their tests and docs.
- **A site that used them:** takes the six display parts it uses into its own code, follows the new import paths and route key, in a change of its own, released with this one.

## Impact
Specs: theme-contract, kit-extension-model, build-and-dev. Docs: the pages naming the diagnostics page, the results sheet or the `instrument` folder.
