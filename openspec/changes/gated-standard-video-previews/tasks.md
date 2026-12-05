# Tasks

## 1. Standard video playback

- [ ] 1.1 Add a standard-video preview controller for native, YouTube, and Vimeo media; verify fade timing, natural stop, and full playback after access in focused tests.
- [ ] 1.2 Add the video gate overlay and block pointer/keyboard playback while locked; verify seeks to or past the limit immediately pause and cover the video without a corrective provider seek.
- [ ] 1.3 Show controls before playback for gated video, mark and shade the preview boundary on Video.js's seek timeline, and add a reduced-motion-aware gate entrance; verify marker position and transition at mobile and desktop widths in both themes.

## 2. Content and documentation

- [ ] 2.1 Document standard-video previews, the seek-limit marker, and the shared audio volume slider; verify with the documentation check.
- [ ] 2.2 Apply `canAccess` and `previewSeconds: 30` to one existing standard video in the locally managed site; verify it shows the gate at 0:30 in the active article page.
- [ ] 2.3 Add a same-style volume button above playback speed that opens a vertical slider on hover, focus, or click; preserve selected volume through preview fades and access unlock, and verify native and provider audio controls.

## 3. Verification

- [ ] 3.1 Run focused media tests and the theme typecheck; inspect standard video, audio-style provider, and ungated video states at 390px and 1440px in light and dark themes, and report each spec scenario as passed, failed, or not verified.
