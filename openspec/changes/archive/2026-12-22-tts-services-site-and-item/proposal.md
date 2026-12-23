# Read-aloud services: on for the whole site, or for one item

## Why

A site can have several read-aloud services: a cloud provider and in-browser engines, the kit's and its own. Today the provider is either on for everything or off, and only one in-browser engine reads an item: the item's where it names one, else the site's default. So a site can't offer its own engine's voices everywhere, and can't offer a service on one article or book without making it the only engine there. The voice picker only ever shows one engine's voices.

## What changes

- **Every service has an on switch for the whole site.** The provider already has `tts.provider.enabled`. Each in-browser engine in `tts.engines` gets `enabled` too, and so does the kit's own engine (`tts.browser.enabled`, on by default). A service that is on site-wide is offered on every article and book with read-aloud.
- **An item can turn services on or off for itself.** An article's or a book's `tts` names services to add or remove, for example `tts: { services: { pocket: true, provider: false } }`. An engine that is off site-wide can be on for one item, and any service the other way round.
- **The picker lists every service that is on for the item**, each voice with its service's credit: the provider's voices first, then each engine's voices in the order the site lists them, the kit's last. An engine this browser can't run is left out.
- **Who reads, in order:** the reader's own choice; otherwise the provider where it serves the reader; otherwise the first engine that is on and runs in this browser.
- The existing item settings (`tts.browser.engine`, the voice lists) keep working: naming an engine turns it on for that item and makes it the item's first engine.

## Impact

- `modules/tts` (the service list and the voice lists), `theme/src/lib/read-aloud.ts` (both players read through it), the build's settings check and allow-list, the warm-up (it fetches every engine that is on anywhere), the spoken-books docs and the `article-tts` spec.
- A site that sets nothing new reads every item in the same voice as before; where an item names its own engine, the picker now also lists the kit's voices.

## Split

- **Framework (this change):** the switches, the service list, the picker and who reads, in `modules/tts` and the shared read-aloud piece.
- **A site:** which services it turns on site-wide or for its own items is that site's own setting, recorded and verified in its own repository.
