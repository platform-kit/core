# Tasks

## 1. One service model

- [x] 1.1 `tts.services` in the site settings: each service's kind, voices and `enabled`; `tts.default`; the old `tts.provider`, `tts.engines` and `tts.browser` read into the same list; unknown kinds and names refused (tests). Done: modules/tts/lib/services.ts readServices/publicTts; services.test.mts 10 pass (new and old shapes), tts-provider.test.mts 12 pass.
- [x] 1.2 Every voice known inside the kit by its service and its name; the picker shows the label and credit only; the browser's remembered choice keeps the pair; recordings keep their old names where a name is unambiguous (tests). Done: voiceKey/splitVoiceKey and VoiceEntry.name; VoicePicker shows the name; read-aloud.ts remembers per service with the old keys kept; recordings in voiceFolder (the old folder for `provider`); tts-speak.test.mts keeps a same-named voice of two services apart.
- [x] 1.3 An item turns any service on or off; the services on for an item come from one function (tests). Done: servicesFor in services.ts; item schema keeps `services` and `default` (velite.mts, collections.mts); services.test.mts.

## 2. One implementation

- [x] 2.1 The shared read-aloud piece makes, finds, continues and joins a recording for any service over a list of pages; `ArticleTTS.vue` and `BookReader.vue` keep only their pages and the player. Done: theme/src/lib/read-aloud.ts useReadAloud; ArticleTTS.vue and BookReader.vue call it; vue-tsc clean on these files.
- [x] 2.2 The speech function serves every cloud service the site has, each with its own key and adapter, and refuses a service or voice not on for the item (tests). Done: tts-speak handler.ts with services, keyOf and adapters; allow-lists per service (tts-allowed.mts); tts-speak.test.mts 17 pass.

- [x] 2.3 A realtime adapter beside the speech one: a cloud service with `api: 'realtime'` opens the session with its model and voice, reads the text word for word, and stores the audio as a part the player joins; `api: 'speech'` stays the default and unchanged (tests with a stand-in server for both). Done: _shared/speech.ts realtimeSpeech, tts-speak/realtime.ts to MP3; realtime.test.mts 3 pass on a stand-in socket; one live sample on the realtime model read and encoded to MP3, and its transcription matches the text word for word.
- [x] 2.4 The copilot speech function uses the same two adapters and the same `api` and model settings; its old settings keep working (tests). Done: copilot speech-proxy.ts on speechCall and realtimeSpeech, COPILOT_TTS_API; copilot.test.mts 203 pass, old settings unchanged.

## 3. Verification

- [ ] 3.1 On the dev site, signed in and out: an article and a book list every service on for them, each voice reads in its own service, one cloud service on `speech` and one on `realtime` both play, and two services with a voice of the same name each read in their own.
- [x] 3.2 Docs and spec updated; read-aloud tests, `docs-check` and `openspec validate --strict` pass; `platformkit rehearse` passes (the speech function changes). Done 2026-12-22: spoken-books, bots and environment-variables pages and .env.example updated; docs-check agrees (99 pages); openspec validate --strict valid; read-aloud, copilot and tts-provider tests pass; assembled-identical 4/4; platformkit rehearse on the demo site passed in 223s.
