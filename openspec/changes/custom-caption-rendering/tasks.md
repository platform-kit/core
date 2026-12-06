# Tasks

## 1. Caption source and contract

- [x] 1.1 Add typed per-track caption settings and site renderer registration; verify frontmatter round-trips and unknown renderer names fail validation.
- [x] 1.2 Define normalized cue types and provider adapters for YouTube timed text and Vimeo WebVTT; verify parsing, language selection, timestamps and malformed cue rejection.
- [x] 1.3 Replace the generic custom mode with `overlay` (video) and add the `visualizer` setting (audio) and `captions.src` (authored WebVTT); verify validation refuses overlay on audio, a visualizer on video, a video background without a file and a non-WebVTT source.

## 2. Caption lookup function

- [x] 2.1 Add the source-restricted caption Edge Function with published-source checks, public-door limiting, response bounds and a seven-day cache; verify rejected sources cause no provider fetch and repeated valid requests use the cache.
- [x] 2.2 Test provider failures, missing languages, inaccessible Vimeo tracks and oversized responses; verify explicit errors and no successful empty-caption fallback.
- [x] 2.3 Add hosted-audio transcription behind an OpenAI key, cached per file; verify an unconfigured site makes no audio fetch, an unpublished path is refused, a transcription is cached and an oversized file is refused.

## 3. Player

- [x] 3.1 Add caption state to the shared player while preserving provider captions by default; verify provider captions are disabled only while custom cues show and restored after.
- [x] 3.2 Make the overlay line fade in and out in the site's display typography, with the reader's language choice and the way back to provider captions; verify play, pause, seek, gaps, reload, keyboard, reduced motion and the preview gate.
- [x] 3.3 Add the reader-controlled visualizer to the audio players: an audio-responsive scene for hosted audio, a time-driven scene or looping background video otherwise, captions centred when available; verify no capture prompt, hosted and provider audio, missing captions, the gate and reduced motion.

## 4. Documentation and integration

- [x] 4.1 Document the caption and visualizer fields, renderer registration, the function, the OpenAI prerequisite and every fallback in `sites/docs/content/docs/reference/frontmatter.md`, `sites/docs/content/docs/building-a-site/the-theme-and-overrides.md`, `sites/docs/content/docs/building-a-site/edge-functions.md`, `sites/docs/content/docs/reference/environment-variables.md` and `sites/docs/content/docs/using-a-site/reading.md`; verify `docs-check.mts` passes.
- [x] 4.2 Run the focused caption/player tests, the stack door test and the typechecks; inspect overlay captions, the visualizer with and without captions, the unavailable state and the gate at 390px and 1440px in light and dark themes, reporting each scenario as passed, failed or not verified.

## Verification record (2026-12-05)

- Unit: media-captions 28, content-rules 193, media-playback 11 pass; `function-doors.test.mts` 48/48 on the e2e stack; vue-tsc, the kit and functions typechecks clean; `docs-check.mts` passes.
- Browser (e2e stack, Chromium, 33 checks pass): overlay line, display face, provider captions off, turn-taking, gap fade, Player captions, site renderer, provider default, overlay gate; visualizer off by default, scene draws and moves, authored captions, analyser on hosted audio, background video plays and pauses with the audio and holds still under reduced motion, no line without a source, YouTube audio captions, no capture request, choice kept across tracks and reloads, keyboard; reduced motion; fit at 390 and 1440 in light and dark; the unavailable note at 1440 light and 390 dark.
- Browser follow-up (2026-12-05): the YouTube overlay is listed in the skin's captions menu (Off, English, English (Player captions)), on by default, the CC button turns it off and on, Player captions and Off persist across a reload, no menu under the frame; the line's bottom sits 68px above the frame's bottom at 1440 and 58px at 390, above the control bar; frame sampling over 26 s shows no frame with two lines, the first line rising from opacity 0, and about 12 empty frames between lines.
- Not verified: the visualizer behind a preview gate in a browser (covered only by the `cueAt` limit unit test); Vimeo playback (headless Chromium refuses it); a real Whisper transcription (no key, spend rule); the deployed function bundle size.
