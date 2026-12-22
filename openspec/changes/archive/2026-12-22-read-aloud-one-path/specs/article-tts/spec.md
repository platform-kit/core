## MODIFIED Requirements

### Requirement: Voice selection

Each read-aloud voice SHALL have its own list of voices and a starting voice. For the in-browser engine the site MAY name its list and default under `tts.browser` (`voices`, `defaultVoice`); unset, every voice the engine ships with is offered (`F1`–`F5`, `M1`–`M5`), starting in its default (`M5`), and a name the engine does not speak SHALL be refused when the site is read. For the provider the site SHALL declare every voice it permits and a default under `tts.provider`, as before. An article or a book MAY name, for either voice, a starting voice and its own list under `tts.provider` and `tts.browser` (`voice`, `voices`); an article's plain `tts.voice` and `tts.voices` SHALL keep meaning the provider's. Where an item names a list, that list SHALL be the only one offered and allowed for it, whatever the site's list holds (for the provider, any name the provider accepts); where it names none, the site's list SHALL be used. The starting voice SHALL be the item's where it is on the list, else the site's default where it is on the list, else the list's first.

Articles and books SHALL be read by the same rules, from one shared implementation. Where the provider serves the reader it SHALL read first, and the in-browser engine (the item's where it names one, else the site's, else the kit's) SHALL be the fallback. The article player and the e-book reader's settings SHALL then offer the provider's voices and, where this browser can run the engine, the engine's after them in the same list; choosing an engine voice SHALL read the item in it, and the choice SHALL be remembered in the browser until the reader chooses a provider voice. Otherwise they SHALL offer the list for the voice that is playing, when it holds more than one voice: the provider's while the provider plays for the reader (never for a reader the provider does not serve, never once the provider has failed), the in-browser engine's while that engine plays and this browser can run it. The engine's own voices SHALL be labelled plainly from the strings (Female 1–5, Male 1–5). Each recording SHALL be named by its voice as well as its words, so every voice is kept apart in the browser and in the audio bucket; the engine's default voice SHALL keep the names recordings had before a voice could be chosen. Choosing another voice while listening SHALL keep the reader's place: the part under the playhead is made in the new voice first, as for a seek, and playback goes on from there. A book's ready-made recording SHALL play only where it is in the chosen voice. The provider's Edge Function SHALL refuse a voice that is not on the item's list, or on the site's where the item names none, and SHALL speak only an article's or a book's own words. The reader's choice SHALL be remembered in the browser for each voice separately and used for the next item that offers it.

#### Scenario: a book chapter read by the provider

- **WHEN** a signed-in reader the provider serves plays a book chapter with no ready-made recording in the chosen voice
- **THEN** the chapter is made by the provider part by part and plays as an article does, and the reader's settings list the provider's voices before the engine's
- **Verified by:** browser inspection of a book chapter, signed in and signed out

#### Scenario: item-specific voice

- **WHEN** an article names a starting voice and its own list for a voice
- **THEN** that voice is selected first and the reader can choose only the voices on that list
- **Verified by:** `packages/kit/modules/tts/tests/voices.test.mts`, `packages/kit/build/tts-provider.test.mts` and browser inspection

#### Scenario: the in-browser engine's voices

- **WHEN** the in-browser engine plays and neither the site nor the item names a list
- **THEN** the player offers all ten of the engine's voices, labelled Female 1–5 and Male 1–5, starting in Male 5
- **Verified by:** `packages/kit/build/tts-provider.test.mts` and browser inspection of an article and a book

#### Scenario: another voice keeps the place

- **WHEN** the reader chooses another of the engine's voices while listening
- **THEN** playback waits at the same point, that point's part is made in the new voice first, and playback goes on from there; choosing the first voice again plays what is already made in it
- **Verified by:** browser inspection of an article and a book

#### Scenario: the item's own provider voices

- **WHEN** an article names provider voices of its own and a reader asks the function for a voice
- **THEN** a voice on the article's list is spoken even if the site's list lacks it, and a voice only on the site's list is refused
- **Verified by:** `packages/kit/modules/tts/tests/tts-speak.test.mts`

#### Scenario: no choice that does nothing

- **WHEN** the provider fails while a signed-in reader presses play, or the reader is one it does not serve
- **THEN** the provider's voices are not shown, and the in-browser engine plays with its own list
- **Verified by:** browser inspection of an article page with a provider that refuses

#### Scenario: the choice is remembered

- **WHEN** a reader chooses a voice on one article and opens another that offers it
- **THEN** that voice is selected, for the provider's and the in-browser engine's choices separately
- **Verified by:** browser inspection
