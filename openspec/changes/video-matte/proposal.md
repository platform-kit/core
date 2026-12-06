# Proposal

## Why

A film shot wider than 16:9 (2.35:1 scope, 21:9) often reaches YouTube or Vimeo as a 16:9 upload, so its picture fills the player's frame edge to edge instead of reading as cinema. A site author has no way to frame such a video at its own aspect ratio.

## What Changes

- Add an optional per-track `matte` value for video: an aspect ratio given as a number (`2.35`) or a ratio (`'2.35:1'`, `'21:9'`). The player draws black bars that frame the picture at that ratio: top and bottom for a ratio wider than the frame, left and right for a narrower one, fitted to the frame's actual shape, fullscreen included.
- The matte covers the video and its poster. Captions and the player's controls stay above it.
- The build refuses a matte that is not a positive ratio, or one on an audio track.
- The admin media-track round trip keeps the value.

**Non-goals:** cropping or zooming the picture, changing the player's 16:9 frame, a matte colour other than black, and the landing-page video components.

## Capabilities

### Modified Capabilities

- `media-playback`: a video track can frame its picture at its own aspect ratio.
