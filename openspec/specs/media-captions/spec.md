# media-captions Specification

## Purpose
Let a site draw captions in its own style over the videos it wants seen, and give audio an optional captioned visual, while provider-rendered captions stay the default.

## Requirements

### Requirement: Provider captions remain the default

Media without a caption or visualizer setting SHALL keep the captions and presentation of the YouTube or Vimeo player, or of the kit's audio player. Registering caption renderers SHALL NOT change any track.

#### Scenario: Existing presentation
- **WHEN** a media track has no `captions` mode and no `visualizer` setting
- **THEN** its embed, caption controls and audio player are unchanged
- **Verified by:** `media-captions.test.mts` and browser inspection of an unconfigured YouTube track

### Requirement: Overlay captions replace provider captions over a visible video

A YouTube or Vimeo video track with `captions.mode: overlay` SHALL keep its video visible, SHALL turn the provider's caption display off while overlay cues are showing, and SHALL draw the cue matching the provider's playback time. A cue SHALL fade in and out with eased timing, the first cue included, except under reduced motion, and SHALL use the site's display typography. Two cues SHALL never show at once: back-to-back cues take turns, the outgoing line fading out and at least three frames passing with no line before the incoming one fades in, timed so the incoming line is fully shown at its start time. Over a video a cue SHALL appear whole; in the visualizer its words SHALL appear in sequence as they are said, using the source's word times where it carries them and an even spread across the cue otherwise, with the full line laid out from the start so it does not reflow. Over a video the line SHALL sit just above the player's control bar, and no line SHALL show before the reader has first played the video. The reader SHALL choose an overlay language, the provider's captions or Off in the player's own captions menu where the provider's track list accepts the site's tracks (YouTube), and the choice SHALL persist for that video. Where the provider's track list takes no added tracks (Vimeo), the overlay shows with the provider's captions off and no choice is offered.

#### Scenario: Overlay follows playback
- **WHEN** a reader plays, pauses or seeks an overlay track
- **THEN** the drawn line matches the playback time, clears in a gap, and the provider's captions stay off
- **Verified by:** `media-captions.test.mts` and browser inspection

#### Scenario: A reader returns to the provider's captions
- **WHEN** the reader chooses the player's captions or Off, including after a reload
- **THEN** the overlay is removed, the provider caption track that was showing is restored, and the languages remain offered
- **Verified by:** `media-captions.test.mts` and browser inspection

### Requirement: The audio visualizer is the reader's choice

An audio track with a `visualizer` setting SHALL show the visualizer unless the reader has switched it off, and SHALL offer a Visualizer switch beside the playlist's Autoplay switch, or on the player when the track stands alone; the reader's choice SHALL be kept on that browser. When shown, it SHALL fill a frame above the audio controls with either an animated scene or the track's looping, muted background video, and SHALL centre the active caption over it when captions are available. The scene SHALL respond to the audio when the page can read the audio element, and otherwise SHALL animate without it; the visualizer SHALL NOT request screen, tab or microphone capture.

#### Scenario: A reader turns the visualizer on for hosted audio
- **WHEN** a reader shows the visualizer on a hosted audio track and plays it
- **THEN** the scene responds to the audio and the captions follow playback
- **Verified by:** browser inspection

#### Scenario: A reader turns the visualizer on for provider audio
- **WHEN** a reader shows the visualizer on a YouTube or Vimeo `audioOnly` track
- **THEN** the scene or background video animates, the captions follow playback, and no permission is requested
- **Verified by:** browser inspection

#### Scenario: A visualizer track has no captions
- **WHEN** no caption source is available for the track
- **THEN** the visualizer shows its background without a caption line and without an error box
- **Verified by:** `media-captions.test.mts` and browser inspection

### Requirement: Hosted audio captions have an ordered source

For hosted audio the player SHALL use the WebVTT file the track names in `captions.src`; otherwise it SHALL ask the caption function, which SHALL transcribe the published file only when the site has an OpenAI key, SHALL cache the result for that file, and SHALL otherwise answer that transcription is not configured; otherwise the track SHALL have no captions.

#### Scenario: An authored file is used
- **WHEN** a hosted audio track names a WebVTT file
- **THEN** the player reads that file and makes no function request
- **Verified by:** `media-captions.test.mts`

#### Scenario: A file is transcribed once
- **WHEN** a published hosted audio file without an authored file is requested on a site with an OpenAI key
- **THEN** the function transcribes it once, caches the cues, and answers later requests from the cache
- **Verified by:** `media-captions.test.mts` with the transcription provider stubbed

#### Scenario: Transcription is not configured
- **WHEN** the site has no OpenAI key
- **THEN** the function answers `transcription_not_configured` without fetching the audio, and the visualizer runs without captions
- **Verified by:** `media-captions.test.mts`

### Requirement: Caption renderers are site-extensible

A site SHALL be able to register named overlay caption renderers and select one for a track. A renderer SHALL receive the cue, cues, playback time, playing state, language, languages, reduced-motion preference and the track's options, and SHALL NOT own playback. An unknown renderer name SHALL fail content validation.

#### Scenario: A site registers and selects its renderer
- **WHEN** a site registers a renderer and a track selects it
- **THEN** the player uses it for that track with the shared controls
- **Verified by:** `media-captions.test.mts` and browser inspection of a site fixture

#### Scenario: A track names an unknown renderer
- **WHEN** a track selects a renderer the site has not registered
- **THEN** content validation reports it
- **Verified by:** `media-captions.test.mts`

### Requirement: Caption lookup is bounded and source-restricted

The caption function SHALL accept only YouTube and Vimeo identifiers and hosted audio paths that appear in published media; it SHALL reject arbitrary URLs and malformed requests before any outbound request, SHALL use the shared public-door rate limit, SHALL bound and normalize provider and transcription responses, and SHALL NOT return media bytes.

#### Scenario: An unlisted or malformed source is submitted
- **WHEN** a request supplies an arbitrary URL, an unpublished source or an unsupported provider
- **THEN** the function refuses it without an outbound request
- **Verified by:** `media-captions.test.mts` and `function-doors.test.mts`

#### Scenario: The caller exceeds the request limit
- **WHEN** a caller exceeds the public-door rate
- **THEN** the function answers 429 with retry metadata and contacts no provider
- **Verified by:** `media-captions.test.mts`

### Requirement: Failures fall back quietly and never look like loaded captions

An overlay track whose cues cannot be loaded SHALL keep the provider's captions without any notice outside the player, and SHALL log the failure for the site's developer. A lookup that fails for a passing reason (the source not yet in the function's index, the provider or the network not answering, the rate limit) SHALL be asked again after 1, 2, 4, 8 and 16 seconds and then every 30 for as long as the player still wants it, and the captions SHALL appear when it answers; only an answer that asking again cannot change (no captions, a language not offered, an invalid request) SHALL end it. A failure anywhere inside the player SHALL NOT remove the article or the track list. All caption controls SHALL live inside the player. No mode SHALL draw an empty caption state as if captions loaded.

#### Scenario: Overlay cues cannot be loaded
- **WHEN** a lookup for an overlay track fails
- **THEN** the provider's captions stay selected, nothing appears outside the player, and the console records why
- **Verified by:** browser inspection with the function failing

#### Scenario: The first lookup fails and a later one answers
- **WHEN** the caption function fails once for a published track, then answers
- **THEN** the captions appear without a reload
- **Verified by:** `build/media-captions.test.mts` (backoff, final answers, stopping when no longer wanted) and browser inspection with the first request failing

#### Scenario: Everything the player fetches fails
- **WHEN** the caption function, the running-time lookup and the provider all fail
- **THEN** the player, its controls and the track list still draw, with no page error
- **Verified by:** browser inspection with those requests failing

### Requirement: Captions and visuals respect media gates and accessibility

Overlay captions and the visualizer SHALL stay inside the player's bounds, SHALL not cover playback or access controls, and SHALL show no cue at or past a preview boundary; the visualizer SHALL stop at a gate. Caption text SHALL be available to assistive technology without being a live region, and the visualizer SHALL reduce its motion when the reader prefers reduced motion.

#### Scenario: A gated preview reaches its boundary
- **WHEN** a gated track with overlay captions or the visualizer reaches its preview boundary
- **THEN** the gate covers the frame and no later cue is shown
- **Verified by:** `media-captions.test.mts` and browser inspection
