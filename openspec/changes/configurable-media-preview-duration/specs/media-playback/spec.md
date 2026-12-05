# Spec Delta

## Purpose

Defines how a gated audio-style media track can offer a configurable preview before its playback is locked.

## ADDED Requirements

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
