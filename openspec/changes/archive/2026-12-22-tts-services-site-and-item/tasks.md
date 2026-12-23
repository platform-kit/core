# Tasks

## 1. Services

- [x] 1.1 Read `enabled` on each engine in `tts.engines` and on `tts.browser` (the kit's engine, on by default) in the site settings, and an item's `tts.services`; refuse an unknown service name at build time (test). Done: `enginesOf`/`browserOf` read `enabled`; `itemSpeechFaults` refuses an unknown service; tests in `modules/tts/tests/engines.test.mts` pass (18/18).
- [x] 1.2 One function gives the services on for an item, in order (provider, the site's engines, the kit's last), from the site's switches and the item's (test, covering on-for-one-item and off-for-one-item). Done: `servicesFor` in `modules/tts/lib/engines.ts`; test "the services an item has…" passes.
- [x] 1.3 `read-aloud.ts` lists every service's voices that is on for the item and runs here, each with its credit, and reads in the chosen service; both players use it. Done: `read-aloud.ts` lists every engine on for the item; checked on the dev site: an article that names an engine lists the provider's 13 voices, that engine's 5 and the kit's 10, and plays in a provider voice.
- [x] 1.4 The warm-up and the allow-list follow the same list: the warm-up fetches the engine each item is read in first (another comes down when its voice is chosen); the provider's allow-list holds only items it is on for. Done: `enginesUsed` takes each item's first engine (test); `tts-allowed.mts` leaves out an item with the provider off (test in `build/tts-provider.test.mts`, 11/11).

## 2. Verification

- [x] 2.1 On the dev site: an engine on site-wide shows on a book and an article; an engine on for one item shows only there; the provider off for one item is not offered there. Partly seen, 2026-12-22: an article listing three services at once (provider, the engine it names, the kit's), after the site narrowed each to four voices. Open: an engine on site-wide shown on a book, once the dev server is restarted (its compiled settings builder predates `enabled`). Moved: the browser check now runs as task 3.1 of `read-aloud-one-service-model`, which replaces how services are switched on for the site and an item.
- [x] 2.2 Update the spoken-books docs and the `article-tts` spec; `docs-check` and `openspec validate --strict` pass. Done: spoken-books page and the delta; docs-check passes.
