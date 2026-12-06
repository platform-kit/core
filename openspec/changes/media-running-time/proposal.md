# Proposal

## Why

An article with audio or video showed a reading time computed from its summary text, so an hour-long playlist read "1 min read". A piece someone listens to or watches should give its running time.

## What Changes

- An article with media shows the running time of all its tracks added together, on its page and on its index card, in place of a reading time.
- Each track's length is its authored `length`; otherwise YouTube and Vimeo are looked up through the existing `media-durations` function and a hosted file is read from its metadata in the browser. Lookups are cached per page.
- No total is shown until every track is known.

**Non-goals:** build-time probing of hosted files; changing the playlist's per-track labels.

## Capabilities

### Modified Capabilities

- `media-playback`: a piece with media states its total running time.
