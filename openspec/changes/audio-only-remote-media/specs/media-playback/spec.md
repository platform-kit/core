# Spec Delta

## Purpose

Defines how authored media tracks are presented and played across the shared theme, including the distinction between native audio files and embedded video providers.

## ADDED Requirements

### Requirement: Embedded video tracks may use an audio-style presentation

A YouTube or Vimeo track with `audioOnly: true` SHALL play through its existing provider in the same audio card shell as native audio. The shell SHALL match native audio's card, title/time row, play control, speed control, typography, spacing, colors, and responsive layout. Its provider-backed, seekable progress track SHALL occupy the waveform slot; it SHALL NOT fabricate a waveform or present the video's still frame as imagery. The track SHALL remain an embedded video source. Every track SHALL use a seekable progress track by default. A single native-audio track with `waveform: true` MAY show its real waveform instead; a playlist SHALL use progress tracks for every track, even if one carries `waveform: true`. Unmarked video SHALL retain its current video presentation.

#### Scenario: Play an audio-only embedded track

- **WHEN** a reader opens a playlist containing a YouTube or Vimeo track marked `audioOnly: true`
- **THEN** the track uses the same audio card shell and controls as native audio, with a seekable progress track instead of a waveform, playback remains provider-backed, and no video frame is visible
- **Verified by:** side-by-side browser comparison with native audio at 390px and 1440px widths in light and dark themes

#### Scenario: Default to progress tracks and preserve video presentation

- **WHEN** a reader opens a native-audio track without `waveform: true` or an unmarked YouTube/Vimeo or other video source
- **THEN** audio uses the shared card with a seekable progress track, while unmarked videos retain their current video presentation
- **Verified by:** browser inspection at 390px and 1440px widths in light and dark themes

#### Scenario: Opted-in standalone waveform and consistent playlists

- **WHEN** a reader opens one native-audio track with `waveform: true`, then opens a playlist containing native audio and audio-only embeds
- **THEN** the standalone track shows its real waveform, while every playlist audio-style track uses the same progress-track layout
- **Verified by:** browser inspection at 390px and 1440px widths in light and dark themes

### Requirement: Playlists identify audio-style embedded tracks as audio

A playlist SHALL identify a track marked `audioOnly: true` as **Audio**, while continuing to identify unmarked video tracks as video and native audio tracks as audio.

#### Scenario: Show the presentation kind in a playlist

- **WHEN** a playlist contains native audio, an audio-only embedded track, and an unmarked video track
- **THEN** the first two are identified as audio and the unmarked track is identified as video
- **Verified by:** focused playlist rendering tests