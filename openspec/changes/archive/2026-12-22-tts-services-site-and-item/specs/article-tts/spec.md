## ADDED Requirements

### Requirement: Services on for the site or for one item

Each read-aloud service SHALL have an on switch for the whole site: the provider's `tts.provider.enabled`, each site engine's `enabled` under `tts.engines`, and the kit's own engine's `tts.browser.enabled` (on unless set false). An article or a book MAY turn a service on or off for itself under `tts.services` (the provider only off: a site with no provider has none to turn on), by its key (`provider`, an engine's key, or the kit's own engine's); naming an engine under `tts.browser.engine` SHALL turn it on for that item and make it the item's first engine. A service name the site does not have SHALL be refused when the site is read. The services on for an item SHALL be, in order, the provider, the site's engines in the order the site lists them, and the kit's own engine last. The player SHALL offer the voices of every service on for the item that serves this reader and runs in this browser, each credited to its service, the provider's first. Unless the reader chose a voice, the provider SHALL read where it serves the reader, else the first engine on for the item that runs here. A site that sets none of these switches SHALL read each item in the same voice as before; its picker SHALL add the kit's own engine's voices where an item names another engine. An item that turns the provider off SHALL have no allow-list, so the speech function refuses it.

#### Scenario: an engine on for the whole site

- **WHEN** a site turns one of its engines on site-wide and a reader opens any article or book with read-aloud
- **THEN** that engine's voices are offered in the player beside the provider's and the other engines' that are on

#### Scenario: a service on or off for one item

- **WHEN** an item turns on an engine that is off site-wide, or turns off the provider
- **THEN** that item alone offers the engine's voices, or offers no provider voice and makes no provider request
- **Verified by:** a unit test of the services an item has, and browser inspection of an article and a book
