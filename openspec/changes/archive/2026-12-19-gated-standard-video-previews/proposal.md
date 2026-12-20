# Proposal

## Why

`previewSeconds` currently gates native audio and audio-style provider tracks, but a standard video player can continue past that boundary. Gated videos need the same bounded preview and access prompt without changing their video presentation.

## What Changes

- Apply each gated video's `previewSeconds` to native video and YouTube/Vimeo video players, retaining the visible video frame.
- Fade audio during the final 2.5 seconds, mark and shade the seek timeline beyond the preview boundary, stop playback there, and show the existing access gate with a short entrance transition.
- Add an accessible volume slider to the shared audio player, including native and audio-style provider playback, while preserving the preview fade.
- Keep the 10-second fallback, per-track values, and full playback for readers with access; leave ungated video unchanged.
- Reuse the existing access-gate wording and controls; introduce no new reader-facing copy.

**Non-goals:** changing access levels, audio-only presentation, provider sources, or the preview default.

**Review focus:** confirm video controls cannot bypass the limit and that authorized readers retain full playback; inspect the gate over the visible video at phone and desktop sizes in light and dark themes.

## Capabilities

### New Capabilities

- `media-playback`: gated standard video previews across native and embedded providers.

### Modified Capabilities

None.

## Impact

The shared theme's `MediaPlayer.vue`, preview helpers and focused media tests, plus generic reading/frontmatter documentation. A standard video in the locally managed site will exercise the behavior; no site-specific content is added to PlatformKit documentation or specifications.
