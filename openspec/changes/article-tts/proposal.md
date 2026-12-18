# Proposal

## Why

The e-books have a read-aloud feature: a chapter can be spoken by the kit's own voice engine running in the browser (in-browser TTS), cached as an MP3, and played through a waveform player identical to the site's audio player. Articles have no equivalent — a reader cannot hear an article's body text at all. The feature should exist for articles too, using the same player chrome as the playlist/audio embed player, showing the waveform only when a cached recording exists, and defaulting to in-browser TTS when enabled per-article.

## What Changes

- Articles gain a per-article `tts` frontmatter switch (default off) that enables read-aloud of the article body.
- When `tts` is on and a cached recording exists, the article shows the same player as the audio embed — visually identical to `AudioPlayerCard` — with the waveform drawn.
- When `tts` is on and no cached recording exists, the same player chrome appears without a waveform, and pressing play makes the recording with the kit's in-browser voice engine (the books' engine) when the browser can run it; the operating system's voice is never used.
- The player's words come from the library strings (`reader.audio` for the player, `reader.generate` for the generate offer), so a site can override them.
- The recording is named by the hash of the article's speakable words (the same `hashInput` from `src/lib/speech.js` used by books), cached in the browser's Cache API under `/__audio/<hash>.mp3`, and uploaded to the `audio` bucket under `audio/articles/<slug>/<hash>.mp3` when the reader is signed in (insert only, never replace).
- A desktop browser that can run the voice is offered "Generate audio" for an article with no recording; the weights are prefetched as for books.

**Non-goals:** changing the e-book reader; adding TTS to wiki or docs; server-side synthesis as the default; a voice-selection UI beyond what the book reader already has.

## Capabilities

### New Capabilities

- `article-tts`: read-aloud of an article's body text, with a cached-recording player and in-browser TTS fallback.

## Trace

| Promise | Where it is required |
| --- | --- |
| A per-article switch enables read-aloud of the body | article-tts — Per-article enablement |
| The player is visually identical to the audio embed player | article-tts — The player |
| The waveform shows only when a cached recording exists | article-tts — The waveform |
| In-browser TTS speaks the body when no recording exists | article-tts — In-browser TTS |
| The recording is named by the hash of the speakable words | article-tts — Naming and caching |
| A finished recording is uploaded to the bucket (insert only) | article-tts — Sharing |
| The words come from library strings | article-tts — Words |