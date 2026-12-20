# Design

## Context

See [proposal.md](./proposal.md) for the motivation and [specs](./specs/) for observable requirements. The editor currently hydrates and serializes only `type`, `src`, `title`, and `poster`. The reader passes only native audio to `WaveAudio`; YouTube and Vimeo use provider media elements inside Video.js's video player. `WaveAudio` constructs an `Audio` element from its URL, so a provider watch URL cannot use that path.

The installed Video.js package has an audio player and skin built around shared playback features and compatible media elements. Its YouTube and Vimeo adapters remain the source of playback; the package does not promise that every video adapter works with the audio preset, so compatibility must be proved for both providers.

## Goals / Non-Goals

**Goals:**

- Store presentation choice with each content-owned track, without changing its provider URL or video source type.
- Reuse the native audio card shell so the two modes match in card treatment, title/time row, play and speed controls, typography, spacing, theme tokens, focus behavior, and responsive layout.
- Use a seekable progress track by default for every track. A single native-audio track may opt into a real waveform; playlists always use progress tracks so mixed sources share one control layout.
- Preserve native audio playback, preview gating, playlist advance, and default video presentation; keep the real waveform available as a standalone opt-in.
- Keep the controls aligned with the active site's light and dark theme.

**Non-Goals:**

- Extracting, proxying, caching, or downloading audio from YouTube or Vimeo.
- Generating a waveform for a remote provider track.
- Changing preview, gating, autoplay, provider privacy, or licensing behavior.
- Reclassifying the underlying track as a native audio file.

## Decisions

1. **Persist an optional track-level `audioOnly` boolean.** The markdown/frontmatter entry owns the value. The editor initializes missing values as false, exposes “Display as audio” only for recognized YouTube/Vimeo sources, and serializes true only while the track remains a supported provider. The source remains `type: video`; no content migration is needed. This is preferable to inferring presentation from the URL or changing `type`, because both would make ordinary video URLs ambiguous and conflict with provider routing.
2. **Share the native audio shell.** Extract the current card markup and styling into a shared presentation component used by both native audio and provider-backed audio. Keep wavesurfer's real waveform available only when an individual native-audio track opts in; render an accessible seekable progress track by default. In a playlist, always use progress tracks for every item. This is preferable to a separate Video.js audio skin because a separate skin would visibly diverge from the native card.
3. **Control the existing provider media directly.** Keep the Video.js YouTube/Vimeo media adapters as the source, with their documented media properties and events driving play/pause, current time, duration, seeking, playback rate, errors, and ended state. Keep the provider surface visually hidden behind the opaque shared card, preserve lazy loading, and verify both adapters at their actual embed dimensions. Do not replace the source with a provider-owned control UI or pass a provider URL to `WaveAudio`.
4. **Treat the setting as presentation only.** The existing track access and preview behavior is left as-is. The provider's timeline is not a waveform, and no new motion is introduced.
5. **Document the field and the visual distinction.** Update the frontmatter reference and article/reading guidance; keep the language generic so it applies to any PlatformKit site.

## Risks / Trade-offs

- **A provider adapter may differ in event timing or embed sizing** → verify play, pause, seeking, duration, rate, errors, ended behavior, and minimum embed dimensions for both providers before relying on its media interface.
- **Provider playback depends on external services and embed permissions** → retain existing provider error behavior; this change does not claim an audio stream is guaranteed.
- **The provider does not expose waveform samples** → show an honest progress track in the exact waveform slot rather than drawing a synthetic waveform; reserve the real waveform for opted-in native audio.
- **The shared-shell extraction could alter native audio** → capture native audio before the refactor and verify its rendered states remain unchanged at phone and desktop sizes in both themes.

## Migration Plan

`audioOnly` is optional and defaults to false, so existing content and sites require no migration. If the feature is rolled back, marked tracks return to their existing video presentation; their frontmatter values can be removed with the content editor if desired.
