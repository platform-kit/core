# Tasks

## 1. Standard video playback

- [x] 1.1 Add a standard-video preview controller for native, YouTube, and Vimeo media; verify fade timing, natural stop, and full playback after access in focused tests.
- [x] 1.2 Add the video gate overlay and block pointer/keyboard playback while locked; verify seeks to or past the limit immediately pause and cover the video without a corrective provider seek.
- [x] 1.3 Show controls before playback for gated video, mark and shade the preview boundary on Video.js's seek timeline, and add a reduced-motion-aware gate entrance; verify marker position and transition at mobile and desktop widths in both themes.

## 2. Content and documentation

- [x] 2.1 Document standard-video previews, the seek-limit marker, and the shared audio volume slider; verify with the documentation check.
- [x] 2.2 Apply `canAccess` and `previewSeconds: 30` to one existing standard video in the locally managed site; verify it shows the gate at 0:30 in the active article page.
- [x] 2.3 Add a same-style volume button above playback speed that opens a vertical slider on hover, focus, or click; preserve selected volume through preview fades and access unlock, and verify native and provider audio controls.

## 3. Verification

- [x] 3.1 Run focused media tests and the theme typecheck; inspect standard video, audio-style provider, and ungated video states at 390px and 1440px in light and dark themes, and report each spec scenario as passed, failed, or not verified.

## Verification (2026-12-06)

- Focused tests: `build/media-playback.test.mts`, 14 pass (fade timing, natural stop, seek lock without a corrective seek, a provider error still pausing, a chosen volume fading in proportion and returning after unlock). Theme typecheck and `npm run typecheck` pass.
- Browser, dev server, 390 and 1440, light and dark: the gated YouTube video in `stages-of-consciousness` shows its controls before play, the marker and the shaded part past 0:30; a seek to 0:35 pauses it under the gate and the skin is inert (Space and `k` do not resume). Signed in, there is no marker and it plays past 1:00. Hosted audio is held at 0:30 with the gate. The volume slider opens on hover, focus and click. The ungated hero video plays past 1:00 with no gate.
- Not verified: Vimeo in a browser. Vimeo's own player loads no media on this machine (headless and headed Chrome), so its gate rests on the provider-agnostic controller and its tests.
