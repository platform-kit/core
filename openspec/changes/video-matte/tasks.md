# Tasks

## 1. Value and validation

- [x] 1.1 Parse `matte` in the shared library (`src/lib/media-matte.ts`) and keep it through the media-track draft and serialized shapes; verify with `build/media-playback.test.mts`.
- [x] 1.2 Refuse an invalid matte and a matte on audio (rule `media-matte`) with refused and accepted fixtures; verify with `build/content-rules.test.mts`.

## 2. Player

- [x] 2.1 Draw the matte in `MediaPlayer.vue` above the video and poster, beneath captions and controls, fitted to the frame with container units; pass the track's value from `MediaBlock.vue`. Verify the bar geometry and layering in a browser at 390px and 1440px.

## 3. Documentation and content

- [x] 3.1 Document `matte` in the frontmatter reference; verify with `docs-check`.
- [x] 3.2 Set `matte: '2.35:1'` on the DharmaLab No Fear hero video (the site's own repository).

## Verification record (2026-12-05)

- Unit: media-playback 12/12, content-rules 233/233; vue-tsc and the kit typecheck clean; docs-check passes.
- Browser (dev site, Chromium): window measured 2.35:1 at 864×486 (59px bars) and 350×197 (24px bars) over the poster and during playback; captions 68px and 58px above the frame bottom, above the bars' edge; controls above the bars. On a phone, the skin's paused backdrop frosts the bars with the picture (design decision 2).
- Not verified: Vimeo playback (headless Chromium refuses it) and real fullscreen; the fit rule is shape-independent.
