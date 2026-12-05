# Tasks

## 1. Track metadata and validation

- [x] 1.1 Add optional `previewSeconds` to the media-track draft and serialized shape so the admin round-trip preserves it; verify with `build/media-playback.test.mts`.
- [x] 1.2 Reject non-finite and non-positive `previewSeconds` values in media-bearing content and add valid/invalid fixtures; verify with `build/content-rules.test.mts`.

## 2. Playback behavior and requested content

- [x] 2.1 Use the active track's `previewSeconds` for locked native and YouTube/Vimeo audio-style playback, with the same fade and seek boundary; retain the 10-second default and full playback for authorized readers. Verify fade, default, override, and boundary with `build/media-playback.test.mts` and rendered playback.
- [x] 2.2 Set `canAccess: [authenticated]` and `previewSeconds: 30` on every playlist track, including YouTube audio-style sources; verify all compiled track values and that unauthorized playback locks at 30 seconds for each.

## 3. Documentation and site presentation

- [x] 3.1 Document `previewSeconds` and the 10-second fallback in the frontmatter reference; verify with `node packages/kit/build/docs-check.mjs`.
- [x] 3.2 Fix the article hero metadata pill so its date is shorter on mobile, its right inset is consistent across widths, and metadata wraps only between intact items; verify with rendered screenshots at 390px, 760px, and 1440px in light and dark themes.
- [x] 3.3 Fix clipping on provider-backed audio card shadows without exposing the hidden provider surface; verify with rendered article screenshots at 390px and 1440px in light and dark themes.
- [x] 3.4 Match the playlist-to-body and final-body-to-CTA-heading gaps within 2 CSS pixels on articles with media; keep non-media article closes within 180px and remove CTA underlining without removing focus; verify at 390px and 1440px.
- [x] 3.5 Balance vertical whitespace around the landing marquee so the gaps above and below its text match; verify rendered screenshots around the hero, marquee, and “What's inside” section at 390px and 1440px.
- [x] 3.6 Keep the landing close's radial glow as a half-obscured semicircle without a clipped band over adjacent content; remove the horizon line across its CTA and ensure the CTA is undecorated with visible focus. Verify at 390px and 1440px in light and dark themes.
- [x] 3.7 Add an optional site-curated book list to the Content Hub's Everything view, cap Recommended For You at four, preserve the full-library link, and document the recommendation-module export; verify the configured order and count in the rendered hub.
- [x] 3.8 Fix dark-mode pricing card surfaces and text contrast without changing the light theme; verify at 390px and 1440px.

## 4. Playlist controls and runtimes

- [x] 4.1 Implement previous/next, repeat off/all/one, and shuffle sequencing while preserving default autoplay behavior; verify transitions, boundaries, and shuffle-order invariants with `build/playlist-controls.test.mts`.
- [x] 4.2 Add accessible, responsive playlist controls and their library strings; verify the player and playlist at 390px and 1440px in light and dark themes.
- [x] 4.3 Add and preserve optional per-track `length` as an authored fallback, document it, and populate known runtimes in the requested playlist; verify with `build/media-playback.test.mts`, docs check, and the rendered playlist.
- [x] 4.4 Add an idempotent private `media-duration-cache` Storage bucket; verify it is provisioned by the data plan and service-role access works while anonymous reads/writes fail in `function-doors.test.mts`.
- [x] 4.5 Add a runtime metadata Edge Function for YouTube and Vimeo: validate sources against published content, batch lookups, rate-limit calls, cache successful durations for 30 days, and return explicit per-source errors; test cache hits, misses, expiry, provider failure, and missing YouTube API secret with mocked provider responses.
- [x] 4.6 Resolve playlist provider runtimes from the Edge Function only when authored `length` is absent; authored values win, then provider metadata, then the audio/video label. Do not load inactive players or embeds; verify cloud-only operation without a rebuild and render the playlist at 390px and 1440px in light and dark themes.
- [x] 4.7 Update the frontmatter/deployment documentation for authored-first runtimes, provider fallback, and `YOUTUBE_DATA_API_KEY`; verify with the documentation check.

## 5. Final verification

- [x] 5.1 Verify preview defaults/override/access, invalid-value refusal, seek boundary, article metadata/CTA layout, provider shadow, landing close gradient/CTA, curated and recommended book lists, playlist navigation/repeat/shuffle, authored-first and cached runtime resolution, cloud-only operation, and fallbacks; run focused tests and inspect rendered states at 390px and 1440px in light and dark themes.
