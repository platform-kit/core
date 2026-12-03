# Tasks

- [x] 1.1 Video.js 10 in the kit in place of vidstack; its elements named in `isCustomElement`; `playerOf` in `lib/embed.ts`; verify `build/sections.test.mts` (the player's addresses pass; one failure was already there: `LandingPricing.vue` says "level" in a comment).
- [x] 1.2 `components/media/MediaPlayer.vue`: a file, YouTube or Vimeo in the Video.js skin; Loom keeps its embed.
- [x] 1.3 `MediaBlock.vue` and `LandingVideo.vue` play through it. Rendered (1.7).
- [x] 1.4 The hero's `player` visual and its schema. Rendered (1.7).
- [x] 1.5 Docs: looks-and-landing-sections, pages; `docs-check` passes.
- [x] 1.6 A site's hero with the player and its video; the site's unused vidstack pin removed.
- [x] 1.8 The hero's proportions: its top clears the header's height (atlas.css, every site's hero); a player hero gives the video the wider column and a smaller headline. A paused YouTube video is covered by its poster. Rendered at 1800 and 1280 (light, dark) and 390.
- [x] 1.9 The press-to-play wait (4.8s) cut to 0.5s settled, ~1.4s on a press during load: the embed is warmed in place on screen + idle, or on pointer/focus; a press that lands mid-build is nudged through YouTube's API. YouTube stays on youtube.com: the privacy-enhanced domain refused a site's video with error 151 in a real browser. Measured in a headless browser with YouTube's sample video swapped in that browser only.
- [x] 1.7 Render: a site's `/` at 1280 (light, dark) and 390 — the hero's words, the poster (YouTube's still) and the play button; pressing play played YouTube's sample in the site's player with sound and the Video.js controls. The site's own video answered YouTube's error 151 (restricted) in the headless browser, as YouTube's plain embed did; it was confirmed to play in a real browser.
