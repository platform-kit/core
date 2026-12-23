# article-tts Specification

## Purpose
How an article or a book is read aloud: by the site's speech provider, made in parts on demand and shared once made, or by a voice running in the reader's browser, on one timeline in the site's audio player.

## Requirements

### Requirement: Per-article enablement

An article SHALL offer read-aloud of its body only when its frontmatter sets `tts: true`; the default is off and an article with `tts` unset shows no player and no generate offer.

#### Scenario: switch off

- **WHEN** an article's frontmatter has no `tts` field
- **THEN** its page shows no read-aloud player and no generate control
- **Verified by:** browser inspection of an article page

#### Scenario: switch on

- **WHEN** an article's frontmatter sets `tts: true`
- **THEN** its page shows the read-aloud player below the hero, beside the media block when one exists
- **Verified by:** browser inspection of an article page

### Requirement: The player

The read-aloud player SHALL be visually identical to the audio embed player (`AudioPlayerCard`): same play/pause button, time, speed, volume, and layout; its eyebrow, labels and accessible name come from the library strings (`reader.audio`).

#### Scenario: player chrome

- **WHEN** a reader opens an article with `tts: true` and a cached recording
- **THEN** the player matches the audio embed player's appearance at 1440px light and 390px dark
- **Verified by:** browser inspection of an article page

### Requirement: The waveform

The waveform SHALL show only when a cached recording exists for the article's body. When no recording exists, the player's timeline area shows no waveform and no seek bar.

#### Scenario: waveform present

- **WHEN** a cached recording exists for the article
- **THEN** the player draws the waveform
- **Verified by:** browser inspection of an article page

#### Scenario: waveform absent

- **WHEN** no cached recording exists for the article
- **THEN** the player shows no waveform
- **Verified by:** browser inspection of an article page

### Requirement: In-browser TTS

When no cached recording exists and `tts` is on, pressing play SHALL make the recording in the browser with the kit's own voice engine (the `tts` module's, the one the books use), show its progress in the player, cache it in the browser, share it to the audio bucket under `articles/<slug>/<hash>.mp3` when the reader is signed in (insert only), and play it. The recording SHALL be made in parts, each named by its own words and saved as its own file: a short opening part, then whole paragraphs. A paragraph longer than a part SHALL be cut between its sentences. Playback SHALL start as soon as the opening part is made and go on to each next part as it is finished. Once every part is made, the parts SHALL be joined into one file (mediabunny, whatever the parts' format) and kept and shared under the whole text's name. Pause SHALL work at every stage. A recording already saved whole SHALL still be found by the whole text's name and played. When the speech provider cannot be used for the reader (none is configured, it serves signed-in readers and the reader is a guest, or it failed in this browser within the last hour), the recording SHALL start being made as soon as the player loads, without waiting for play; pressing play then plays at once, or as soon as the opening part is made. The operating system's speech (`speechSynthesis`) SHALL never be used. A browser that cannot run the kit's engine and has no recording to play SHALL show no player.

#### Scenario: the kit's voice makes the recording

- **WHEN** a reader opens an article with `tts: true`, no recording, no provider that serves them, and a desktop browser that can run the kit's engine
- **THEN** pressing play makes the recording with the kit's engine, the player shows its progress, and the recording plays when it is made
- **Verified by:** browser inspection of an article page

#### Scenario: playback starts with the first part

- **WHEN** a reader presses play on a long article with no recording, in a browser that can run the kit's engine
- **THEN** playback starts once the opening part is made, without waiting for the rest, and moves on to each next part as it is finished
- **Verified by:** `packages/kit/modules/tts/tests/parts.test.mts` (the cut and what the player is handed at each stage) and browser inspection of a long article

#### Scenario: no provider to ask

- **WHEN** a reader opens an article with `tts: true`, no recording and no provider that serves them, in a desktop browser that can run the kit's engine
- **THEN** the recording starts being made when the page loads, and play starts it at once once the opening part is made
- **Verified by:** browser inspection of an article page (first part ready before play; play sounds within about a second)

#### Scenario: a recording saved whole

- **WHEN** a recording of the whole article is already in the browser's cache or the bucket
- **THEN** it plays as one file, and no parts are made
- **Verified by:** `packages/kit/modules/tts/tests/parts.test.mts` and browser inspection

#### Scenario: no engine, no recording

- **WHEN** the browser cannot run the kit's engine and no recording exists
- **THEN** the article shows no player, and the operating system's voice is never used
- **Verified by:** browser inspection of an article page at 390px

### Requirement: One timeline over the whole recording

The player SHALL show one timeline over the whole text, whether the recording is one file or in parts. Every part SHALL be on it from the start: a made part at its real length, a part not yet made at a length estimated from its words, replaced by its real length once made. The made parts SHALL show as waveform and the rest as a placeholder line. The reader SHALL be able to seek anywhere: into a made part, playback goes there at once; into a part not yet made, that part SHALL be made at once and playback SHALL start at the chosen point as soon as the part reaches it (heard while it is made, below) or, where the browser cannot play a part while it is made, at the same share of the part as soon as it exists. The kit's voice SHALL stop the part it is making at its next piece to do so (unless that part is on its last piece) and make it again later; the parts after the sought one SHALL follow in order, then the parts before it. The provider's request already out SHALL finish alongside. The stretch of the part being made SHALL move in a slow, low ripple, held still where the reader asks for reduced motion. The next made part SHALL be loaded while the current one plays, so parts follow without a gap. When the parts are replaced by the joined whole, playback SHALL carry on from the same point. The timeline SHALL be reachable by keyboard (left and right arrows step five seconds).

#### Scenario: seek into a part not yet made

- **WHEN** a reader seeks to a point in a long recording whose part is not made yet
- **THEN** that part is made next, the player shows it is being made, and playback starts at the chosen point once it is
- **Verified by:** `packages/kit/modules/tts/tests/parts.test.mts` (the timeline and the queue order) and browser inspection of a long article

#### Scenario: the whole length from the start

- **WHEN** a reader opens an article read aloud in parts, only some of them made
- **THEN** the player's time shows the whole article's length and the scrubber spans all of it
- **Verified by:** `packages/kit/modules/tts/tests/parts.test.mts` and browser inspection

#### Scenario: seek past the part being made

- **WHEN** the reader seeks into a part not yet made while another part is being made
- **THEN** the part being made is stopped (unless on its last piece), the sought part is made at once and plays from the chosen point, then the parts after it are made in order, then the parts before it, and the stretch being made ripples
- **Verified by:** `packages/kit/modules/tts/tests/parts.test.mts` and browser inspection

#### Scenario: parts joined

- **WHEN** the last part of a recording is made
- **THEN** the reader's browser joins the parts into one file as long as all of them and plays on from the same point; the kit's voice keeps and shares the whole under the whole text's name, and a provider recording's whole stays in that browser
- **Verified by:** `packages/kit/modules/tts/tests/join.test.mts` and browser inspection

### Requirement: A part heard while it is made

Where the browser can play audio as it arrives (Media Source Extensions for MP3), a part being made by an in-browser engine, the kit's or a site's, SHALL be heard while it is made: the player SHALL play the engine's encoded audio as it is written, at the reader's speed and volume, with the clock and the waveform moving. A point inside that part SHALL wait, paused, until the audio reaches it, then play from there; a part that ends short of the point (it ran shorter than the timeline estimated) SHALL be entered at the same share of it. When the part is saved, playback SHALL go on from the same point without a gap. A part that stops being made (a seek elsewhere, another voice, a failure) SHALL leave the player waiting at the same point for the saved part. The player SHALL stay up between one part and the next, so the reader's place is never lost. The recordings, their names, the browser's cache and the bucket SHALL be the same as for a part not heard while made. Where the browser cannot play audio as it arrives, the player SHALL wait for each saved part as before.

#### Scenario: sound before the part is finished

- **WHEN** a reader presses play on an item with no recording, read by an in-browser engine
- **THEN** sound starts once the engine's first piece is encoded, before the part is finished, and the saved part is byte for byte what was heard
- **Verified by:** `packages/kit/modules/tts/tests/live.test.mts` and browser inspection (a site engine, warm: sound 0.5 s after play; the kit's engine on a book chapter: 1.8 s)

#### Scenario: a point the audio has not reached

- **WHEN** the reader seeks into a part not made yet
- **THEN** the part is made at once, the player waits paused until the audio reaches the point, and plays from exactly there
- **Verified by:** browser inspection (the 47-minute article: 49.3 s into a part, played from 49.3 s; a book chapter while the engine was still downloading: played from the point, then on into the joined whole at the same point)

#### Scenario: no playback as it arrives

- **WHEN** the browser has no Media Source Extensions for MP3
- **THEN** the player waits for each saved part as before
- **Verified by:** browser inspection with `MediaSource` removed

### Requirement: Site engines warm up

The warm-up on the first page that is not the landing page SHALL fetch into the browser's cache the model files of the engines the site's content uses: every book's engine, and the engine of each article read aloud (its own, or else the site's). The content build SHALL write that list. The kit's own engine's files SHALL be fetched where the content uses it, or where the copilot or bots module is on (their voices use it); a site engine SHALL be fetched through its optional `prefetch()`. One engine SHALL be fetched at a time, while the browser has room: the engine the page is read in first, then the site's, then the others the content uses, and last the kit's where only a conversation speaks with it. When a reader starts a recording, another engine's download SHALL stop until the engine being read is ready, and a download of that engine's own files already under way SHALL be waited for, not started a second time; the player SHALL show the voice arriving. An engine with no `prefetch` SHALL be fetched when a reader first needs it. Nothing SHALL be built in the warm-up: no worker and no model session.

#### Scenario: a site engine's files before the reader asks

- **WHEN** a reader with an empty cache opens a page that is not the landing page, on a site whose content uses a site engine that has `prefetch`
- **THEN** that engine's model files are in the browser's cache before any read-aloud is pressed, and no worker is started
- **Verified by:** `packages/kit/modules/tts/tests/engines.test.mts` (the engines used) and browser inspection (all of the engine's files cached, byte for byte)

#### Scenario: the voice the page is read in comes first

- **WHEN** a reader opens an article read by a site engine while another engine's files are downloading
- **THEN** that download stops, the article's engine's files are fetched, and the stopped download is taken up again after
- **Verified by:** `packages/kit/modules/tts/tests/warmer.test.mts` and browser inspection of a production build

#### Scenario: play pressed while the voice is downloading

- **WHEN** a reader presses play before the voice's files have arrived
- **THEN** each file is fetched once, no other engine's files are fetched until the voice is ready, and the player shows the voice loading
- **Verified by:** `packages/kit/modules/tts/tests/warmer.test.mts` and browser inspection of a production build

### Requirement: Engine model files and voice clips in the site's bucket

A site engine MAY list its model files under `tts.engines.<key>.models`: `base` (an https address ending in `/`) and `files` (names under it). The deploy SHALL copy each file into the site's `models` bucket under `engines/<key>/<a hash of the base>/`, insert-only: a file already there is left alone, so a deploy after the first copies nothing. The development server SHALL do the same to the local stack only. The engine SHALL be handed its sources in order, the origin first and the site's copy only when the origin fails, so the site's bandwidth is spent only when the origin is down. A file cached from either source SHALL be kept under the origin's address. Every voice clip the site can be read in (the site's voice list, each engine's own voices, and the voices its content names, listed by the content build) SHALL be copied the same way, once and insert-only, into the bucket at `clips/<a hash of the clip's address>`, its extension kept; the browser SHALL fetch a clip from its own address first and from the copy only when that fails. The copy SHALL be the clip byte for byte, so a voice's recordings, named by the clip's content hash, are the same whichever source answered.

#### Scenario: the copy is made once

- **WHEN** a site deploys with an engine that lists model files
- **THEN** each file is copied from the origin into the bucket once, and a second deploy copies nothing
- **Verified by:** `packages/kit/modules/tts/tests/engines.test.mts` and the development server's copy to the local stack (all files present, identical to the origin's; a second run copied none)

#### Scenario: a voice clip's host is down

- **WHEN** a clip's own address does not answer while a reader's browser clones a voice
- **THEN** the clip comes from the site's copy, and the voice's recordings keep their names
- **Verified by:** `packages/kit/modules/tts/tests/engines.test.mts` (the copy's name, the sources in order, the clips listed from the site and its content, copied once and insert-only)

#### Scenario: the origin is down

- **WHEN** the origin does not answer while a reader's browser fetches the engine's files
- **THEN** every file comes from the site's bucket, and the engine reads from the cache as if they had come from the origin
- **Verified by:** browser inspection with the origin blocked

### Requirement: Optional provider speech

A site MAY configure an OpenAI-compatible content-speech provider with an endpoint, secret environment-variable name, model, default voice, and permitted voice keys. The browser SHALL never receive the secret. When configured, an enabled article SHALL be recorded by the provider for a reader it serves, part by part (the same parts as the kit's engine), each part asked of the provider-backed Edge Function from the one the reader is at; an unavailable, refused, or failed provider request SHALL fall back to the kit's engine at the same point without hiding the player, and a failure other than a refusal of the item's words SHALL be remembered in the browser for an hour. The provider's reason for a refusal SHALL go only to the function's log, never to the reader.

#### Scenario: configured provider

- **WHEN** an enabled article has no cached provider recording and its site config enables a content-speech provider
- **THEN** the player requests the provider-backed Edge Function before the kit's engine and plays the resulting cached MP3 when it succeeds
- **Verified by:** Edge Function test and browser inspection

#### Scenario: provider fallback

- **WHEN** the provider is unavailable, refuses (for example, out of credits), or has not been configured
- **THEN** the article remains playable through the kit's in-browser engine, the reader sees no provider error, and the provider secret is absent from page data and browser requests
- **Verified by:** Edge Function test and browser inspection

#### Scenario: authenticated-only provider

- **WHEN** the site marks its provider `authenticatedOnly` and a guest or crawler opens an enabled item with no cached provider recording
- **THEN** no provider request is made, the Edge Function rejects a direct anonymous request, and the kit's in-browser engine remains available
- **Verified by:** Edge Function test and browser inspection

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

### Requirement: Site speech engines

A site MAY add its own in-browser speech engines under `tts.engines.<key>`: `module` (a path in the site to a module whose default export makes the engine), and optionally `label`, `credit`, `clones` (its voices are made from audio clips), `voices`, `defaultVoice` and `files` (package files the engine loads at run time, served at `/_tts/<key>/<file name>` in development and copied into the build). The engine's module SHALL load its model, make a voice from a voice entry and, for an engine that clones, the clip's samples, and speak text as PCM in pieces, stopping when asked. The kit's own engine SHALL keep the key `supertonic`. The site's default in-browser engine SHALL be `tts.browser.engine`, and an article or a book MAY name its own engine under its `tts.browser.engine`. A name that is not a registered engine, or a voice list that the engine cannot speak, SHALL be refused when the site or its content is read. Where the named engine cannot run in this browser, fails to load, or has no voice to offer, the kit's own engine SHALL read the item with its own voices, with nothing shown to the reader. Recordings made by a site engine SHALL be named by the engine, the voice (for a cloned voice, its clip's content hash) and the words, so no engine's or clip's recordings are mixed with another's.

#### Scenario: an item names a site engine

- **WHEN** an article names a registered site engine and its voices, and this browser can run that engine
- **THEN** the article is read by that engine in the article's starting voice, signed in or not, and the provider is used only where the engine cannot run
- **Verified by:** `packages/kit/modules/tts/tests/engines.test.mts` and browser inspection signed in and as a guest

#### Scenario: the engine cannot run

- **WHEN** the named engine fails to load or is not supported in this browser
- **THEN** the kit's own engine reads the item with its own voices and no error is shown
- **Verified by:** `packages/kit/modules/tts/tests/engines.test.mts` and browser inspection

#### Scenario: an unknown engine

- **WHEN** the site or an item names an engine that is not registered, or a voice the engine does not speak
- **THEN** reading the site or building its content fails with a message naming the item and the setting
- **Verified by:** `packages/kit/build/tts-provider.test.mts`

### Requirement: Voice entries and clones

A voice in any list SHALL be either a name or an entry: `id`, and optionally `label`, `credit`, `sample` (an http(s) URL to an audio clip a cloning engine makes the voice from), `gender` (`female`, `male` or `neutral`) and `country` (a two-letter code, or a part of one such as `GB-SCT`). An item's entries SHALL be merged over the site's entries of the same id. A malformed entry, or the same id twice, SHALL be refused when read. A cloned voice SHALL be made from its clip, fetched once per page, and a changed clip SHALL make new recordings.

#### Scenario: a cloned voice

- **WHEN** a reader plays an article whose engine clones and whose starting voice has a sample clip
- **THEN** the clip is fetched, the voice is made from it, and the article is read in it
- **Verified by:** browser inspection of an article read by a site engine

#### Scenario: a malformed entry

- **WHEN** an entry has an unknown gender, a country that is not a code, or a sample that is not an http(s) URL
- **THEN** reading fails with a message naming the entry and the field
- **Verified by:** `packages/kit/modules/tts/tests/voices.test.mts`

### Requirement: The voice picker

The article player SHALL offer its voice list in a settings panel opened from a settings button stacked above the volume button, styled as the volume and speed buttons, so the list that is offered, and any change to it when the player falls back, is seen only by a reader who opens it. The panel SHALL close on Escape, on a click outside it and on the button, returning focus to the button. Each voice SHALL show, where its entry gives them, a country flag and a gender mark before its name, and its credit after the name as small, faint text from the strings ("by {credit}"); a list with no flags or no gender marks SHALL leave no empty space for them. The list SHALL be a keyboard-operable listbox whose options name the voice, its gender, its country and its credit to assistive technology, readable in light and dark themes. A list of more than five voices SHALL be one column, five rows tall with part of the next row showing, and SHALL scroll; it SHALL open with the chosen voice in view, and moving through it by keyboard SHALL keep the active voice in view without moving the page. A list of five or fewer SHALL show whole.

#### Scenario: many voices

- **WHEN** a reader opens the settings with ten voices on offer, the last of them chosen
- **THEN** the list is five rows tall, scrolled to the chosen voice, and Home and End move to the first and last voice within it
- **Verified by:** browser inspection of the article player and the e-book reader at 1440px and 390px, light and dark

#### Scenario: the settings panel

- **WHEN** a reader presses the settings button on the article player
- **THEN** the voice list opens beside the buttons with the chosen voice marked, and Escape closes it and returns focus to the button
- **Verified by:** browser inspection at 1440px light and dark and 390px dark

#### Scenario: marks and credit

- **WHEN** voices carry a country, a gender and a credit
- **THEN** each shows its flag, its gender mark and "by" its credit in small, faint text after its name
- **Verified by:** browser inspection

### Requirement: Provider adapters

A site MAY replace the provider's request with its own adapter, a module in its functions folder named by `tts.provider.adapter`, which receives the text, the voice, the model, the endpoint and the key and returns the audio's bytes and type. Without one the kit's OpenAI-compatible request SHALL be used. The function SHALL store each part with the type the adapter returns, and SHALL answer an adapter's refusal, an unreachable provider or empty audio as a provider failure.

#### Scenario: a site adapter

- **WHEN** a site names an adapter and a reader asks for a part
- **THEN** the adapter makes the audio and the part is stored with the adapter's type
- **Verified by:** `packages/kit/modules/tts/tests/tts-speak.test.mts`

### Requirement: A chapter is read whole

The e-book reader SHALL name a chapter's recording only from the chapter's whole text. A published book holds a preview of each chapter past its free ones; such a chapter SHALL be named when its text arrives for a reader who may open it, and SHALL NOT be recorded, found or played from its preview. A locked chapter SHALL show no player. A book that arrives cut shorter than the reader may open SHALL be asked for once more and then shown as a failure with its retry, never as the chapters' text.

#### Scenario: a reader with access opens a gated chapter

- **WHEN** a reader who may open the whole book opens a chapter past its free ones
- **THEN** the recording is of the whole chapter
- **Verified by:** `packages/kit/modules/tts/tests/parts.test.mts` (the naming) and browser inspection, 300 openings of one chapter

#### Scenario: a locked chapter

- **WHEN** a reader opens a chapter they may not read
- **THEN** there is no player and nothing is recorded from the preview
- **Verified by:** browser inspection, signed out

### Requirement: The e-book reader's listening settings

In the e-book reader the voice list and the playback speed SHALL be part of the reader's settings, after the type settings, shown only where the book can be heard (a ready-made recording, or a browser that can make one); the voice list only where there is more than one voice. The book's player SHALL then show no voice list or speed button of its own. The chosen speed SHALL apply at once to what is playing and be remembered in the browser. The site's footer SHALL be hidden while a book is being read, and shown again on its title page.

#### Scenario: listening settings

- **WHEN** a reader opens the reader settings in a book this browser can read aloud
- **THEN** Voice and Playback speed follow the type settings, and choosing 1.5× plays on at one and a half times speed
- **Verified by:** browser inspection at 1440px light and dark

#### Scenario: no footer while reading

- **WHEN** a reader begins reading a book
- **THEN** the site's footer is not shown, and it is shown on the book's title page
- **Verified by:** browser inspection

### Requirement: Provider recording cache

A provider recording SHALL be made one part per request. Each part SHALL be named by the model, the voice and its own words, stored as an MP3 under the public `audio` bucket, and inserted without replacement, so every voice a reader asks for is kept for every later reader and editing one paragraph re-records only its part. A request for an existing part SHALL return it without calling the provider; concurrent misses SHALL converge on the one inserted object. The function SHALL make only the part it is asked for and SHALL NOT read back or join other parts, so no request's cost grows with the item's length; the reader's browser joins the parts (mediabunny) once every part is made.

#### Scenario: no request joins

- **WHEN** the request for an item's last part is made
- **THEN** the function saves that part and answers with its URL only, reading nothing back and saving no whole
- **Verified by:** `packages/kit/modules/tts/tests/tts-speak.test.mts`

#### Scenario: recording shared by readers

- **WHEN** two readers ask for the same part, provider model, and voice
- **THEN** they receive the same cached recording and the provider is called at most once after the object exists
- **Verified by:** Edge Function test

#### Scenario: each voice kept

- **WHEN** readers ask for the same part in two voices, then again
- **THEN** the provider is called once per voice and both recordings stay
- **Verified by:** Edge Function test

### Requirement: Only the site's own words

The provider-backed Edge Function SHALL record only the site's own published words. The content build SHALL write, for every item with read-aloud on, the keys of its parts in order — hashes of each part's words, never the words, so a members-only item's text does not reach the public bucket — and a deploy, and the dev server when content is built again (local stack only), SHALL send each list to the audio bucket, replacing the one before. The function SHALL refuse, before calling the provider, any part whose key is not on its item's list, an item with no list, and a voice the site does not permit. Since each part is recorded once per voice, what the provider can be made to spend SHALL be bounded by the site's content times its voices.

#### Scenario: arbitrary text refused

- **WHEN** a request asks the function to speak text that is not a part of the named item, or names an item with no list
- **THEN** the function answers 403 and the provider is not called
- **Verified by:** Edge Function test and a request against the local stack

#### Scenario: the list follows the content

- **WHEN** an article with read-aloud on is edited and the content is built again
- **THEN** its list is the edited text's parts, the same keys the reader's browser computes
- **Verified by:** a comparison of the built list, the bucket's copy and the browser's cut on the local stack

### Requirement: Naming and caching

The recording SHALL be named by the hash of the article's speakable words (the same `hashInput` from `src/lib/speech.js` used by books), cached in the browser's Cache API under `/__audio/<hash>.mp3`, and a cached recording plays at once without regenerating.

#### Scenario: stable name

- **WHEN** two readers open the same article
- **THEN** both compute the same recording name and a recording made by one is reused by the other
- **Verified by:** `packages/kit/modules/tts/tests/speech.test.mts` — the name is stable across people

#### Scenario: cached recording plays at once

- **WHEN** a reader opens an article whose recording is in the cache
- **THEN** the player shows the waveform and plays without generating
- **Verified by:** browser inspection of an article page

### Requirement: Sharing

A finished recording SHALL be uploaded to the `audio` bucket under `audio/articles/<slug>/<hash>.mp3` when the reader is signed in (insert only, never replace), so another reader's browser can play it without generating.

#### Scenario: upload on finish

- **WHEN** a signed-in reader's browser finishes generating an article's recording
- **THEN** the recording is uploaded under its hash name and the bucket is not asked to replace an existing object
- **Verified by:** browser inspection and bucket contents

### Requirement: Words

The speakable text SHALL be produced by `speakable()` from `src/lib/speech.js` applied to the article's body markdown, and the player's visible words SHALL come from the library strings so a site can override them.

#### Scenario: speakable body

- **WHEN** an article's body contains markdown headings, links and emphasis
- **THEN** the text spoken is the speakable form of the body, not the raw markdown
- **Verified by:** `packages/kit/modules/tts/tests/speech.test.mts` and browser inspection

### Requirement: Services on for the site or for one item

Each read-aloud service SHALL have an on switch for the whole site: the provider's `tts.provider.enabled`, each site engine's `enabled` under `tts.engines`, and the kit's own engine's `tts.browser.enabled` (on unless set false). An article or a book MAY turn a service on or off for itself under `tts.services` (the provider only off: a site with no provider has none to turn on), by its key (`provider`, an engine's key, or the kit's own engine's); naming an engine under `tts.browser.engine` SHALL turn it on for that item and make it the item's first engine. A service name the site does not have SHALL be refused when the site is read. The services on for an item SHALL be, in order, the provider, the site's engines in the order the site lists them, and the kit's own engine last. The player SHALL offer the voices of every service on for the item that serves this reader and runs in this browser, each credited to its service, the provider's first. Unless the reader chose a voice, the provider SHALL read where it serves the reader, else the first engine on for the item that runs here. A site that sets none of these switches SHALL read each item in the same voice as before; its picker SHALL add the kit's own engine's voices where an item names another engine. An item that turns the provider off SHALL have no allow-list, so the speech function refuses it.

#### Scenario: an engine on for the whole site

- **WHEN** a site turns one of its engines on site-wide and a reader opens any article or book with read-aloud
- **THEN** that engine's voices are offered in the player beside the provider's and the other engines' that are on

#### Scenario: a service on or off for one item

- **WHEN** an item turns on an engine that is off site-wide, or turns off the provider
- **THEN** that item alone offers the engine's voices, or offers no provider voice and makes no provider request
- **Verified by:** a unit test of the services an item has, and browser inspection of an article and a book

### Requirement: One service model

Every read-aloud service, cloud or in-browser, SHALL be an entry in one list of the site's services, each with its kind, its voices and one switch for the whole site; the kit's own engine SHALL be one of them, on unless switched off. A site MAY have several cloud services. The service read first SHALL be named apart from the switches and SHALL NOT turn a service on. The earlier provider, engine and browser settings SHALL be read into the same list. An article or a book MAY turn any service on or off for itself. Inside the kit every voice SHALL be known by its service and its name together, in the picker, the reader's remembered choice, the recording's name, the allow-list and the speech function, and the reader SHALL see only the voice's label and its service's credit. One implementation SHALL make, find, continue and join a recording for any service over a list of pages, and every player SHALL use it.

#### Scenario: two services with a voice of the same name

- **WHEN** two services on for an item each have a voice with the same name
- **THEN** the picker shows both, each with its service's credit, and each reads in its own service

#### Scenario: an article and a book read the same way

- **WHEN** a reader plays an article and a book chapter with the same services on
- **THEN** both list the same voices and both are made, found and continued by the same implementation
- **Verified by:** unit tests of the service list and the voice pairs, and browser inspection of an article and a book

### Requirement: A cloud service names how it is reached and its model

A cloud service SHALL name how it is reached: an OpenAI-shaped speech endpoint (text in, an audio file out), the default, or OpenAI's Realtime API (a websocket session that streams raw audio). The model SHALL be the site's setting and SHALL NOT be fixed by the kit; a service configured before the model had to be named SHALL keep the model it had. A part made through the Realtime API SHALL be kept as every other part is, so the player joins it with the rest. The speech function SHALL serve every cloud service the site has, each with its own model, key and adapter, and SHALL refuse a service or a voice not on for the item before anything is spoken. The copilot's voice SHALL reach a service the same two ways, with the model a setting.

#### Scenario: one service on the speech endpoint, one on the Realtime API

- **WHEN** a site has a cloud service reached as `speech` and another reached as `realtime`, and a reader plays a part in each
- **THEN** the first is asked of the speech endpoint and the second of a Realtime session told to read the words as written, each with its own model and key, and both parts are kept and play
- **Verified by:** `modules/tts/tests/tts-speak.test.mts`, `modules/tts/tests/realtime.test.mts`, and one part made by the live service on the dev site

#### Scenario: a service off for the item

- **WHEN** an item turns a cloud service off for itself and a request asks that service for one of its parts
- **THEN** the speech function refuses it before calling the service
- **Verified by:** `modules/tts/tests/tts-speak.test.mts`

#### Scenario: the copilot on the Realtime API

- **WHEN** the copilot's speech is set to the Realtime API with a model named
- **THEN** its voice streams as PCM at the session's rate, and a session refused before any audio is answered as a refusal without the credential
- **Verified by:** `modules/copilot/tests/copilot.test.mts`
