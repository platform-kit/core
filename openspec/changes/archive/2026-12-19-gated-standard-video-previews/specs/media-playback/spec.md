# Spec Delta

## Purpose

This capability defines access-bounded previews for standard video players while preserving their visible video presentation.

## ADDED Requirements

### Requirement: Gated standard videos honor their preview duration

A standard video track (`audioOnly` absent or false) with a `canAccess` rule SHALL use its positive finite `previewSeconds` value for readers without access, or 10 seconds when that value is absent. Its seek timeline SHALL be visible before playback starts, mark the preview boundary, and shade the unavailable portion beyond it. Playback SHALL fade its audio during the final 2.5 seconds, pause at the boundary, and show the track's existing access gate over the video with a brief entrance transition. Seeking to or beyond the boundary SHALL immediately stop playback and cover the video until access is granted. Readers who meet the access rule SHALL receive full playback, and ungated videos SHALL retain their existing behavior.

#### Scenario: A gated standard video reaches its configured boundary

- **WHEN** a reader without access plays a standard video track with `previewSeconds: 30`
- **THEN** the video remains visible during the preview, its timeline marks and shades the 30-second boundary, its audio fades during the final 2.5 seconds, and the access gate transitions over the player at 30 seconds
- **Verified by:** focused standard-video preview tests and rendered YouTube video at 390px and 1440px in light and dark themes

#### Scenario: Seeking beyond the preview does not reveal or play past the boundary

- **WHEN** a reader without access seeks to or beyond a gated video's preview boundary
- **THEN** the player pauses, the timeline marker remains visible, and the access gate covers the video before playback can continue beyond the boundary
- **Verified by:** focused seek-boundary test and rendered seeking on the gated standard video

#### Scenario: Access and defaults are preserved for standard video

- **WHEN** a gated video omits `previewSeconds`, a reader meets its access rule, or a video has no access rule
- **THEN** the unauthorized reader receives the 10-second default, the authorized reader receives full playback, and the ungated video behaves as before
- **Verified by:** media preview tests and rendered gated/authorized/ungated player states

### Requirement: Audio-style players expose a volume control

The shared audio-style player SHALL provide an accessible volume button for native and provider-backed audio. The button SHALL appear above the playback-speed control and open a vertical volume slider on hover, keyboard focus, or click. Changing the slider SHALL change playback volume, and a gated preview's fade SHALL scale the selected volume without resetting it. The selected volume SHALL be restored when access is granted.

#### Scenario: Adjust volume during preview

- **WHEN** a reader changes the audio player's volume while a gated preview is playing
- **THEN** playback uses that volume and fades proportionally during the final 2.5 seconds
- **Verified by:** focused audio volume and preview tests

#### Scenario: Preserve volume after unlocking

- **WHEN** a reader changes volume before reaching a gate and then gains access
- **THEN** full playback resumes at the selected volume
- **Verified by:** focused audio volume and access tests
