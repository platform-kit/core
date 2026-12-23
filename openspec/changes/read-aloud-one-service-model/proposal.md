# Read-aloud: one model for every service, one implementation for every player

## Why

Read-aloud still has two shapes and two copies:

- **Two copies of the in-browser recording.** The article player and the e-book reader each keep their own code for making, finding and continuing an in-browser engine's recording. A fix to one does not reach the other.
- **Two kinds of service.** A cloud provider is configured under `tts.provider` and in-browser engines under `tts.engines`, with different switches. A site can have only one cloud provider, and an item can't turn the provider on where it is off site-wide.
- **Voices can collide.** A voice is known only by its name, so two services that both have a voice called "anna" can't be told apart, and the wrong service could read. A site can't control the names a provider gives its voices.
- **The current speech models are being retired.** OpenAI shuts down `tts-1`, `tts-1-hd` and `gpt-4o-mini-tts` on January 6, 2027. Its replacement, `gpt-realtime-2.1-mini`, runs only on its Realtime API (a websocket session that streams raw audio), not on `/v1/audio/speech`. Many other providers keep the `/v1/audio/speech` shape.
- **Two ways to be on.** An engine counts as on site-wide by `enabled: true` or by being the site's default.

## What changes

- **One list of services.** Every read-aloud service, cloud or in-browser, is an entry under `tts.services`, each with its kind (`cloud` or `browser`), its voices, and one switch, `enabled`, for the whole site. The kit's own engine is a service too, on by default. A site may have several cloud services. `tts.default` names the service read first; it does not turn anything on. The current `tts.provider`, `tts.engines` and `tts.browser` settings keep working: the build reads them into the same list.
- **On for the site, on or off for one item.** An article or a book turns any service on or off for itself under `tts.services`, whatever the site-wide switch says.
- **Voices are told apart by their service, invisibly.** Inside the kit every voice is known as its service and its name together; the reader sees only the voice's label and its service's credit. Recordings, the browser's remembered choice, the allow-list and the speech function all use the pair.
- **One implementation.** One shared piece makes, finds, continues and joins a recording for any service, for a list of pages: an article is one page, a book many. The article player and the e-book reader only say which pages they read and show the player.
- **A cloud service names its connection and its model as settings.** `api: 'speech'` (the default) is the existing `/v1/audio/speech` shape, kept unchanged for every provider that offers it. `api: 'realtime'` is the new realtime connection: the function opens the session, asks for the text read word for word, collects the audio and stores it as a part like any other. The model is never written into the kit, so moving to a newer model is a settings change.
- **The copilot speaks through the same adapters.** Its speech function uses the same `speech` and `realtime` adapters and the same model setting, so it keeps working after the shutdown too.
- **The speech function serves any cloud service** the site has, each with its own key and adapter, and refuses a service or voice not on for the item.

## Impact

- `modules/tts` (the service list, voices, the speech function), `theme/src/lib/read-aloud.ts` (the one implementation), `ArticleTTS.vue` and `BookReader.vue` (reduced to their pages and the player), the build's settings check, the allow-list and the warm-up, the spoken-books docs and the `article-tts` spec; the copilot speech function and its docs.
- Recordings already made keep their names where a voice's name is unambiguous, so nothing a reader made is lost.

## Split

- **Framework (this change):** everything above.
- **A site:** moving its own settings to `tts.services` (optional; the old settings keep working) is the site's work, recorded in its repository. So is moving its own cloud service to `api: 'realtime'` with the new model, once that passes.
