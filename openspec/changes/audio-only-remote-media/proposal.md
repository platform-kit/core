# Proposal

## Why

Some YouTube and Vimeo tracks are audio recordings accompanied only by a still image, but the shared player currently gives them a full video frame. Authors need a per-track way to choose an audio-style presentation without replacing the provider URL or affecting ordinary videos.

## What Changes

- Add an optional per-track `audioOnly` presentation setting, defaulting off. The content editor offers it for YouTube and Vimeo links and preserves it when saving.
- When enabled, the reader gets the same audio card shell as native audio: matching card, title/time row, play button, speed control, typography, spacing, and responsive behavior. The provider still supplies playback, and its still frame is not presented as video. Playlists identify the track as **Audio**.
- Every track defaults to a seekable progress track. A single native-audio track may opt into its real waveform; playlists always use progress tracks for a consistent mixed-media player.
- The provider mode does not extract or cache a provider's audio stream, fake a waveform, or change access rules. Unmarked YouTube/Vimeo links and other video sources keep the current video presentation.

**Editor control (purpose: distinguish presentation from the underlying video source):** “Display as audio.”

**Playlist label (purpose: show the reader how the track is presented):** “Audio.”

Review focus: compare native and provider-backed audio cards at phone and desktop sizes in both themes; their shared shell should be visually indistinguishable, with only an opted-in standalone native track showing a real waveform instead of the default progress track.

## Capabilities

### New Capabilities

- `media-playback`: audio-style presentation of embedded media tracks.

### Modified Capabilities

- `admin-cms`: a per-track editor control for audio presentation of YouTube/Vimeo sources.

## Impact

The shared media editor and player (`AdminPage.vue`, `MediaBlock.vue`, `MediaPlayer.vue`), the shared frontmatter reference and article/reader documentation. No new dependency or site-specific content is required.
