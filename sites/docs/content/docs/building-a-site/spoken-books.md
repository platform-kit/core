---
title: Spoken books
description: The text-to-speech pipeline — made locally, named by the text, stored in the bucket, generated in the browser where missing — and its rules.
order: 58
sources:
  [
    packages/kit/modules/tts/build/tts.mts,
    packages/kit/modules/tts/build,
    packages/kit/src/lib/speech.ts,
    packages/kit/src/lib/speech/,
    packages/kit/modules/tts/lib,
    packages/kit/theme/src/components/content/BookAudio.vue,
    packages/kit/theme/src/components/content/BookGenerate.vue,
    packages/kit/theme/src/components/content/ArticleTTS.vue,
    packages/kit/theme/src/components/content/VoicePicker.vue,
    packages/kit/theme/src/components/content/BookReader.vue,
    packages/kit/theme/src/components/media/AudioPlayerCard.vue,
    packages/kit/vite/index.mts,
    packages/kit/modules/tts/functions/tts-speak,
    packages/kit/build/site.mts,
    packages/kit/build/tts-allowed.mts,
    packages/kit/theme/src/lib/read-aloud.ts,
    packages/kit/supabase/functions/_shared/speech.ts,
    packages/kit/build/assemble.mts,
    packages/kit/supabase/schemas/15-library.sql,
  ]
reviewed: 2026-12-22
---

## The step

The deploy's side of it is a build step, `packages/kit/modules/tts/build/steps.mts`: phase `after`, module `tts`, `when` `TTS=1`, needing the service key and `SUPABASE_URL`, `git-lfs` on the path and the packages `onnxruntime-node` and `ffmpeg-static` — optional peers of the kit that a site with the module on names in its own `package.json`. `platformkit steps` shows it, `platformkit run tts` runs it alone, and the deploy checks ask for its needs only while `TTS=1`. See [the build steps](/content/docs/building-a-site/dev-build-and-deploy#the-build-steps).

## The script

`platformkit tts -- --book <slug>` (`--all`, `--chapter <title>`, `--summaries-only` / `--text-only`, `--dry`, `--local`, `--pull`, `--show`, `--workers N`, `--no-rebuild`) speaks every chapter of a book (none, for a book with `fullText: false`: its introduction and summaries only) and every chapter summary in its companion with **Supertonic 3** (Supertone; OpenRAIL-M weights, the archived project's final revision pinned by `modules/tts/build/setup.mjs`) on the CPU through onnxruntime-node — the engine code is the project's own Node example, vendored in `modules/tts/build/supertonic/`. No Python, no GPU, no API, no cost; about four times faster than real time per engine; `--workers` runs several. `TTS_VOICE` picks the voice (M5, the warm soft-spoken one made for audiobooks; F5 its counterpart), `TTS_STEPS`, `TTS_SPEED`, `TTS_THREADS`.

`worker.mjs` is one engine speaking one chapter: the text cut into pieces at sentence ends (`chunkText`, 300 characters), each spoken whole, joined with the engine's gap of silence between. **Nothing is ever trimmed**: the model speaks in blocks of about 70 ms, a piece ends a fraction of a block early rather than mid-word, and summing those paddings and cutting them off the end of a chapter is the bug that once ate the last words of long chapters. A recording's length is the samples it holds.

## The words and the names are one module

`lib/speech.js` — pure, no imports — is shared by the script and the browser: `ENGINE`, `INTRO_KEY`, `speakable` (markdown → speech: headings as sentences, capitals as words, dashes as pauses, years in pairs, numbers in words), `bookChapters` (the split the reader makes), `chapterSpeech`, `hashInput`. Every recording is named by sha1 of `hashInput` (engine, voice, settings, the exact words; 16 hex), so text that has not changed is never spoken twice and a chapter a browser speaks has the same name the script would give it. `speech.test.mts` reproduces every file name in every committed manifest from the books as they are. Never change how words are prepared in one place: change the module, and every existing name changes with it.

## The store, the bucket, LFS

The WAV is encoded as mono spoken word (ffmpeg, 128k) into the repository's store, `audio/books/<slug>/`: the MP3s as Git LFS objects, the manifest `index.json` (chapter title → the text's recording and the summary's; `__intro__` for the introduction) as a plain file. **Husky owns `core.hooksPath`, so Git LFS's own hooks are never installed: `.husky/pre-push` (and `post-checkout`, `post-merge`) hand off to `git lfs`** — without that pre-push a push sends pointers and not objects, and every clone fails to check out. The store is the copy of record; the public `audio` bucket is what readers are served from and is a sync target: after rendering, the script uploads only what the bucket lacks, fetching from LFS exactly the objects it needs (`GIT_LFS_SKIP_SMUDGE=1` on a deploy box). Every local run first pulls from the bucket whatever its manifests name that the store lacks. `TTS_COMMIT=1` makes a run that changed the store commit and push (`local` commits alone; a build box needs `TTS_GITHUB_TOKEN`). It commits as **platformkit tts** at a `platformkit.local` address — not as whoever happens to be logged in, so a recording committed by a build box reads as the build box; `TTS_COMMIT_NAME` and `TTS_COMMIT_EMAIL` override both. Each recording is uploaded the moment it is encoded and the manifest after it, never batched, so a cut-off run keeps what it finished.

Uploading needs `VITE_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. The deploy runs `--all` against production only with `TTS=1`, then mirrors the browser's weights into the public `models` bucket.

**The warm-up never runs under automation.** Fetching the weights is about four hundred megabytes, started quietly the first time somebody lands on a page that is not a landing page, so that a chapter can be spoken without a wait. A driven browser never asks to hear anything, so it is pure cost there — and not a quiet one: it keeps the network busy for minutes, so any check that waits for the network to settle waits for a download nobody wanted. `navigator.webdriver` switches it off, which covers Playwright, Puppeteer, Selenium and the build's own crawler alike.

## The in-browser voice

The same model runs on onnxruntime-web: a desktop browser reading a chapter with no recording is offered **Generate audiobook** (`BookGenerate.vue`): it speaks the current chapter first, mounts the player as soon as the chapter's first part is made, and goes on through every later chapter in the background; turning to a chapter mid-run moves it to the front. `IN_BROWSER_TTS=false` switches it off; it is never offered on a phone or tablet (`lib/tts/support.js`). The modules under `lib/tts/`: `weights.js` (the seven files, ~400 MB, fetched once into the Cache API — Hugging Face first, the `models` bucket as fallback — and prefetched quietly the first time a reader lands on a page that is not a landing page, where the site's content is read by the kit's engine or the copilot or bots module is on), `engine.js` (WebGPU when it works, WASM otherwise), `mp3.js` (a streaming lamejs encoder), `tts.worker.js`, `audiobook.js` (the queue and the cache; a finished chapter is put at `/__audio/<hash>.mp3`).

**A chapter is read whole, never from its preview.** A published book holds a preview of each chapter past its free ones, so the reader names a chapter's recording only once the chapter's text is in the browser (`nameRecordings`, `lib/parts.ts`): a gated chapter is named when its text arrives for a reader who may open it, and a locked one has no player.

**A long text is recorded in parts, and plays from the first.** A page hands the queue its whole text (`recordingOf` in `lib/audiobook.ts`: a chapter, an article) and it is cut by `recordingParts` (`lib/chunks.ts`): a short opening part (the first sentences, up to 400 characters) and then whole paragraphs, cut only between paragraphs: the second up to 1,200 characters, so it is made while the opening plays, and the rest up to 2,400. Each part is its own job, named by its own words (`hashText`), cached and shared like any recording. The player (`BookAudio.vue`, given `parts` and `more`) starts the first part as soon as it exists and goes on to each next part as it is finished, waiting at the end of what is made until more is; pause works throughout. A part takes less time to make than to hear, so after the opening part the making stays ahead. A recording saved whole — by the script, or by a browser before parts existed — is still found by the whole text's name and played as one file. **Nothing waits for play that need not.** The warm-up only downloads the weights; building the engine from them (`warm()` in `lib/audiobook.ts`: the worker, four sessions, a test sentence) is done as soon as a book chapter with no recording is open, so Generate waits only for the opening part. An article whose provider cannot be used for the reader starts making its recording the moment its player loads. What the player is handed at each stage is `playbackOf` in `lib/parts.ts`, pinned by `modules/tts/tests/parts.test.mts`.

**The same worker also speaks for the assistant, and a conversation asks the opposite of a chapter.**
A chapter is made before anybody presses play, so it is packed into long pieces at full quality and
handed over once, finished. Somebody talking to an assistant is waiting, so `{ type: 'speak', live:
true }` makes the worker post **each piece the moment it exists** (`{ type: 'piece', pcm, rate }`,
float samples the page queues straight into its audio graph), cut for a fast start rather than for
throughput, and gives the opening piece a cheaper step count — see _Speaking to one_ under Bots for
the measurements that chose the numbers. `engine.call` takes `cut` and `stepsAt` for it.

The model ships **ten voice styles** (F1–F5, M1–M5) and reads **thirty-one languages**. Only the
style in use is fetched: each is 290 KB beside a 400 MB model, so there is no reason to download
the other nine until somebody picks one, and every reason not to, since most readers never will.
A chosen one is cached like any other weight and paid for once.

**None of that touches a chapter.** Without `live` the worker packs with `chunkText` at 300
characters, speaks every piece at the engine's own steps, and posts one finished mp3 — and it must,
because **a recording's name is a hash of the engine's settings**: a default changed here would
quietly rename every file in the store and the next run would speak the whole library again.
`packages/kit/modules/tts/tests/speech.test.mts` reproduces every committed name and is what holds that.

**The bucket fills as people read.** Before a chapter is made in a browser, the bucket is asked for its whole name and its opening part's, and for each later part as it comes up (a HEAD, once per name): a recording any reader has already made plays at once. A chapter a **signed-in** reader's browser finishes is uploaded to the same place with its metadata; guests generate for themselves only. The policy lets the authenticated role insert under exactly that name shape and nothing else — never update, never delete — so a name once taken is never replaced by a reader. The script's `adoptFromBucket` makes recordings named for a whole chapter the copy of record on the next local run; parts a browser made are not adopted. The reader never writes a manifest; the script owns it.

## The player

velite reads each book's manifest into the book as `audio` (title → `{ full, summary }` urls); `BookReader.vue` mounts `BookAudio.vue` (play/pause, time and a waveform drawn on a canvas from the decoded audio) above the chapter bar where a recording exists for the chapter and mode. No manifest, no recording, no player. The voice and the playback speed are in the reader's settings, after the type settings, where the book can be heard (the voice only where there is a choice); the speed applies at once and is remembered (`pk-tts-rate`). The site's footer is hidden while a book is being read.

`BookAudio.vue` shows **one timeline over the whole text**, whether the recording is one file or in parts (`timelineOf`, `lib/parts.ts`). Every part is on it from the start: a made part at its real length, the rest at a length estimated from their words (fourteen and a half characters a second until made parts give the recording's own pace). Made parts draw as waveform, the rest as a dotted line, and the part being made as low bars in a slow ripple (held still under reduced motion). Seeking anywhere goes there. A part not made yet is made at once (`needPart`): the part the kit's voice is on is stopped at its next piece and queued again (`interrupts`; a part on its last piece is let finish), and the queue becomes the sought part, the parts after it, then the parts before it (`fromPart`); the provider's request already out finishes alongside. Playback starts at the chosen point as soon as the part reaches it (below), or, in a browser that cannot play a part while it is made, at the same share of the part once it exists. Two audio elements play it, the next made part loaded while the current one plays, so parts follow without a gap. Arrow keys step five seconds.

**A part is heard while it is made.** Each in-browser engine, the kit's and a site's, hands over its MP3 as it is written (`Mp3Writer.take()`, `src/lib/mp3.ts`; the workers post `bytes` when asked to stream), and the player plays the part being made from that feed through Media Source Extensions (`lib/live.ts`, `LiveHub` and `playLive`; the `stream` prop of `BookAudio.vue`), at the reader's speed and volume, the clock and the waveform moving. Sound starts with the engine's first piece, not when the part is finished. A point inside that part waits, paused, until the audio reaches it; a part that ends short of the point is entered at the same share of it. When the part is saved the element plays the feed to its end and goes on to the next part, so there is no gap; the saved file is byte for byte what was heard, named, cached and shared as before. A part that stops being made (a seek elsewhere, another voice, a failure) leaves the player waiting at the same point for the saved part, and the book reader keeps the player up meanwhile so the place is never lost. A browser without Media Source Extensions for MP3 waits for each saved part.

Once every part of a recording is made, the parts are **joined into one file** with mediabunny in the reader's browser (`modules/tts/lib/join-parts.ts`, loaded through `lib/join.ts`; the speech function never joins, so no request's cost grows with an item's length): parts that share a codec are copied packet by packet, timestamps run on; parts that differ are decoded and encoded again as AAC in MP4 where the browser can. The kit voice's whole is kept under the whole text's name, which the player prefers, and shared to the bucket like a part; a provider recording's whole stays in the browser that joined it, since readers cannot write to the provider's files. The player carries on from the same point when it arrives.

## Articles read aloud

An article turns read-aloud on in its frontmatter: `tts: true`, or an object naming its voices (below). The player is the audio embed's card (`ArticleTTS.vue` mounting `BookAudio.vue` with `variant="article"`). What it plays, in order:

The words are cut into parts (`recordingParts`, `lib/chunks.ts`: a short opening part, then whole paragraphs up to 2,400 characters, a longer paragraph cut between its sentences), the same for either voice.

1. **A recording already made.** The provider's, for the chosen voice: its whole, else its parts, at `audio/provider/articles/<slug>/<voice>/<name>.mp3` (names in `functions/tts-speak/names.ts`: model, voice and the part's words, or the parts' keys for the whole); else one a browser made with the kit's voice, from this browser's cache or the bucket's `audio/articles/<slug>/<hash>.mp3` (named like a chapter, by `hashText`).
2. **The speech provider's,** when play is pressed and the provider serves the reader: one part per request to `tts-speak`, from the part the reader is at, each saved insert-only (two readers asking at once get the same file, and every voice asked for is kept). Each request makes only its own part; the reader's browser joins the parts once every one is made. It answers with the file's path, not an address: its own address for the bucket is the stack's inside one (`http://kong:8000` on a local stack), which no browser loads, so the player puts the site's public address in front.
3. **The kit's own voice,** in the browser, when there is no provider, the provider fails for any reason (remembered in this browser for an hour, so a dead provider is not asked on every page), or the reader is a guest of a signed-in-only provider. Where that is known before play, the recording starts being made as soon as the player loads: the same Supertonic engine as the books (`lib/audiobook.ts`, `startRecording(slug, rec, '', 'articles')`), recorded in parts that play as they are finished, its progress shown in the card, cached here and shared to the bucket when the reader is signed in (the bucket's insert policy in `15-library.sql` admits `books/` and `articles/`).

### Voices

Each voice has its own list and starting voice (`voiceListFor`, `itemVoices`, `modules/tts/lib/voices.ts`). The in-browser engine ships ten voices, `F1`–`F5` and `M1`–`M5`, labelled Female 1–5 and Male 1–5 from the strings (`reader.audio.voice-female`, `voice-male`); a site may narrow them and pick its default under `tts.services.supertonic` (or, as before, `tts.browser`), and a name the engine does not speak is refused when the site is read (`publicTts`). A cloud service's are its own `voices`.

An article or a book names its own, for either voice:

```yaml
tts:
  provider: { voice: marin, voices: [marin, cedar] } # any names the provider accepts
  browser: { voice: F2, voices: [F2, M1] } # the engine's own
```

An item's list is the only one offered and allowed for it, whatever the site's holds; with none, the site's; with none there either, the engine's ten. The starting voice is the item's where it is on the list, else the site's default, else the list's first. An article's plain `tts.voice` and `tts.voices` are the provider's, as before.

**One list of services** (`modules/tts/lib/services.ts`). Every read-aloud service, cloud or in-browser, is an entry under `tts.services`: its `kind` (`cloud`, a speech API the site has a key for, or `browser`, an engine in the reader's browser), its voices, and one switch for the whole site, `enabled`, on unless it says `false`. The kit's own engine is the service `supertonic`, on unless switched off. A site may have several cloud services. `tts.default` names the one read first; it turns nothing on.

```js
tts: {
  default: 'openai',
  services: {
    openai: { kind: 'cloud', api: 'realtime', model: 'a-model', voices: [...], defaultVoice: 'marin', credit: 'OpenAI' },
    other:  { kind: 'cloud', api: 'speech', endpoint: 'https://speech.example.com/v1', apiKeyEnv: 'OTHER_KEY', model: 'm', voices: [...], enabled: false },
    pocket: { kind: 'browser', module: './src/tts/pocket.ts', voices: [...] },
    supertonic: { voices: ['M5', 'M1', 'F1', 'F2'], defaultVoice: 'M5' },
  },
},
```

The settings of before keep working, read into the same list by `readServices` and nowhere else: `tts.provider` is the cloud service `provider` (read first), `tts.engines` the browser ones (each on where it said `enabled: true` or was `tts.browser.engine`), and `tts.browser` the kit engine's switch and the site's voices for the engine it named. `publicTts` gives the browser each service's kind, switch, voices and, for a cloud one, its model and api, never its address or its key's name; `cloudServers` gives the speech function every cloud service, on or off site-wide, with both.

**On for the site, on or off for one item** (`servicesFor`). An article or a book turns any service on or off for itself under `tts.services`, names the one it is read in first under `tts.default` (on for it, whatever the site says), and names its own voices for any service under that service's key, as `tts.provider` and `tts.browser` always were:

```yaml
tts:
  services: { pocket: true, other: false }
  default: pocket
  openai: { voice: cedar, voices: [cedar, marin] }
```

In order: the item's own first, the site's default, then the site's order; an engine an item names under `tts.browser.engine` reads before the site's engines and after its cloud services. A service, a switch or a voice the site does not have is refused when the content is built (`itemServiceFaults`). The warm-up fetches the engine each item is read in first (`enginesUsed`); another comes down when a reader chooses one of its voices.

**One implementation** (`useReadAloud`, `theme/src/lib/read-aloud.ts`). The article player (`ArticleTTS.vue`) and the e-book reader (`BookReader.vue`) say only which pages they have (an article one, a book every page in both modes), which is read now, and show the player. Who reads, the voices, a cloud service's recording part by part, and an engine's recording of every page are all there, once. A cloud service can be used where this browser reaches the site's backend (signed in, where it is `authenticatedOnly`) and until it fails (remembered for an hour, per service); an engine where this browser can run it. The reader is the service of the voice chosen, where it can be used, else the first that can; where none can (a phone), the first engine, which plays what is already made. A refusal of the item's words moves to the next service for that text.

**A voice belongs to its service.** Two services may both have a voice called `anna`, and a site does not choose a provider's names, so inside the kit a voice is its service and its name together (`voiceKey`): in the picker, the remembered choice (`pk-tts-service`, and each service's voice apart: `pk-tts-voice-<service>`, the kit engine's `pk-tts-browser-voice`, the old provider's `pk-tts-voice`), the allow-list and the speech function. The reader sees the voice's name and its service's credit. A cloud recording is kept under `provider/<kind>/<slug>/<service>.<voice>/`, the old `provider` service's under `<voice>/` as before, so nothing made is lost. Choosing another voice while listening keeps the place: the old voice's waiting parts leave the queue (`dropRecording`), the part under the playhead is made in the new voice first, as for a seek, and playback goes on from there. A book's ready-made recording plays only where its file's name is the engine voice's. The voice list is in the player's settings panel (`AudioPlayerCard.vue`, `VoicePicker.vue`; in a book, in the reader's settings; more than five voices scroll in a list five rows tall). The `models` bucket mirrors all ten kit voices' files as the fallback to Hugging Face (`modules/tts/build/setup.mts`).

The operating system's voice is never used. A browser that cannot run the kit's engine (`ttsSupported()`: a desktop with a fine pointer, 900px or wider) and has no recording to play shows no player. A service's refusal (out of credits, rate-limited) goes to the function's log only; the reader is never shown it. An engine that is not supported or fails to load gives way to the next service on the list, with nothing shown to the reader.

### Site engines

A site can add in-browser engines of its own beside the kit's (`supertonic`), each a service of `kind: 'browser'` (or, as before, an entry under `tts.engines`), and name which one reads by default and for each article or book:

```js
tts: {
  default: 'cloner',                  // the site's first; unset, a cloud service, else the kit's own
  services: {
    cloner: {
      kind: 'browser',
      module: './src/tts/cloner.ts',   // the site's module; its default export makes the engine
      label: 'Cloner',
      credit: 'Example Labs',         // shown after each voice's name as "by Example Labs", small and faint
      clones: true,                   // its voices are made from audio clips (each entry's sample)
      files: ['onnxruntime-web/dist/ort.min.mjs'],   // package files it loads at run time, served at /_tts/cloner/<file name>
      models: {                       // its model files: the origin, then the site's copy
        base: 'https://example.com/models/cloner/v1/',
        files: ['model.onnx', 'tokenizer.json'],
      },
    },
  },
},
```

```yaml
# an article's or a book's frontmatter
tts:
  browser:
    engine: cloner
    voice: anna
    voices:
      - {
          id: anna,
          label: Anna,
          gender: female,
          country: GB-ENG,
          sample: 'https://example.com/anna.wav',
        }
      - { id: sam, label: Sam, gender: male, country: US, sample: 'https://example.com/sam.wav' }
```

The module's default export is an `EngineFactory` (`modules/tts/lib/engines.ts`): given `{ key, files, models }` (the URL its files are served under; its model files and their sources, in order) it returns a `SpeechEngine` with `supported()` (may this browser run it), an optional `prefetch(onProgress, signal)` (its files into the browser's cache, nothing built; it reports bytes, and passes `signal` to its fetches so it can be stopped when another voice is needed first), `load(onProgress)`, its `sampleRate`, `voice(entry, clip)` (for a cloning engine, `clip` is the sample's mono samples at the engine's rate) and `speak(text, voice, { onPcm, progress, signal })`, which hands back PCM in pieces and stops when `signal` aborts. The kit encodes the PCM to MP3 in a worker (`lib/mp3.worker.ts`) and records, caches, joins and shares it like the kit voice's parts (`lib/site-engines.ts`, `lib/audiobook.ts`). Its recordings are named by the engine, the voice and the words, and a cloned voice by its clip's content hash as well, so a changed clip makes new recordings and no two engines' recordings mix. The site's modules are gathered into `#site/tts-engines` (`vite/index.mts`); `files` are served by the dev server and copied into the build.

**The deploy's copies.** The deploy copies each engine's model files and each voice clip into the site's `models` bucket once. A request that takes more than three minutes is cut off and named in the log, and the next deploy tries that file again.

**Warm-up and model files.** The content build writes the engines the content uses (`.velite/tts-engines.json`, `enginesUsed`: every book's, and each read-aloud article's own or else the site's). On the first page that is not a landing page the warm-up (`warmSpeech`, `lib/support.ts`) fetches each engine's files in turn while the browser has room: the engine the page is read in first (an article's or a book's own, named by the page with `warmFirst`), then the site's, then the others the content uses, and last the kit's where only the copilot or bots module speaks with it (`warmOrder`, `createWarmer`, `lib/warmer.ts`). The kit's engine fetches its weights; a site engine's `prefetch()` is called (`prefetchEngine`, `lib/site-engines.ts`). When a reader presses play, another engine's download stops until the voice being read is ready, and a download of that same voice already under way is waited for rather than started again. The player shows how much of the voice has arrived. An engine that lists `models` is handed `ctx.models.sources`: the origin's `base` first, then the site's copy in the public `models` bucket at `engines/<key>/<a hash of the base>/` (`modelSources`, `modelsFolder`); it tries them in order, so the site's bandwidth is spent only when the origin is down, and keeps what it fetched under the origin's address. The deploy's `tts-engine-models` step copies each listed file into that folder, insert-only, so a deploy after the first copies nothing (`modules/tts/build/engine-models.mts`, `mirrorEngineModels`); the dev server does the same to the local stack, never to a remote one. Voice clips are copied the same way: every clip the site can be read in (the site's voice list, each engine's own voices and the voices its content names, listed by the content build as `clips` in `.velite/tts-engines.json`; `voiceClips`, `clipsOf`) goes to `clips/<a hash of its address>` in the same bucket (`clipPath`, `mirrorVoiceClips`), and the browser fetches a clip from its own address first and the copy only when that fails (`clipSources`, `clipOf` in `lib/site-engines.ts`). The copy is the same bytes, so a cloned voice's recordings keep their names.

A voice in any list is a name or an entry: `id`, and optionally `label`, `credit`, `sample` (an http(s) URL to a clip), `gender` (`female`, `male`, `neutral`) and `country` (a two-letter code, or a part of one such as `GB-SCT`). Gender and country show as a mark and a flag before the name (flags from `country-flag-icons`); an item's entries are merged over the site's of the same id. A malformed entry, an unknown engine or a voice the engine does not speak is refused when the site or its content is read (`voiceFaults`, `itemSpeechFaults`).

An item that names its engine is read by it wherever the provider does not serve the reader (a guest of a signed-in-only provider, a provider that failed); where the provider serves them it reads first, and the engine is the fallback. Where the engine is not supported, fails to load or has no voice to offer, the kit's own engine reads the item with its own voices, with nothing shown to the reader (`browserChoiceFor`). The voice list lives in the player's settings panel, so a fallback changes nothing the reader sees.

### Cloud services

A cloud service is reached one of two ways, its `api`, and its model is always the site's setting, never the kit's (`supabase/functions/_shared/speech.ts`):

- `speech` (the default): an OpenAI-shaped `POST {endpoint}/audio/speech`, the words in and an MP3 out. Most speech providers offer this shape, so it stays as it was (`openaiSpeech`, `functions/tts-speak/openai.ts`).
- `realtime`: OpenAI's Realtime API, where its newer speech models run. The function opens a websocket session at `{endpoint}/realtime?model=…`, tells it to read the words as written (`READ_AS_WRITTEN`; the API has no setting for this, so it is an instruction, checked against the live service), sends the words, and collects the raw PCM it streams back (16-bit, mono, 24 kHz), then keeps it as an MP3 like every other part (`realtimeAdapter`, `functions/tts-speak/realtime.ts`), so the player joins it with the rest.

```js
openai: {
  kind: 'cloud',
  api: 'realtime',                          // or 'speech', the default
  model: 'a-model',                         // the site's to name; required
  endpoint: 'https://api.openai.com/v1',    // the default
  apiKeyEnv: 'OPENAI_API_KEY',              // the secret's name, never the secret; the default
  defaultVoice: 'marin',                    // must be one of voices
  voices: [{ id: 'marin', gender: 'female', country: 'US' }, 'cedar'],
  credit: 'OpenAI',                         // shown after each voice's name
  authenticatedOnly: true,                  // only signed-in readers cause usage
},
```

A `provider` configured before the model had to be named keeps `gpt-4o-mini-tts`. `ttsServerOf` (`build/site.mts`) assembles every cloud service into `functions/_shared/tts-config.ts`; the keys themselves are function secrets, one per service. A service that speaks neither shape names an adapter in the site's functions folder, `adapter: '_shared/my-speech.ts'`, whose default export is a `SpeechAdapter` (given the text, voice, model, endpoint and key, it returns the audio's bytes and type, which the function stores as given); the assembly gathers them by service into `functions/_shared/tts-adapters.ts`. `build/tts-provider.test.mts`, `modules/tts/tests/services.test.mts`, `tts-speak.test.mts` and `realtime.test.mts` pin it all, against stand-ins, never a paid call. The copilot's voice reaches a service the same two ways (`COPILOT_TTS_API`; [bots](/content/docs/building-a-site/bots)).

### Only the site's own words

`tts-speak` records nothing but what the site published. The content build (`build/velite.mts`, before the gate takes members-only text out) writes `.velite/tts-allowed.json` through `build/tts-allowed.mts`: for every article with read-aloud on, the keys of its parts, in order, and for every published book, the keys of every page it can be read in (the introduction, each chapter's text where it is published, each chapter's summary from its companion, cut as the reader cuts them: `chapterSpeech`) — hashes of the words, never the words, so a members-only article's text does not reach the public bucket. A deploy sends each list to `audio/allowed/<kind>/<slug>.json` after the heatmaps' page copies, and the dev server does the same to the local stack whenever the content is built again; a remote stack is never written to from a dev server. Each list replaces the one before. The function refuses (403), before calling the provider, a part not on its item's list and an item with no list, refuses a cloud service not on for the item (403: its list names each one on for it), and refuses a voice the item does not offer (400): its own voices for that service, which its list carries where it names them, else the service's. Every part is made once per voice and then served from the bucket, so what the provider can be made to spend is the site's own text times its voices. Browsers cannot write the lists: the bucket's insert policy admits only `books/` and `articles/` recordings.
