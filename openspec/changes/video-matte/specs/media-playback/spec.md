# Spec Delta

## ADDED Requirements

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
