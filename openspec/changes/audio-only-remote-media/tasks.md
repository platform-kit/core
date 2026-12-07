# Tasks

## 1. Authoring

- [x] 1.1 Add optional `audioOnly` and `waveform` handling to media-track hydration and serialization, with provider-only “Display as audio” and single-native-track “Show waveform” controls; verify legacy defaults, provider persistence, waveform opt-in, and unsupported-source clearing.

## 2. Playback

- [x] 2.1 Extract the audio card shell into a shared presentation component used by native and provider audio; verify the controls and preview behavior, the opted-in waveform, and the default seek-bar layout at 390px and 1440px in light and dark themes.
- [x] 2.2 Add provider-backed audio controls using the shared shell, with a seekable progress track in place of a waveform; verify YouTube and Vimeo play/pause, seek, time, rate, error, and ended behavior while no video frame is visible.
- [x] 2.3 Pass `audioOnly` and standalone `waveform` through the reader; use progress tracks for all playlist items and label marked entries as Audio without changing source type; verify a mixed playlist and opted-in standalone native audio.

## 3. Documentation and verification

- [x] 3.1 Update `sites/docs/content/docs/reference/frontmatter.md`, `sites/docs/content/docs/running-a-site/content/articles-wiki-docs.md`, and `sites/docs/content/docs/using-a-site/reading.md`, including their source references; verify with `node --import ./packages/kit/build/workspace-ts.mjs packages/kit/build/docs-check.mts`.
- [x] 3.2 Run the focused media tests and `npm run typecheck`; render marked YouTube/Vimeo, unmarked video, and native audio at 390px and 1440px in light and dark themes, and report each spec scenario as passed, failed, or not verified.
## Verification (2026-12-06)

- Media tests (14) and `npm run typecheck` pass.
- Browser at 390 and 1440, light and dark: the playlist in `the-way-of-waking-up` (a hosted mp3 and three `audioOnly` YouTube tracks) shows seek bars for every item and no video frame; a YouTube track plays (0:07 of 5:32) and is held at its 0:30 preview; standalone native audio keeps the seek bar by default.
- Vimeo: a temporary local `audioOnly` Vimeo track drew the audio card with no visible frame, read its length (1:01), and took a rate change and a seek; playback itself could not be verified, because Vimeo's own player loads no media on this machine in headless or headed Chrome.
- Not verified: the provider error and ended states in a browser (covered by the focused tests only).
