# Design

## Context

See `proposal.md` and `specs/media-captions/spec.md`. The shared player already wraps native media and YouTube/Vimeo adapters and handles time, seeking, gates, and provider caption selection. The provider adapters expose track metadata and selection but not cue text. The existing `media-durations` Edge Function demonstrates published-source validation, public-door rate limiting, provider-specific lookup, and a service-owned cache.

## Goals / Non-Goals

**Goals:** retrieve timed caption cues server-side, normalize them into one small contract, draw them as an overlay over provider video or inside a reader-controlled audio visualizer, and leave every unconfigured track unchanged.

**Non-Goals:** proxy or download provider video/audio, capture the reader's screen, tab or microphone, copy MilkDrop presets, or make custom captions mandatory.

## Decisions

1. **One normalized cue contract.** The Edge Function returns language metadata and bounded `{ start, end, text }` cues. YouTube uses `youtubei.js` only to read the player response's caption track list, then fetches the chosen track's own timed-text URL on `www.youtube.com/api/timedtext` as json3 (the transcript endpoint, `getTranscript()`, answered 400 for every captioned video tried on 2026-12-05); Vimeo reads `text_tracks` from its public player configuration and fetches the selected WebVTT track. Provider-specific parsing remains behind a shared adapter so changes to either internal format do not leak into renderers.
2. **Restrict lookup to published media.** Requests carry a provider and video identifier rather than an arbitrary URL. The function derives the allowed provider/id pairs from published content, applies the existing public-door limiter, bounds response sizes and cue counts, and fetches only fixed provider hosts. This prevents turning the endpoint into an SSRF proxy.
3. **Short-lived server cache.** Cache normalized results by provider, video id and language in service-owned storage with a seven-day TTL. Cache failures are logged and returned as explicit lookup errors; provider data is not included in the browser bundle or generated content.
4. **Add a media-specific registry.** Sites register caption renderer keys to Vue components in the public site config. The compiled client receives the registry through the same config pipeline as other site-owned registrations. Frontmatter defaults to provider captions; custom mode selects either the kit's accessible text renderer or a registered renderer key. Unknown keys fail content validation.
5. **Keep playback ownership in the kit.** A renderer receives cue data, player time, playback state, chosen language and reduced-motion state. It cannot replace or control the provider element. The shared player turns provider captions off only while custom cues are active and restores them when the reader returns to embed captions.

6. **Two modes, two records.** Captions (`captions`: mode, language, renderer, src) and the visualizer (`visualizer`: background, video, options) are separate settings: a visualizer is about what an audio track shows, captions are about which text it shows, and either can exist without the other. `overlay` is valid only on video; `visualizer` only on audio (`type: audio` or `audioOnly`).
7. **The visualizer never asks for capture.** A hosted file plays through an `<audio>` element the page owns, so a Web Audio analyser can read it (same-origin files only; a cross-origin file is not rerouted, because without CORS the analyser hears silence and the reader would too). Provider audio plays inside a cross-origin frame, so its scene is driven by the clock. The scene is original WebGL: a feedback buffer warped (zoom, rotation) each frame with a ring inked in, in the theme's six visualizer colours (`--viz-1…--viz-6`, derived from the accent), stepping to a neighbouring colour about every twenty seconds — the MilkDrop idea without its code or presets.
8. **Hosted captions in a fixed order.** An authored `captions.src` WebVTT file is read by the browser directly. Otherwise the caption function, with `OPENAI_API_KEY` set, fetches the published file (the content store's asset URL, else the site's own origin), sends it to OpenAI's `whisper-1` transcription with `response_format: verbose_json` and word and segment timestamps, parses and caches the cues keyed by path and file size, and refuses files over the 25 MB API limit. Without the key it answers `transcription_not_configured` before any fetch. An authored file is preferred over transcription because someone made it on purpose and it costs nothing.
9. **Words in place, the line centred.** A line is laid out in full and centred from its first moment, and each word fades up where it will end; nothing reflows. Early words of a long line therefore sit off-centre until the rest arrive. Decided 2026-12-05 over left-aligned lines and a growing centred line (which shifts sideways with every word).

### 10. The overlay in the player's own captions menu

The skin's captions button lists the media element's text tracks. YouTube's adapter list accepts new tracks, so the overlay adds one per language, tagged with a BCP 47 private-use subtag (`en-x-overlay`) so it is never mistaken for a provider language; the provider's tracks are labelled as the player's. What the reader picks there (overlay, provider, Off) is the saved choice. Vimeo's adapter keeps its list on a private, per-load native video element that nothing outside it can add to, so a Vimeo overlay shows with Vimeo's captions suppressed and offers no choice. Nothing caption-related renders outside the player: a failed lookup falls back to the provider's captions silently, with a console warning for the developer.

### 11. Lines take turns in both placements

Every hand-off is out, gap, in (Vue `out-in` with a 125 ms entrance delay: three frames even at 24 fps), so lines never overlap; the first line fades in on mount (`appear`). The fade-out (350 ms) plus gap plus fade-in (450 ms) is the lead by which a line is brought forward, so it is fully shown at its timestamp; an outgoing line is still held until its last word has been said. Over video the line comes whole; word by word is the visualizer's.

## Risks / Trade-offs

- [Provider internal endpoints change] → Keep provider extraction isolated, fixture-test normalized parsing, cache successful results, and make failure fall back visibly to provider captions.
- [Long or malformed caption responses] → Enforce byte, cue-count, cue-text, language, and source limits before caching or returning data.
- [Cache can delay caption edits] → Use a seven-day TTL and invalidate by cache version when the parser contract changes.
- [Vimeo source restrictions] → Fetch only the provider configuration and track URLs for the site's selected video; do not fabricate a third-party referrer. If an embed restriction blocks lookup, return an explicit error and keep provider captions available.
- [Transcription spend] → Only published hosted paths, the public-door limit, one transcription per file (cached until the file's size changes), and nothing without the site's own key.
- [Edge Function bundle limits] → Keep the YouTube.js dependency server-only and measure the assembled function upload in the build budget test.

## Migration Plan

No existing content changes. Deploy the function and cache bucket first; tracks without the new custom-caption setting continue using embedded captions. A track can opt in only after the function is deployed. Rollback removes the opt-in frontmatter/config and disables the function; cached entries can expire naturally.
