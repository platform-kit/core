# Proposal

## Why

Readers can only use the captions YouTube or Vimeo draw inside their own player, and audio has no picture at all. A site cannot give captions its own typography and motion over a video it wants seen, and a reader listening to a talk has nothing to watch.

## What Changes

- **Overlay captions (video).** A YouTube or Vimeo video track may set `captions: { mode: overlay }`. The video stays visible and the site's player draws the captions instead of the provider: one line at a time, faded in and out, in the site's display typography. Provider-rendered captions remain the default.
- **Visualizer (audio).** An audio track (hosted audio or a YouTube/Vimeo `audioOnly` track) may set `visualizer`. It shows unless the reader has switched it off (a Visualizer switch beside Autoplay): an animated scene, or a site-supplied looping background video, fills a frame above the audio controls with the captions centred over it. Where the page can read the audio (hosted files) the scene responds to it; elsewhere it animates on its own. The reader is never asked for a capture permission.
- **Caption sources.** YouTube and Vimeo cues come from a rate-limited, source-restricted Edge Function with a seven-day cache. Hosted audio uses an authored WebVTT file when the track names one; otherwise, on a site with an OpenAI key, the function transcribes the published file once and caches the result; otherwise the visualizer runs without captions.
- **Site renderers.** A site may register named overlay caption renderers and select one per track.
- Document the fields, the renderer contract, the function, the transcription prerequisite and every fallback.

## Capabilities

### New Capabilities

- `media-captions`: overlay captions for provider video, the audio visualizer, and their caption sources.

### Modified Capabilities

- `edge-functions`: register the caption lookup and transcription function, its source restrictions, rate limit, cache and failure behavior.

## Impact

The shared media frontmatter and content rules, `MediaPlayer` and the audio players, a site component registry, a new Edge Function with a shared parser and cache, focused tests, and the documentation site. Nothing downloads or proxies provider video or audio; hosted audio is read by the function only to transcribe it, once, when transcription is configured.
