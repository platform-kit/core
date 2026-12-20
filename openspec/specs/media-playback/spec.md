# media-playback Specification

## Purpose
Defines how authored media tracks are presented and played across the shared theme, including the distinction between native audio files and embedded video providers.

## Requirements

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

### Requirement: Gated audio-style tracks use their configured preview duration

A native audio track or audio-style embedded track MAY declare a positive finite numeric `previewSeconds` value in its media entry. For a reader who does not meet that track's `canAccess` rule, playback SHALL fade and lock at that duration, and seeking SHALL NOT allow playback beyond it. If `previewSeconds` is absent, the preview SHALL remain 10 seconds. A reader who meets the access rule SHALL receive full playback regardless of the preview value. Each playlist track's value SHALL apply only to that track.

#### Scenario: a track uses its explicit preview duration

- **WHEN** a reader without access plays a gated audio-style track declaring `previewSeconds: 30`
- **THEN** playback fades and locks at 30 seconds, seeking cannot extend the preview, and other playlist tracks retain their own setting or the 10-second default

Verified by: `platformkit test` (including `build/media-playback.test.mts`) and rendered locked playback at 390px and 1440px in light and dark themes

#### Scenario: a YouTube or Vimeo audio-style track enforces the same preview

- **WHEN** a reader without access plays a gated YouTube or Vimeo track marked `audioOnly: true` with `previewSeconds: 30`
- **THEN** the player fades out during the final 2.5 seconds, pauses and opens the gate at 30 seconds, and seeking cannot pass the boundary

Verified by: preview fade and seek-boundary tests plus rendered provider playback

#### Scenario: the default and access rule are preserved

- **WHEN** a track has no `previewSeconds` and a reader without access plays it, or a reader with access plays a gated track
- **THEN** the unauthorized reader receives the existing 10-second preview, while the authorized reader can play the full track

Verified by: `platformkit test` (including `build/media-playback.test.mts`) and rendered playback for locked and authorized readers at 390px and 1440px in light and dark themes

#### Scenario: invalid preview duration is rejected

- **WHEN** a media entry declares a non-number, non-finite, zero, or negative `previewSeconds`
- **THEN** the content build refuses the entry and identifies its source file and track

Verified by: `platformkit test` (including `build/content-rules.test.mts`) with valid and invalid media fixtures

### Requirement: Playlists provide navigation and playback modes

A playlist with more than one track SHALL provide previous and next controls, a repeat mode of off, all, or one, and a shuffle toggle. The initial mode SHALL preserve current behavior: repeat off, shuffle off, and autoplay next on. Manual navigation SHALL follow the active order. Previous at the start SHALL restart the current track; next at the end SHALL be unavailable unless repeat all is active. With autoplay next on, repeat one SHALL restart the current track at its end, repeat all SHALL wrap after the last track, and repeat off SHALL stop at the end. With autoplay next off, playback SHALL stop at the track's end. Shuffle SHALL keep the current track selected and create a random order without duplicates within a cycle; previous, next, and autoplay SHALL follow that order. Repeat all with shuffle SHALL loop the same order until shuffle is changed.

The controls SHALL have accessible names, expose active repeat/shuffle states, and disable unavailable navigation.

#### Scenario: navigate the current playlist order

- **WHEN** a reader selects previous or next in a playlist
- **THEN** the selected track follows the active order, previous restarts the first track when no earlier item exists, and next is disabled at the last item unless repeat all is active

Verified by: `platformkit test` (including `build/playlist-controls.test.mts`) and rendered playlist controls at 390px and 1440px

#### Scenario: repeat modes control automatic transitions

- **WHEN** autoplay next is enabled and the reader selects repeat off, repeat all, or repeat one
- **THEN** off stops after the last track, all wraps to the first track, and one restarts the current track; with autoplay next disabled, playback stops at the current track's end

Verified by: `platformkit test` (including `build/playlist-controls.test.mts`) and rendered playlist playback

### Requirement: Playlist rows resolve running times without loading inactive media

A media track MAY declare a human-readable `length` string such as `5:50`. When a track has a non-empty authored `length`, the reader-facing page SHALL display it as the track's runtime and SHALL NOT replace it with provider metadata. For YouTube and Vimeo tracks without an authored `length`, the page SHALL resolve the provider duration through the runtime metadata service, using a persistent cached result or fetching and caching a fresh result when one is absent or expired. If metadata is unavailable, the row SHALL retain the existing audio or video label. Durations under one hour SHALL display as `m:ss`; longer durations SHALL display as `h:mm:ss`. The service SHALL resolve only public provider sources declared in published content and SHALL return an explicit per-source failure when lookup is unavailable. Lookup SHALL work in cloud-only mode without rebuilding content. The browser SHALL NOT load or instantiate an inactive player or provider embed solely to discover duration, and SHALL NOT request provider metadata for tracks with an authored `length`.

#### Scenario: authored runtime takes precedence

- **WHEN** a playlist track has an authored `length` and the provider has a different runtime
- **THEN** the row displays the authored value and does not request provider metadata for that track

Verified by: `build/media-playback.test.mts` and the rendered playlist

#### Scenario: provider metadata is fetched and cached in cloud-only mode

- **WHEN** a published playlist has a YouTube or Vimeo track without an authored `length` or fresh cached duration and the site runs in cloud-only mode
- **THEN** the runtime metadata service fetches the provider duration without a content rebuild or player/embed load, stores it for reuse, and the playlist row displays it

Verified by: `platformkit test` (including the runtime metadata function tests) against the cloud content store and a rendered playlist

#### Scenario: a fresh provider duration is reused

- **WHEN** a playlist requests a provider duration that is already cached and unexpired
- **THEN** the service returns the cached value without calling the provider again

Verified by: runtime metadata function tests with provider requests mocked

#### Scenario: provider metadata is unavailable

- **WHEN** a provider lookup fails or its metadata is unavailable for a track without an authored `length`
- **THEN** the service reports the source failure and the row retains the audio or video label

Verified by: runtime metadata function tests for provider errors and the rendered authored-length fallback

#### Scenario: self-hosted media keeps its authored fallback

- **WHEN** a playlist contains a self-hosted track with or without `length`
- **THEN** its row shows `length` when present and otherwise shows the audio or video label, without loading an inactive media source

Verified by: `build/media-playback.test.mts` and a rendered playlist

#### Scenario: shuffle creates a navigable order

- **WHEN** a reader enables shuffle in a multi-track playlist
- **THEN** the current track stays selected, every other track appears once in the shuffled cycle, and next/previous follow that cycle until the mode changes

Verified by: `platformkit test` (including `build/playlist-controls.test.mts`) and rendered playlist playback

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

### Requirement: A piece with media states its running time

An article whose media is audio or video SHALL show, on its page and its index card, the running time of all its tracks added together in place of a reading time. A track's length SHALL be its authored `length` where given, else the provider's runtime for YouTube and Vimeo, else the hosted file's own duration. No total SHALL be shown while any track's length is unknown.

#### Scenario: A playlist with authored lengths
- **WHEN** a reader opens an article whose four tracks are 5:50, 5:31, 4:09 and 37:18 long
- **THEN** the article and its card show "53 min" and no reading time
- **Verified by:** `build/media-playback.test.mts` and browser inspection at 390px and 1440px in light and dark

#### Scenario: A track whose length cannot be found
- **WHEN** one track has no `length` and its lookup fails
- **THEN** no total is shown
- **Verified by:** `build/media-playback.test.mts`

### Requirement: A video track can frame its picture with a matte

A video media track MAY declare `matte` as a positive aspect ratio, written as a number (`2.35`) or a ratio string (`'2.35:1'`, `'21:9'`). The player SHALL draw black bars outside a window of that ratio fitted inside the frame's current shape: top and bottom when the ratio is wider than the frame, left and right when it is narrower. The matte SHALL cover the video and its poster and SHALL stay beneath the captions and the player's controls. The build SHALL refuse a `matte` that is not a positive ratio and a `matte` on an audio track. The admin media-track round trip SHALL keep the value.

#### Scenario: A scope film is letterboxed

- **WHEN** a reader opens a 16:9 YouTube track declaring `matte: '2.35:1'`, before and during playback
- **THEN** the visible picture is 2.35:1 with equal black bars above and below, over the poster and the video, with the overlay captions and the controls drawn above the bars
- **Verified by:** browser measurement at 390px and 1440px in light and dark

#### Scenario: An invalid matte is refused
- **WHEN** a track declares `matte: 0`, `matte: wide`, `matte: '2.35:0'`, or a matte on an audio track
- **THEN** the build names the track and the fix
- **Verified by:** `build/content-rules.test.mts` and `build/media-playback.test.mts`
